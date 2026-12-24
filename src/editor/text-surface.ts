/**
 * The verbatim surface: a document edited as the text it is.
 *
 * The rich surface edits meaning and needs a splice on the way out to keep the file's own bytes;
 * this one holds no model of the document at all, so what a save writes from here is exactly what
 * is on screen. That is the whole of its reason for existing — an info string repaired by hand, a
 * long fence worked inside, pasted markdown whose shape a grammar would reinterpret.
 *
 * Two rules live here rather than in the shell. Undo belongs to this surface alone: its history is
 * a stack of previous texts and nothing else, so it cannot reach into another surface's work, and
 * when it is empty it says so through `onUndoEmpty` rather than doing nothing quietly. And the
 * keystrokes that mean something *here* are stopped at the field: a chord consumed by the chrome
 * around an editor is a keystroke the person never got.
 */

export interface TextSurfaceOptions {
  /** The text changed, however it changed — typed, or undone. */
  readonly onChange?: () => void;
  /** Undo was asked for and this surface has nothing behind it. */
  readonly onUndoEmpty?: () => void;
  /**
   * A document whose line endings are not all one kind was opened here.
   *
   * An editable field holds its text with the platform's own rules, and those rules fold `\r\n`
   * into `\n`. A file written one way throughout can be put back on the way out; a file mixing
   * both cannot, because nothing remembers which line was which. Saying so beats quietly writing
   * every ending in it differently.
   */
  readonly onMixedEndings?: () => void;
}

/**
 * The newline this document writes its lines with, when it writes them all the same way.
 *
 * Undefined for a document that mixes them, or that has none — and undefined is an answer, not a
 * guess: with no single ending to put back, what the field holds is what a save writes.
 */
function uniformEnding(text: string): "\r\n" | "\n" | undefined {
  const paired = text.split("\r\n").length - 1;
  // Counted after the pairs are taken out, so a file ending in `\r\n` is not read as mixing: the
  // last newline of a Windows file belongs to its pair like any other.
  const alone = (text.replaceAll("\r\n", "").match(/\n/g) ?? []).length;
  if (paired > 0 && alone === 0) return "\r\n";
  if (alone > 0 && paired === 0) return "\n";
  return undefined;
}

export interface TextSurface {
  /** The element holding the document's text, appended where it was told to go. */
  readonly field: HTMLTextAreaElement;
  /**
   * Show a document. Nothing before it is undoable: a load is not an edit.
   *
   * `caret` puts the keyboard back where it was last time this surface showed this document, which
   * is the whole of what a crossing owes about place: a person who was mid-word in a paragraph
   * finds themselves mid-word in that paragraph rather than at the top of the file.
   */
  load(text: string, caret?: number): void;
  /** An edit from outside the keyboard: one undo step, caret placed, change reported. */
  applyEdit(next: string, caret?: number): void;
  /**
   * What it shows now, which is what a save writes.
   *
   * Put back the way round: the field holds its text under the platform's own folding of `\r\n`
   * into `\n`, so a document written with Windows endings is returned wearing them again rather
   * than wearing whatever the field decided.
   */
  text(): string;
  focus(): void;
  /** Stop it being typed into, and say why beside it. */
  setReadOnly(reason: string | undefined): void;
  /** Where the caret is now, so the next crossing can put it back. */
  caret(): number;
  /** Whether the document's line endings can be written back the way they were read. */
  endingsPreserved(): boolean;
  /** Step back one change. Returns whether anything was stepped back over. */
  undo(): boolean;
  /** Take it down. Its history goes with it: undo does not survive leaving edit mode. */
  destroy(): void;
}

/** How many steps back one document may be walked. Beyond this the oldest step is forgotten. */
const HISTORY_LIMIT = 500;

export function createTextSurface(host: HTMLElement, options: TextSurfaceOptions = {}): TextSurface {
  const field = globalThis.document.createElement("textarea") as HTMLTextAreaElement;
  field.className = "text-surface";
  field.setAttribute("aria-label", "The document's own text");
  // A spell-checker under a document we do not own is an opinion nobody asked for.
  field.spellcheck = false;
  field.autocomplete = "off";
  field.value = "";
  host.appendChild(field);

  /** The text last seen here, which is what the next change is measured against. */
  let current = "";
  /** How this document wrote its lines, so the field's folding can be undone on the way out. */
  let ending: "\r\n" | "\n" | undefined;
  const history: string[] = [];

  const stop = (event: Event): void => {
    event.preventDefault();
    event.stopPropagation();
  };

  const type = (): void => {
    if (field.value === current) return;
    history.push(current);
    if (history.length > HISTORY_LIMIT) history.shift();
    current = field.value;
    options.onChange?.();
  };

  const onKeyDown = (event: Event): void => {
    const key = (event as { key?: string }).key ?? "";
    const held = event as { ctrlKey?: boolean; metaKey?: boolean };
    if (!(held.ctrlKey || held.metaKey) || key.toLowerCase() !== "z") return;
    stop(event);
    const previous = history.pop();
    if (previous === undefined) {
      options.onUndoEmpty?.();
      return;
    }
    current = previous;
    field.value = previous;
    const at = Math.min(field.value.length, (field.selectionStart ?? 0) + 1);
    field.setSelectionRange?.(at, at);
    options.onChange?.();
  };

  field.addEventListener("input", type);
  field.addEventListener("keydown", onKeyDown);

  return {
    field,
    /** An edit made by something other than a hand: one undo step, the caret placed, told out loud. */
    applyEdit(next: string, caret?: number) {
      history.push(current);
      current = next;
      field.value = next;
      const at = Math.max(0, Math.min(next.length, caret ?? field.selectionStart ?? 0));
      field.setSelectionRange?.(at, at);
      options.onChange?.();
    },
    load(text: string, caret?: number) {
      // Loading is not editing: the history starts clean, so undo after opening this document has
      // nothing behind it and says so.
      history.length = 0;
      current = text;
      ending = uniformEnding(text);
      // Said once, on the way in: a document that mixes its endings cannot be written back the way
      // it came, and finding that out at the moment of saving is the worst moment to learn it.
      if (ending === undefined && /\r\n/.test(text) && /[^\r]\n/.test(text)) {
        options.onMixedEndings?.();
      }
      field.value = text;
      const at = Math.max(0, Math.min(text.length, caret ?? 0));
      field.setSelectionRange?.(at, at);
    },
    text: () =>
      ending === "\r\n" ? field.value.replaceAll("\n", "\r\n") : field.value,
    endingsPreserved: () => ending !== undefined,
    caret: () => field.selectionStart ?? 0,
    focus() {
      // Caret first, keyboard second: a field that holds the keyboard but draws no caret reads as
      // an editor that swallowed the click.
      const at = Math.min(field.value.length, field.selectionStart ?? 0);
      field.setSelectionRange?.(at, at);
      field.focus();
    },
    setReadOnly(reason) {
      field.readOnly = reason !== undefined;
      field.setAttribute("data-read-only", String(reason !== undefined));
      if (reason !== undefined) field.setAttribute("aria-describedby", "text-surface-readonly");
      else field.removeAttribute("aria-describedby");
    },
    undo() {
      const previous = history.pop();
      if (previous === undefined) return false;
      current = previous;
      field.value = previous;
      options.onChange?.();
      return true;
    },
    destroy() {
      field.removeEventListener("input", type);
      field.removeEventListener("keydown", onKeyDown);
      history.length = 0;
      field.remove();
    },
  };
}
