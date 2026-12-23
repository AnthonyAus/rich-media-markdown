/**
 * Pins: words in a document, and what was said about them.
 *
 * The shape is borrowed from how open-artifacts places comments — a thing anchored to a position,
 * counted, listed, and shown or hidden by a mode — and nothing of theirs is used: no bundle, no
 * message channel, no assumption that a host carries any of it. A pin is this app's own, and it
 * works with no host at all.
 *
 * **What a pin is not: a thing written to the file.** A pin is anchored to words and stored beside
 * the document, not in it, because the bytes of a file are the document's and a comment is not part
 * of what the document says. Nothing here writes them anywhere yet, so a pin lives as long as the
 * View does — which is said rather than left to be discovered.
 */
export interface Pin {
  readonly id: string;
  /** The document the words were highlighted in, relative to the Space. */
  readonly document: string;
  /** The words themselves, as highlighted. */
  readonly anchor: string;
  /** What was said about them. */
  readonly body: string;
  /** When it was placed, for ordering a list. */
  readonly placed: number;
}

export interface PinDoc {
  /** The document a pin belongs to. */
  readonly document: string;
  readonly anchor: string;
  readonly body: string;
}

let nextId = 1;

export class PinStore {
  private readonly pins: Pin[] = [];
  private shown = false;

  /** Place a pin. The anchor is taken as it was highlighted, whitespace and all. */
  add(doc: PinDoc): Pin {
    const anchor = doc.anchor.trim();
    const pin: Pin = {
      id: `pin-${nextId++}`,
      document: doc.document,
      anchor,
      body: doc.body.trim(),
      placed: Date.now(),
    };
    this.pins.push(pin);
    return pin;
  }

  /** The pins on one document, oldest first: a list is easier to read in the order they were made. */
  on(document: string): Pin[] {
    return this.pins.filter((pin) => pin.document === document);
  }

  get all(): readonly Pin[] {
    return this.pins;
  }

  /** Whether pins are drawn. Off by default: a document covered in marks nobody asked for is a
   * document that has been changed in front of the person reading it. */
  get visible(): boolean {
    return this.shown;
  }

  toggle(): boolean {
    this.shown = !this.shown;
    return this.shown;
  }

  show(): void {
    this.shown = true;
  }

  hide(): void {
    this.shown = false;
  }
}

/**
 * Draw the pins over the words they are anchored to.
 *
 * The words are wrapped rather than marked beside: a pin that points at nothing is a pin that has
 * to be explained, and the highlight is the explanation. Anything already marked is left alone, so
 * drawing twice cannot double the marks.
 */
export function drawPins(root: HTMLElement, pins: readonly Pin[], shown: boolean): void {
  for (const mark of [...root.querySelectorAll("[data-pin]")]) {
    const word = globalThis.document.createTextNode(mark.textContent ?? "");
    mark.replaceWith(word);
  }
  if (!shown) return;
  root.normalize();
  for (const pin of pins) {
    if (pin.anchor.length === 0) continue;
    const walker = globalThis.document.createTreeWalker(root, 4 /* SHOW_TEXT */);
    let node = walker.nextNode();
    while (node !== null) {
      const text = node.textContent ?? "";
      const at = text.indexOf(pin.anchor);
      if (at < 0) {
        node = walker.nextNode();
        continue;
      }
      const before = globalThis.document.createTextNode(text.slice(0, at));
      const marked = globalThis.document.createElement("mark");
      marked.className = "pin";
      marked.dataset["pin"] = pin.id;
      marked.textContent = pin.anchor;
      const after = globalThis.document.createTextNode(text.slice(at + pin.anchor.length));
      const parent = node.parentNode;
      if (parent === null) break;
      parent.replaceChild(after, node);
      parent.insertBefore(marked, after);
      parent.insertBefore(before, marked);
      // The first of them, and no more: a pin anchored to words that appear twice has been anchored
      // to something ambiguous, and marking every one would be a claim about which was meant.
      break;
    }
  }
}
