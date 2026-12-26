/**
 * A codeblock's card: what it shows before anything mounts, and what it says when
 * something goes wrong.
 *
 * The source is shown first and kept. An app that replaces it and then fails would leave a
 * person looking at nothing with no way back, and a card whose app cannot be reached is more
 * use to them as the code it was meant to render.
 */

import type { Candidate } from "../config/config.js";

import { HeightBudget } from "./failures.js";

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
  /**
   * Where this card sits, when it sits somewhere finer than a document: a cell of a dashboard is
   * addressed `board.md#cell:scene`, and that is what an event from it names as its codeblock.
   * Absent for a card that is a whole codeblock, because then the document is the answer.
   */
  address?: string | undefined;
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

  /**
   * Take the height an app reported, up to the cap. Past it the card scrolls inside itself
   * rather than growing: ten full-height diagrams make a document nobody can navigate, however
   * well each one renders.
   */
  markMounted(frame: HTMLElement, wantedHeight?: number): void {
    this.state = "mounted";
    this.element.dataset["state"] = this.state;
    const budget = new HeightBudget();
    const height = wantedHeight === undefined ? undefined : budget.take(wantedHeight);
    if (height !== undefined && height > 0) {
      frame.style.height = `${height}px`;
      frame.style.maxHeight = `${budget.cap}px`;
      frame.dataset["scrollsInside"] = String(budget.scrollsInside(wantedHeight!));
      this.element.dataset["height"] = String(height);
    }
    this.element.appendChild(frame);
    // A reported height is a fact about one width. Remembered so it can be revisited rather than trusted
    // forever: filling the screen doubles the room, and a diagram pinned to yesterday's measure looks broken
    // rather than small.
    const recorded = Number.parseInt(this.element.dataset["height"] ?? "", 10);
    if (Number.isFinite(recorded) && recorded > 0) this.ratio = { width: this.element.clientWidth || 0, height: recorded };
  }

  /** The proportion a reported height was measured against, if there was one. */
  private ratio: { width: number; height: number } | undefined;

  /**
   * Revisit a height measured at another width.
   *
   * Only cards whose app reported something are touched: one left to the stylesheet is fluid already, and
   * inventing a number for it would be answering a question nobody asked. Scales rather than re-measures,
   * because a cross-origin document will not tell us how tall its contents have become.
   */
  relayout(): void {
    const frame = this.element.querySelector<HTMLIFrameElement>("iframe");
    if (frame === null || this.ratio === undefined || this.ratio.width <= 0) return;
    const wide = this.element.clientWidth;
    if (wide <= 0 || Math.abs(wide - this.ratio.width) < 8) return;
    const scaled = Math.round((this.ratio.height * wide) / this.ratio.width);
    this.ratio = { width: wide, height: scaled };
    this.element.dataset["height"] = String(scaled);
    frame.style.height = `${scaled}px`;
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

  /**
   * Say something about a mount that worked but is not whole — files the app asked for that could not be
   * served, an address that never answered. Stated rather than left to inference: a card showing nothing where
   * a diagram should be has no way to tell apart "the app is broken", "we withheld a permission" and "one file
   * was missing", and that is exactly the confusion this work began with.
   */
  note(text: string): void {
    const banner = this.element.ownerDocument.createElement("p");
    banner.className = "card-note";
    banner.dataset["role"] = "note";
    banner.textContent = text;
    this.element.appendChild(banner);
  }

  /**
   * What happened to this block, in the order it happened.
   *
   * A card can fail in half a dozen places — nothing mapped, consent refused, a server that would not start,
   * an address handed back, files we could not serve, a frame that never answered — and every one of them
   * looks identical from outside: text where a diagram should be. Recording each step lets a person read the
   * sequence instead of guessing which of the six they are looking at. Kept beside the block rather than in a
   * log, because nobody reads host logs while pointing at a blank rectangle.
   */
  private readonly diary: string[] = [];

  /** The pale band across this card's top, holding however it may be questioned. */
  band(): HTMLElement {
    return inBand(this.element);
  }

  /** Say what just happened, in words a person can act on. */
  record(event: string): void {
    const minute = new Date();
    const stamp = `${String(minute.getHours()).padStart(2, "0")}:${String(minute.getMinutes()).padStart(2, "0")}`;
    this.diary.push(`${stamp} ${event}`);
    if (this.element.querySelector(".card-diary") === null) this.offering();
  }

  /** The lines recorded so far, oldest first. */
  get history(): readonly string[] {
    return [...this.diary];
  }

  private offering(): void {
    const button = this.element.ownerDocument.createElement("button");
    button.type = "button";
    button.className = "card-diary";
    button.setAttribute("aria-label", "What happened to this block");
    button.setAttribute("aria-expanded", "false");
    button.textContent = "?";
    button.addEventListener("click", () => this.open());
    this.band().appendChild(button);
  }

  private open(): void {
    const existing = this.element.querySelector(".diary-popup");
    if (existing !== null) {
      existing.remove();
      this.element.querySelector<HTMLButtonElement>(".card-diary")?.setAttribute("aria-expanded", "false");
      return;
    }
    const popup = this.element.ownerDocument.createElement("div");
    popup.className = "diary-popup";
    popup.setAttribute("role", "dialog");
    popup.setAttribute("aria-label", "What happened to this block");
    const close = this.element.ownerDocument.createElement("button");
    close.type = "button";
    close.className = "diary-close";
    close.setAttribute("aria-label", "Close");
    close.textContent = "✕";
    close.addEventListener("click", () => {
      popup.remove();
      this.markBandOpen();
    });
    const list = this.element.ownerDocument.createElement("ol");
    for (const line of this.diary) {
      const item = this.element.ownerDocument.createElement("li");
      item.textContent = line;
      list.appendChild(item);
    }
    popup.append(close, list);
    this.band().append(popup);
    this.element.querySelector<HTMLButtonElement>(".card-diary")?.setAttribute("aria-expanded", "true");
    this.markBandOpen();
  }

  /** Marked when something here is open, which is what gives the band its colour. */
  private markBandOpen(): void {
    const band = this.element.querySelector<HTMLElement>(".card-band");
    if (band === null) return;
    const open = [...band.querySelectorAll(":scope > [role=dialog]")].length > 0;
    if (open) band.dataset["open"] = "true";
    else delete band.dataset["open"];
  }

  /** Take the frame away and go back to showing source. The app is told first. */
  unmount(): void {
    this.element.querySelector("iframe")?.remove();
    // A note belongs to the mount it described, so going back to source takes it with it.
    for (const stale of this.element.querySelectorAll('[data-role="note"]')) stale.remove();
    this.state = "source";
    this.element.dataset["state"] = this.state;
  }

  /**
   * Whether the block's own text is on screen. A mounted app replaces it rather than sitting above
   * it — two answers to one question in one card is the thing a rendered document should not do —
   * so once mounted this is false, and unmounting brings the source back.
   */
  get sourceIsVisible(): boolean {
    return this.state !== "mounted" && this.element.querySelector(".src") !== null;
  }
}

/**
 * Where a card's questions live: its pale band, made if this card does not have one yet.
 *
 * A function rather than a method so the shell can offer something there without owning the card's private
 * state — the band belongs to the card, and only the card decides when it goes away.
 */
export function inBand(cardElement: HTMLElement): HTMLElement {
  const existing = cardElement.querySelector<HTMLElement>(".card-band");
  if (existing !== null) return existing;
  const strip = cardElement.ownerDocument.createElement("div");
  strip.className = "card-band";
  strip.dataset["role"] = "band";
  const first = cardElement.firstElementChild;
  if (first === null) cardElement.appendChild(strip);
  else cardElement.insertBefore(strip, first);
  return strip;
}
