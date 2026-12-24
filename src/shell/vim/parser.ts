/**
 * The vim keystroke parser: sequences of keys become intents, and nothing else.
 *
 * Pure by design — no DOM, no document, no shell — because parsing and acting are different
 * concerns and only one of them needs a browser. A key arrives, an intent may come back, and
 * `label()` says what the entry bar should echo. What an intent means is the shell's decision.
 *
 * The grammar is the subset this app asked for: motions with counts, heading stepping, `/` and
 * `?` search, `n`/`N` travel, `:` commands, and the surround triple (`ys`, `ds`, `cs`). A key
 * outside it is swallowed in silence — as an unmapped key is in vim itself, and typing must not
 * land in the document behind the mode either.
 */

export interface VimKeyEvent {
  readonly key: string;
  readonly ctrl?: boolean;
}

export type Motion =
  | "left" | "down" | "up" | "right"                    // h j k l
  | "word-next" | "word-prev" | "word-end"              // w b e
  | "line-start" | "line-end"                           // 0 $
  | "top" | "end-of-document"                           // gg G
  | "viewport-top" | "viewport-middle" | "viewport-bottom" // H M L
  | "page-down" | "page-up" | "half-down" | "half-up";  // Ctrl-F B D U

export type SurroundTarget = "iw" | "iW" | "line" | "selection";

export type Intent =
  | { readonly kind: "motion"; readonly motion: Motion; readonly count: number }
  | { readonly kind: "heading"; readonly dir: 1 | -1 }
  | { readonly kind: "search-commit"; readonly pattern: string; readonly backward: boolean }
  | { readonly kind: "command"; readonly name: string }
  | { readonly kind: "travel"; readonly dir: 1 | -1 }
  | { readonly kind: "surround-add"; readonly target: SurroundTarget; readonly wrapper: string }
  | { readonly kind: "surround-delete"; readonly wrapper: string }
  | { readonly kind: "surround-change"; readonly from: string; readonly to: string }
  /** A key that means nothing here: consumed, and said nowhere. */
  | { readonly kind: "none" };

type SearchMode = { readonly state: "search"; readonly backward: boolean; readonly query: string };
type CommandMode = { readonly state: "command"; readonly text: string };
type CountMode = { readonly state: "count"; readonly digits: string };
type WrapAddMode = { readonly state: "wrap-add"; readonly target: SurroundTarget; readonly typed: string };
type Mode =
  | { readonly state: "normal" }
  | CountMode | SearchMode | CommandMode | WrapAddMode
  | { readonly state: "await-g" }        // after a digit or a bare g
  | { readonly state: "await-bracket" }  // after [ or ]
  | { readonly state: "await-surround-y" }  // after y, expecting s
  | { readonly state: "await-yss-or-i" }    // after ys: s, i, or the wrapper itself
  | { readonly state: "await-word-object" } // after ys i, waiting for w or W
  | { readonly state: "await-surround-s"; readonly verb: "ds" | "cs" } // after d or c, expecting s
  | { readonly state: "await-surround-char"; readonly verb: "ds" | "cs" }
  | { readonly state: "await-surround-new"; readonly from: string };

const WORD_OBJECTS: Record<string, SurroundTarget> = { w: "iw", W: "iW" };
const CTRL_MOTIONS: Record<string, Motion> = { f: "page-down", b: "page-up", d: "half-down", u: "half-up" };
/** Motions answered without a count beside them, and with one. */
const SIMPLE_MOTIONS: Record<string, Motion> = {
  h: "left", j: "down", k: "up", l: "right",
  w: "word-next", b: "word-prev", e: "word-end",
  "$": "line-end", H: "viewport-top", M: "viewport-middle", L: "viewport-bottom",
};

export class VimParser {
  private mode: Mode = { state: "normal" };

  /** Feed one key. Returns the intent it completed, if any. */
  feed(event: VimKeyEvent): Intent {
    switch (this.mode.state) {
      case "normal": return this.fromNormal(event);
      case "await-g": return this.fromAwaitG(event);
      case "await-bracket": return this.fromAwaitBracket(event);
      case "count": return this.fromCount(event);
      case "search": return this.fromSearch(event);
      case "command": return this.fromCommand(event);
      case "await-surround-y": return this.fromAwaitSurroundY(event);
      case "await-yss-or-i": return this.fromAwaitYssOrI(event);
      case "await-word-object": return this.fromAwaitWordObject(event);
      case "wrap-add": return this.fromWrapAdd(event);
      case "await-surround-s": return this.fromAwaitSurroundS(event);
      case "await-surround-char": return this.fromAwaitSurroundChar(event);
      case "await-surround-new": return this.fromAwaitSurroundNew(event);
    }
  }

