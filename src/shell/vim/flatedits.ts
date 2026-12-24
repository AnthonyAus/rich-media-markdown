/**
 * Small pure surgery on a document's flat text: apply a set of edits back to front, move them
 * into one block's own coordinates, and say where a caret would stand afterwards.
 */

export interface FlatEdit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** The source with every edit applied, highest offset first so earlier ones stay true. */
export function applyEditsToString(source: string, edits: readonly FlatEdit[]): string {
  let next = source;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
    next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  }
  return next;
}

/** The same edits read against one block: their offsets minus where that block begins. */
export function shiftEdits(edits: readonly FlatEdit[], blockStart: number): FlatEdit[] {
  return edits.map((edit) => ({ start: edit.start - blockStart, end: edit.end - blockStart, text: edit.text }));
}

/** Where a caret at `at` lands once these edits are applied: dragged by what stands before it. */
export function caretAfterEdits(source: string, edits: readonly FlatEdit[], at: number): number {
  let delta = 0;
  for (const edit of [...edits].sort((a, b) => a.start - b.start)) {
    if (edit.start >= at) break;
    delta += edit.text.length - (edit.end - edit.start);
  }
  return Math.max(0, Math.min(source.length, at + delta));
}
