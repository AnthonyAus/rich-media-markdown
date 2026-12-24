/**
 * The rendered View under vim: one flat text over the document pane, and a caret that moves.
 *
 * The View is HTML this app wrote, so its text can be indexed once per render — every text node
 * recorded with where it sits in the flat text — and everything vim asks of a reading surface
 * becomes arithmetic over that index plus small DOM courtesies: a caret cell wrapped around the
 * character under it, matches wrapped in marks, the pane scrolled to where the person is.
 *
 * Highlights and the caret split text nodes but never change what they say, so the index built
 * for one render stays true across any number of queries; a new render throws it away.
 */

import type { Hit } from "./search.js";

interface Segment {
  readonly node: Text;
  readonly start: number; // offset in the flat text where this node's text begins
}

export interface ViewCaret {
  readonly block: number;
  readonly offset: number;
}

const SKIP = new Set(["SCRIPT", "STYLE", "IFRAME", "MARK"]);

export class ViewSurface {
  private segments: Segment[] = [];
  private blocks: { readonly element: HTMLElement; readonly text: string; readonly start: number }[] = [];
  private total = 0;
  private caretCell?: HTMLElement | undefined;
  private caret: ViewCaret = { block: 0, offset: 0 };

  constructor(readonly container: HTMLElement) {
    this.rebuild();
  }