  /** Forget everything half-typed. Escape does this by leaving the mode entirely. */
  reset(): void {
    this.mode = { state: "normal" };
  }

  /** Whether anything is half-typed, which is what the echo policy keys off. */
  pending(): boolean {
    return this.mode.state !== "normal";
  }

  /** What the entry bar echoes: the mode when idle, the partial command while typing. */
  label(): string {
    const m = this.mode;
    switch (m.state) {
      case "normal": return "VIM";
      case "count": return `VIM ${m.digits}`;
      case "search": return `${m.backward ? "?" : "/"}${m.query}`;
      case "command": return `:${m.text}`;
      case "await-g": case "await-bracket": return "VIM";
      case "await-surround-y": return "VIM y";
      case "await-yss-or-i": return "VIM ys";
      case "await-word-object": return "VIM ysi";
      case "wrap-add": return `VIM ys${m.target === "line" ? "s" : m.target === "selection" ? "" : "i" + (m.target === "iw" ? "w" : "W")}${m.typed}`;
      case "await-surround-s": return `VIM ${m.verb.slice(0, 1)}`;
      case "await-surround-char": return `VIM ${m.verb}`;
      case "await-surround-new": return `VIM cs${m.from}`;
    }
  }

  private fromNormal(event: VimKeyEvent): Intent {
    const key = event.key;
    if (/^[1-9]$/.test(key)) {
      this.mode = { state: "count", digits: key };
      return { kind: "none" };
    }
    // Counts never begin with zero, so a leading 0 is the line-start motion and nothing else.
    if (key === "0") return { kind: "motion", motion: "line-start", count: 0 };
    if (key === "g") {
      this.mode = { state: "await-g" };
      return { kind: "none" };
    }
    if (key === "[" || key === "]") {
      this.awaiting = key;
      this.mode = { state: "await-bracket" };
      return { kind: "none" };
    }
    if (key in SIMPLE_MOTIONS) return { kind: "motion", motion: SIMPLE_MOTIONS[key]!, count: 1 };
    if (key === "G") return { kind: "motion", motion: "end-of-document", count: 1 };
    if (key === "n") return { kind: "travel", dir: 1 };
    if (key === "N") return { kind: "travel", dir: -1 };
    if (key === "/") {
      this.mode = { state: "search", backward: false, query: "" };
      return { kind: "none" };
    }
    if (key === "?") {
      this.mode = { state: "search", backward: true, query: "" };
      return { kind: "none" };
    }
    if (key === ":") {
      this.mode = { state: "command", text: "" };
      return { kind: "none" };
    }
    if (key === "y") {
      this.mode = { state: "await-surround-y" };
      return { kind: "none" };
    }
    if (key === "d") {
      this.mode = { state: "await-surround-s", verb: "ds" };
      return { kind: "none" };
    }
    if (key === "c") {
      this.mode = { state: "await-surround-s", verb: "cs" };
      return { kind: "none" };
    }
    if (event.ctrl) {
      const motion = CTRL_MOTIONS[key.toLowerCase()];
      if (motion !== undefined) return { kind: "motion", motion, count: 1 };
    }
    return { kind: "none" };
  }

  private fromAwaitG(event: VimKeyEvent): Intent {
    const key = event.key;
    if (/^[1-9]$/.test(key)) {
      // digits typed after g keep counting toward the motion that follows.
      this.mode = { state: "count", digits: key };
      return { kind: "none" };
    }
    this.mode = { state: "normal" };
    if (key === "g") return { kind: "motion", motion: "top", count: 0 };
    if (key in SIMPLE_MOTIONS) return { kind: "motion", motion: SIMPLE_MOTIONS[key]!, count: 0 };
    if (key === "G") return { kind: "motion", motion: "end-of-document", count: 0 };
    return { kind: "none" };
  }

  private fromAwaitBracket(event: VimKeyEvent): Intent {
    const bracket = this.awaiting ?? "[";
    this.awaiting = undefined;
    this.mode = { state: "normal" };
    if (event.key === bracket) return { kind: "heading", dir: bracket === "]" ? 1 : -1 };
    return { kind: "none" };
  }

  private awaiting: "[" | "]" | undefined;

