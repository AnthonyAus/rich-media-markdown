/**
 * A codeblock's card: what it shows before anything mounts, and what it says when
 * something goes wrong.
 *
 * The source is shown first and kept. An app that replaces it and then fails would leave a
 * person looking at nothing with no way back, and a card whose app cannot be reached is more
 * use to them as the code it was meant to render.
 */

import type { Candidate } from "../config/config.js";

export type CardState = "source" | "mounting" | "mounted" | "failed";

export interface CardSpec {
  readonly language: string;
  /** The info string after the language: `app=isometric` and anything else. */
  readonly meta: string;
  readonly source: string;
  readonly server?: string | undefined;
  readonly uri?: string | undefined;
}

export class Card {
  state: CardState = "source";
  failure?: { cause: string; fix: string };
  /**
   * Which mapped instance this card is showing, if the person toggled it. It belongs to this
   * card and nothing else: not written back, not shared with another block of the same
   * language, and gone when the document goes.
   */
  chosen?: Candidate;

  constructor(readonly spec: CardSpec, readonly element: HTMLElement) {}

  /** Mark that mounting has begun. The source stays visible underneath. */
  beginMount(): void {
    this.state = "mounting";
    this.element.dataset["state"] = this.state;
  }

  markMounted(frame: HTMLElement): void {
    this.state = "mounted";
    this.element.dataset["state"] = this.state;
    this.element.appendChild(frame);
  }

  /** Report a failure with its cause and what to do, and keep the source on screen. */
  fail(cause: string, fix: string): void {
    this.state = "failed";
    this.failure = { cause, fix };
    this.element.dataset["state"] = this.state;
    const note = this.element.ownerDocument.createElement("p");
    note.className = "card-failure";
    note.textContent = `${cause} — ${fix}`;
    this.element.appendChild(note);
  }

  /** Take the frame away and go back to showing source. The app is told first. */
  unmount(): void {
    this.element.querySelector("iframe")?.remove();
    this.state = "source";
    this.element.dataset["state"] = this.state;
  }

  get sourceIsVisible(): boolean {
    return this.element.querySelector(".src") !== null;
  }
}
