/**
 * What a save writes.
 *
 * A rich editor keeps its own model of the document, so asking it for the whole document
 * asks it to write the whole document — and a serialiser writes what it likes, not what was
 * there. Editing one paragraph then moves a line ending in the paragraph below it, which is
 * a change nobody made and nobody would look for in a diff.
 *
 * So a save is not a serialisation. It is a splice. milkdown's source layout says which byte
 * range of the file each top-level block was read from, and a block the edit did not touch is
 * written back as the bytes it came from. Only the blocks that changed are serialised. The
 * gaps between blocks are the file's too, and stay the file's: an edit inside one block is no
 * reason to rewrite the blank line below it.
 */

import type { Node } from "@milkdown/prose/model";

/** Where each of a document's top-level blocks came from in the file. */
export interface BlockLayout {
  /** The file's own text, as it was read. */
  readonly source: string;
  /**
   * One range per top-level block of `doc`, in order; `null` where a block has no range,
   * which means the file cannot say where that block was and so cannot be written back as
   * it was. `null` for the whole list means milkdown laid the document out at all.
   */
  readonly blocks: readonly ({ readonly from: number; readonly to: number } | null)[] | null;
  /** The document those blocks were read into. */
  readonly doc: Node;
}

/** A block's markdown, written by the editor's own serialiser. */
export type SerialiseBlock = (node: Node) => string;

/** Two blocks that are not adjacent get this between them. */
const JOIN = "\n\n";
/** A document ends with a newline because markdown wants one. */
const END = "\n";

export function spliceSave(original: BlockLayout, edited: Node, serialise: SerialiseBlock): string {
  const from = original.blocks;
  const ranges = from ?? [];
  const bytes = (index: number): string => {
    const range = ranges[index];
    return range ? original.source.slice(range.from, range.to) : "";
  };

  // Whatever the file wrote before its first block is kept as it is. What came after the
  // last block is not a separate thing to keep: it is the span after that block, which is
  // what `between` returns, and pushing it twice would end the file with two newlines.
  const first = ranges[0];
  const head = first ? original.source.slice(0, first.from) : "";

  const now: Node[] = [];
  for (let index = 0; index < edited.childCount; index += 1) now.push(edited.child(index));

  // A block is the block it was if it says the same thing. Nodes are not compared, because
  // the live editor puts attributes of its own on the document — a heading's slug id, a
  // list's markers — and a node carrying those is not equal to the node it was read as,
  // however little it changed. What a block says is what a save is about.
  const wasSaid: string[] = [];
  for (let index = 0; index < original.doc.childCount; index += 1) wasSaid.push(said(bytes(index)));
  const isSaid: string[] = now.map((node) => said(serialise(node)));

  // A file that held nothing holds nothing to write back. What the editor makes of an empty
  // document is its own — an empty paragraph — and splicing it into an empty file would put
  // two newlines where the file had none. So an empty file is written as what it now says.
  if (original.source.trim().length === 0) {
    const blocks: string[] = [];
    for (let index = 0; index < edited.childCount; index += 1) {
      blocks.push(written(edited.child(index), serialise));
    }
    return blocks.join(JOIN);
  }

  const out: string[] = [head];
  // Where the file stands: the block whose end the next gap is measured from. It is kept
  // across a block that changed and across one that went, because the gap belongs to the
  // file and not to the block either side of it.
  const last = original.doc.childCount - 1;
  let stood: number | null = null;

  for (const step of align(wasSaid, isSaid)) {
    if (step.kind === "delete") {
      stood = step.old;
      continue;
    }
    if (step.kind === "pair") {
      // A gap is measured from the block it comes *before*, so a block that is the file's
      // keeps the gap the file had above it whatever happened to the block above that.
      if (step.old > 0) out.push(between(original, step.old - 1));
      else if (out.length > 1) out.push(JOIN);
      out.push(wasSaid[step.old] === isSaid[step.now] ? bytes(step.old) : written(now[step.now]!, serialise));
      stood = step.old;
      continue;
    }
    // A block the file did not have has no gap above it in the file, so markdown joins it.
    // The file's end is not a gap between blocks either, so one added after the last block
    // is joined the way blocks are joined rather than the way the file happened to end.
    if (out.length > 1) out.push(stood === null || stood === last ? JOIN : between(original, stood));
    out.push(written(now[step.now]!, serialise));
    stood = null;
  }

  out.push(stood === null ? END : between(original, stood));
  return out.join("");
}

/** One step of the way from the file's blocks to the edited document's. */
type Step =
  | { readonly kind: "pair"; readonly old: number; readonly now: number }
  | { readonly kind: "insert"; readonly now: number }
  | { readonly kind: "delete"; readonly old: number };

/**
 * The steps between the two documents' blocks, in order. Blocks that say the same thing are
 * paired; one only the edited document has is inserted; one only the file had went. The
 * pairing is the longest such sequence, so a save writes back as little as it can.
 */
function align(was: readonly string[], now: readonly string[]): readonly Step[] {
  const rows = was.length;
  const cols = now.length;
  const table: number[][] = [];
  for (let i = 0; i <= rows; i += 1) table.push(new Array<number>(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      table[i]![j] =
        was[i] === now[j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }

  const steps: Step[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (was[i] === now[j]) {
      steps.push({ kind: "pair", old: i, now: j });
      i += 1;
      j += 1;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      steps.push({ kind: "delete", old: i });
      i += 1;
    } else {
      steps.push({ kind: "insert", now: j });
      j += 1;
    }
  }
  while (j < cols) {
    steps.push({ kind: "insert", now: j });
    j += 1;
  }
  return steps;
}

/**
 * The file's own text from the end of block `index` to the start of the next one, or to the
 * end of the file when it was the last. That span holds the blank lines and the line
 * endings between two blocks, which are the file's to keep.
 */
function between(original: BlockLayout, index: number): string {
  const ranges = original.blocks ?? [];
  const range = ranges[index];
  if (!range) return JOIN;
  const next = ranges[index + 1];
  return original.source.slice(range.to, next ? next.from : original.source.length);
}

/**
 * A block the serialiser has to write, with the newline it ends on taken off. The gap above
 * and below a block is the file's, and it already separates; a newline the serialiser added
 * would be a second one, and the file never had one there.
 */
function written(node: Node, serialise: SerialiseBlock): string {
  return serialise(node).replace(/\s+$/, "");
}

/**
 * What a block says, for comparing it with what it was said as. Trailing whitespace goes,
 * and so does the difference between one kind of line ending and another: the serialiser
 * writes LF whatever the file held, and a fence's inner newlines are the file's, not the
 * editor's. Neither is a change anybody made. Nothing is written from this string, so
 * nothing is lost by reading it that way — the bytes that get written are the file's own.
 */
function said(markdown: string): string {
  return markdown.replace(/\r\n/g, "\n").replace(/\s+$/, "");
}