  private fromCount(event: VimKeyEvent): Intent {
    const key = event.key;
    const counting = this.mode as CountMode;
    if (/^[0-9]$/.test(key)) {
      const digits = counting.digits + key;
      // A count grown past what a document holds is a count of the whole document.
      this.mode = { state: "count", digits: digits.slice(-6) };
      return { kind: "none" };
    }
    const count = Number(counting.digits) || 1;
    this.mode = { state: "normal" };
    if (key === "g") return { kind: "motion", motion: "top", count };
    if (key === "G") return { kind: "motion", motion: "end-of-document", count };
    if (key in SIMPLE_MOTIONS) return { kind: "motion", motion: SIMPLE_MOTIONS[key]!, count };
    return { kind: "none" };
  }

  private fromSearch(event: VimKeyEvent): Intent {
    const m = this.mode as SearchMode;
    if (event.key === "Enter") {
      this.mode = { state: "normal" };
      if (m.query.trim() === "") return { kind: "none" };
      return { kind: "search-commit", pattern: m.query, backward: m.backward };
    }
    if (event.key === "Backspace") {
      this.mode = { state: "search", backward: m.backward, query: m.query.slice(0, -1) };
      return { kind: "none" };
    }
    if (event.key.length === 1) {
      this.mode = { state: "search", backward: m.backward, query: m.query + event.key };
      return { kind: "none" };
    }
    return { kind: "none" };
  }

  private fromCommand(event: VimKeyEvent): Intent {
    const m = this.mode as CommandMode;
    if (event.key === "Enter") {
      this.mode = { state: "normal" };
      const name = m.text.trim();
      if (name === "") return { kind: "none" };
      return { kind: "command", name };
    }
    if (event.key === "Backspace") {
      this.mode = { state: "command", text: m.text.slice(0, -1) };
      return { kind: "none" };
    }
    if (event.key.length === 1) {
      this.mode = { state: "command", text: m.text + event.key };
      return { kind: "none" };
    }
    return { kind: "none" };
  }

  /** After `y`: only `s` continues toward a surround; anything else is normal mode again. */
  private fromAwaitSurroundY(event: VimKeyEvent): Intent {
    this.mode = { state: "normal" };
    if (event.key !== "s") return { kind: "none" };
    this.mode = { state: "await-yss-or-i" };
    return { kind: "none" };
  }

  /** After `ys`: `s` takes the line, `i` opens a text object, any other key is the wrapper. */
  private fromAwaitYssOrI(event: VimKeyEvent): Intent {
    const key = event.key;
    if (key === "s") {
      this.mode = { state: "wrap-add", target: "line", typed: "" };
      return { kind: "none" };
    }
    if (key === "i") {
      this.mode = { state: "await-word-object" };
      return { kind: "none" };
    }
    if (key.length === 1) {
      // A wrapper typed straight after ys surrounds what is already selected.
      this.mode = { state: "wrap-add", target: "selection", typed: "" };
      return this.feed(event);
    }
    this.mode = { state: "normal" };
    return { kind: "none" };
  }

  private fromAwaitWordObject(event: VimKeyEvent): Intent {
    const target = WORD_OBJECTS[event.key];
    this.mode = target === undefined ? { state: "normal" } : { state: "wrap-add", target, typed: "" };
    if (target === undefined) return { kind: "none" };
    return { kind: "none" };
  }

  private fromWrapAdd(event: VimKeyEvent): Intent {
    const m = this.mode as WrapAddMode;
    this.mode = { state: "normal" };
    if (event.key.length !== 1) return { kind: "none" };
    return { kind: "surround-add", target: m.target, wrapper: event.key };
  }

  /** After d or c: only `s` continues toward a surround deletion or change. */
  private fromAwaitSurroundS(event: VimKeyEvent): Intent {
    const held = this.mode as Extract<Mode, { state: "await-surround-s" }>;
    this.mode = { state: "normal" };
    if (event.key !== "s") return { kind: "none" };
    this.mode = { state: "await-surround-char", verb: held.verb };
    return { kind: "none" };
  }

  private fromAwaitSurroundChar(event: VimKeyEvent): Intent {
    const m = this.mode as Extract<Mode, { state: "await-surround-char" }>;
    this.mode = { state: "normal" };
    if (event.key.length !== 1) return { kind: "none" };
    if (m.verb === "ds") return { kind: "surround-delete", wrapper: event.key };
    this.mode = { state: "await-surround-new", from: event.key };
    return { kind: "none" };
  }

  private fromAwaitSurroundNew(event: VimKeyEvent): Intent {
    const m = this.mode as Extract<Mode, { state: "await-surround-new" }>;
    this.mode = { state: "normal" };
    if (event.key.length !== 1) return { kind: "none" };
    return { kind: "surround-change", from: m.from, to: event.key };
  }
}
