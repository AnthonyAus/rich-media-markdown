/**
 * The vim-entry-bar and the keyboard contract around it.
 *
 * The controller owns one piece of furniture — a labelled row under the command bar's controls,
 * in the same manner as the format bar is the edit mode's — and one obligation: while vim mode
 * is up, the frame's keystrokes belong to vim, and when it comes down the person is standing
 * where they were standing before. Everything an intent *means* is the actions handed in;
 * this file knows nothing of documents, editors or searches.
 *
 * The chord is asked for on the document in the capture phase, because the mode has to have the
 * key before anyone else answers it, and Escape is answered the same way: leaving is one key,
 * from any half-typed state, and it takes the whole bar with it.
 */

import { VimParser, type Intent } from "./parser.js";
import { drawIcon } from "../icons.js";

export interface VimActions {
  /** A motion with its count, or a step through the headings. */
  run(intent: Intent): void;
  /** Say something plainly in the bar for a moment. */
  notice?(text: string): void;
}

export interface VimDeps {
  /** The command bar the entry row joins, as the format bar does. */
  readonly commandBar: HTMLElement;
  /** The mode button, which is where focus lands when the place it came from is gone. */
  readonly modeButton: () => HTMLElement | undefined;
  /** What each keystroke means, resolved at the moment it is pressed. */
  readonly actions: () => VimActions;
  /** Said once whenever the mode comes down, however it came down: the shell's search marks
   *  belong to the mode, and they leave with it. */
  readonly onLeave?: (() => void) | undefined;
}

const CHORD_KEY = "/";

export class VimController {
  private readonly parser = new VimParser();
  private row?: HTMLElement | undefined;
  private field?: HTMLInputElement | undefined;
  private banner?: HTMLElement | undefined;
  /** The last completed command's own text (`/root`, `:%s/…`), kept in the field while travel
   *  keys come and go: the person asked what they searched for, not to be reminded each time. */
  private held?: string | undefined;
  private previousFocus?: HTMLElement | undefined;
  private status?: string | undefined;
  private routerInstalled = false;
  /** A question asked over the bar eats the next plain keys before the parser ever sees them. */
  private intercept?: ((key: string) => boolean) | undefined;

  constructor(private readonly deps: VimDeps) {}

  /** Put the row in place (hidden) and listen for the chord that raises it. */
  install(): void {
    const bar = this.deps.commandBar;
    const row = globalThis.document.createElement("div") as HTMLElement;
    row.className = "vim-bar";
    row.hidden = true;
    const field = globalThis.document.createElement("input") as HTMLInputElement;
    field.className = "vim-field";
    field.type = "text";
    field.readOnly = true;
    field.setAttribute("aria-label", "Vim entry");
    field.value = "VIM";
    row.appendChild(field);
    // Travel by pointer as well as key: the two ways must agree, so both fire the same action.
    for (const [className, title, icon, dir] of [
      ["vim-prev", "Previous match", "chevron-left", -1],
      ["vim-next", "Next match", "chevron-right", 1],
    ] as const) {
      const control = globalThis.document.createElement("button") as HTMLButtonElement;
      control.type = "button";
      control.className = className;
      control.title = title;
      control.setAttribute("aria-label", title);
      drawIcon(control, icon);
      // Pressed without taking the keyboard: the field keeps it, as it did before the press.
      control.addEventListener("pointerdown", (event) => event.preventDefault());
      control.addEventListener("click", () => {
        if (!this.active()) return;
        this.deps.actions().run({ kind: "travel", dir });
      });
      row.appendChild(control);
    }
    // A second line under the row carries what the mode says — a match count, a refusal — so
    // the bar itself keeps saying what it is: VIM, or whatever has been typed into it.
    const banner = globalThis.document.createElement("div") as HTMLElement;
    banner.className = "vim-banner";
    banner.hidden = true;
    banner.setAttribute("aria-live", "polite");
    bar.appendChild(row);
    bar.appendChild(banner);
    this.row = row;
    this.field = field;
    this.banner = banner;

    globalThis.document.addEventListener("keydown", this.onChord, true);
  }

  /** Take the whole mode down for good: listeners gone, row gone, keyboard nowhere owned. */
  dispose(): void {
    this.removeRouter();
    globalThis.document.removeEventListener("keydown", this.onChord, true);
    this.intercept = undefined;
    this.row?.remove();
    this.row = undefined;
    this.field = undefined;
    this.banner?.remove();
    this.banner = undefined;
  }