  /** Index the pane afresh: called when a render replaces its contents. */
  rebuild(): void {
    this.segments = [];
    this.blocks = [];
    this.caretCell = undefined;
    this.caret = { block: 0, offset: 0 };
    let cursor = 0;
    const push = (node: Node): void => {
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === 3) {
          const text = child as Text;
          if ((text.data ?? "").length === 0) continue;
          this.segments.push({ node: text, start: cursor });
          cursor += text.data!.length;
        } else if (child.nodeType === 1) {
          const element = child as HTMLElement;
          if (SKIP.has(element.tagName)) continue;
          const before = cursor;
          push(child);
          if (element === node || cursor === before) continue;
          // A block boundary contributes the newline its flat neighbours share.
          if (cursor > before) {
            this.blocks.push({ element, text: "", start: before });
            cursor += 1;
          }
        }
      }
    };
    // Walk top-level elements as the lines: each is one "line" for j and k to walk between.
    for (const child of Array.from(this.container.children)) {
      if (child.nodeType !== 1) continue;
      const element = child as HTMLElement;
      if (SKIP.has(element.tagName)) continue;
      const before = cursor;
      push(child);
      this.blocks.push({ element, text: this.textBetween(before, cursor), start: before });
      if (cursor > before) cursor += 1; // the newline between blocks, held in the flat text
    }
    this.total = cursor;
  }

  text(): string {
    return this.flatText();
  }

  length(): number {
    return this.total;
  }

  caretPosition(): ViewCaret {
    return this.caret;
  }

  /** Absolute offset of the caret in the flat text. */
  caretOffset(): number {
    const block = this.blocks[this.caret.block];
    return block ? block.start + this.caret.offset : 0;
  }

  setCaret(block: number, offset: number): void {
    const bounded = Math.max(0, Math.min(block, this.blocks.length - 1));
    const text = this.blocks[bounded]?.text ?? "";
    this.caret = { block: bounded, offset: Math.max(0, Math.min(offset, text.length)) };
    this.drawCaret();
  }

  /** Move the caret along the flat text by an absolute offset (used by travel and commit). */
  setCaretAtOffset(offset: number): void {
    const clamped = Math.max(0, Math.min(offset, Math.max(0, this.total - 1)));
    let block = 0;
    for (let i = 0; i < this.blocks.length; i += 1) {
      const b = this.blocks[i]!;
      if (b.start <= clamped) block = i;
    }
    const b = this.blocks[block]!;
    this.setCaret(block, clamped - b.start);
  }

  /** How many blocks the pane holds, and what the i-th one says. */
  blockCount(): number {
    return this.blocks.length;
  }

  blockText(index: number): string | undefined {
    return this.blocks[index]?.text;
  }

  headingBlocks(): number[] {
    const out: number[] = [];
    this.blocks.forEach((block, index) => {
      if (/^H[1-6]$/.test(block.element.tagName)) out.push(index);
    });
    return out;
  }

  /** The characters [from, to) cover, for a highlight pass. */
  segmentsFor(hit: Hit): { node: Text; from: number; to: number }[] {
    const out: { node: Text; from: number; to: number }[] = [];
    for (const segment of this.segments) {
      const end = segment.start + segment.node.data!.length;
      const from = Math.max(hit.start, segment.start);
      const to = Math.min(hit.end, end);
      if (from < to) out.push({ node: segment.node, from: from - segment.start, to: to - segment.start });
    }
    return out;
  }

  /** Wrap every hit in a mark, the current one brighter. Previous marks come off first; the
   *  text never changes. Travel re-calls this so the brightness walks with the count. */
  highlight(hits: Hit[], active = -1): void {
    this.unwrapMarks();
    // Splitting text nodes moved every offset the old index knew: rebuild before measuring again.
    this.rebuild();
    for (const [index, hit] of hits.entries()) {
      if (hit.start === hit.end) continue;
      for (const part of this.segmentsFor(hit)) {
        const { node } = part;
        let target = node;
        if (part.to < node.data!.length) target = node.splitText(part.to);
        if (part.from > 0) target = target.splitText(part.from);
        const mark = this.container.ownerDocument.createElement("mark");
        mark.className = index === active ? "vim-match vim-match-active" : "vim-match";
        target.parentNode?.replaceChild(mark, target);
        mark.appendChild(target);
      }
    }
  }

  clearHighlight(): void {
    this.unwrapMarks();
  }

  private unwrapMarks(): void {
    const doc = this.container.ownerDocument;
    for (const mark of Array.from(doc.querySelectorAll("mark.vim-match"))) {
      const parent = mark.parentNode;
      if (parent === null) continue;
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
      parent.removeChild(mark);
    }
    // Marks splitting a text node are gone as elements; the words stand as they did.
  }

  /** Where the selected text sits in the flat coordinates, for a surround target. */
  selectionRange(): { from: number; to: number } | null {
    const selection = this.container.ownerDocument.defaultView?.getSelection();
    if (selection === null || selection === undefined || selection.isCollapsed || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (!this.container.contains(range.startContainer) || !this.container.contains(range.endContainer)) return null;
    const from = this.offsetOf(range.startContainer, range.startOffset);
    const to = this.offsetOf(range.endContainer, range.endOffset);
    if (from === null || to === null) return null;
    return { from: Math.min(from, to), to: Math.max(from, to) };
  }

  private offsetOf(node: Node, offset: number): number | null {
    if (node.nodeType === 3) {
      const segment = this.segments.find((s) => s.node === node);
      return segment === undefined ? null : segment.start + offset;
    }
    // An element anchor sits at the offset of its first (or last) text child.
    const walker = this.container.ownerDocument.createTreeWalker(node, 4);
    const first = walker.nextNode() as Text | null;
    if (first !== null) {
      const found = this.offsetOf(first, 0);
      if (found !== null) return found;
    }
    return null;
  }

  scrollCaretIntoView(): void {
    // Real layouts scroll the cell into sight; a headless one has no pixels to argue about, and
    // saying nothing beats throwing at a test double that never claimed a screen.
    this.caretCell?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  private drawCaret(): void {
    this.caretCell?.remove();
    this.caretCell = undefined;
    const block = this.blocks[this.caret.block];
    if (block === undefined) return;
    const segment = this.segments.find(
      (s) => s.start >= block.start && s.start < block.start + block.text.length + 1,
    );
    const doc = this.container.ownerDocument;
    const cell = doc.createElement("span");
    cell.className = "vim-caret";
    this.caretCell = cell;
    if (segment === undefined) {
      block.element.appendChild(cell);
      return;
    }
    const local = this.caretOffset() - segment.start;
    const clamped = Math.max(0, Math.min(local, segment.node.data!.length));
    let target = segment.node;
    if (clamped < target.data!.length) target = target.splitText(clamped);
    target.parentNode?.insertBefore(cell, target.nextSibling ?? null);
  }

  private flatText(): string {
    // Rebuilt from the index rather than stored twice: the marks in the tree must not leak in.
    let out = "";
    let last = 0;
    for (const segment of this.segments) {
      if (segment.start > last) out += "\n".repeat(segment.start - last);
      out += segment.node.data!;
      last = segment.start + segment.node.data!.length;
    }
    return out;
  }

  private textBetween(from: number, to: number): string {
    let out = "";
    for (const segment of this.segments) {
      const end = segment.start + segment.node.data!.length;
      const a = Math.max(from, segment.start);
      const b = Math.min(to, end);
      if (a < b) out += segment.node.data!.slice(a - segment.start, b - segment.start);
    }
    return out;
  }
}