  private readonly onChord = (event: Event): void => {
    const pressed = event as KeyboardEvent;
    const chord = (pressed.metaKey || pressed.ctrlKey) && pressed.key === CHORD_KEY;
    if (!chord) return;
    pressed.preventDefault();
    pressed.stopPropagation();
    if (this.active()) return; // already up: Escape is how it comes down
    this.enter();
  };

  /** The classNames of the row's own controls, so the bar's inventory can name them. */
  controls(): string[] {
    return this.active() ? ["vim-prev", "vim-next"] : [];
  }

  active(): boolean {
    return this.row !== undefined && !this.row.hidden;
  }

  /** Raise the mode: remember where focus was, show the row, take the keyboard. */
  enter(): void {
    if (this.active()) return;
    const held = globalThis.document.activeElement;
    this.previousFocus = held instanceof HTMLElement ? held : undefined;
    this.parser.reset();
    this.status = undefined;
    this.held = undefined;
    if (this.row) this.row.hidden = false;
    this.echo();
    this.installRouter();
    this.field?.focus();
  }

  /** Lower the mode and hand the keyboard back to wherever it lived. */
  leave(): void {
    if (!this.active()) return;
    this.removeRouter();
    if (this.row) this.row.hidden = true;
    this.parser.reset();
    this.status = undefined;
    const held = this.previousFocus;
    this.previousFocus = undefined;
    const back =
      held !== undefined && held.isConnected ? held : this.deps.modeButton();
    back?.focus();
    this.held = undefined;
    this.echo(); // the banner goes down with the row; nothing said outlives the mode
    this.deps.onLeave?.();
  }

  /** Echo the bar: the field keeps the mode's own label, the banner below carries any answer. */
  echo(): void {
    if (!this.field) return;
    this.field.value = this.held ?? this.parser.label();
    if (this.banner === undefined) return;
    if (this.status === undefined) {
      this.banner.textContent = "";
      this.banner.hidden = true;
      return;
    }
    this.banner.textContent = this.status;
    this.banner.hidden = false;
  }

  /** Give the bar a temporary ear: return true to say "this key was answered here". */
  interceptKeys(handler: ((key: string) => boolean) | undefined): void {
    this.intercept = handler;
  }

  /** Show something brief in the bar — a count replaced, a refusal — over the mode's own label. */
  say(text: string): void {
    this.status = text;
    this.echo();
  }

  clearStatus(): void {
    this.status = undefined;
    this.echo();
  }

  private installRouter(): void {
    if (this.routerInstalled) return;
    this.routerInstalled = true;
    globalThis.document.addEventListener("keydown", this.onKey, true);
  }

  private removeRouter(): void {
    if (!this.routerInstalled) return;
    this.routerInstalled = false;
    globalThis.document.removeEventListener("keydown", this.onKey, true);
  }

  private readonly onKey = (event: Event): void => {
    const pressed = event as KeyboardEvent;
    if (!this.active()) return;
    // Function and chrome keys are the browser's and the host's; vim wants neither.
    if (/^F([1-9]|1[0-2])$/.test(pressed.key)) return;
    if (pressed.key === "Escape") {
      pressed.preventDefault();
      pressed.stopPropagation();
      this.leave();
      return;
    }
    if (pressed.metaKey || pressed.altKey) return; // chords the frame does not claim stay unclaimed
    if (this.intercept !== undefined && this.intercept(pressed.key)) {
      pressed.preventDefault();
      pressed.stopPropagation();
      return;
    }
    pressed.preventDefault();
    pressed.stopPropagation();
    this.status = undefined;
    // Travel belongs to the search that is already standing: it answers over a held command
    // without evicting it. Any other key begins a new thought, and the old one steps aside.
    if (this.held !== undefined && pressed.key !== "n" && pressed.key !== "N") this.held = undefined;
    const labelBefore = this.parser.label();
    const intent = this.parser.feed({ key: pressed.key, ctrl: pressed.ctrlKey });
    if (intent.kind !== "none") {
      this.deps.actions().run(intent);
      if (labelBefore !== "VIM") this.held = labelBefore;
    }
    this.echo();
  };
}
