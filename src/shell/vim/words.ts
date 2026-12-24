/**
 * What `w`, `b` and `e` walk over: runs of word characters against runs of whitespace.
 *
 * One definition, used by every surface that moves a caret — the editor model and the rendered
 * pane read their texts differently but they walk the same words, so the walking lives here
 * once rather than twice. A word run is letters, digits, underscores and apostrophes plus
 * anything above plain ASCII; everything else separates them.
 */

const WORD_RUN = /[A-Za-z0-9_'À-￿]+/g;

export interface WordStep {
  readonly motion: "word-next" | "word-prev" | "word-end";
  readonly count: number;
}

/** Where the given motion lands from `at`, applied `count` times. */
export function walkWord(text: string, at: number, step: WordStep): number {
  let pos = Math.max(0, Math.min(at, text.length));
  for (let i = 0; i < step.count; i += 1) {
    if (step.motion === "word-prev") pos = prevWord(text, pos);
    else if (step.motion === "word-end") pos = Math.max(0, nextWord(text, pos) - 1);
    else pos = nextWord(text, pos);
  }
  return pos;
}

/** The bounds of the word at or just after `at`; null when the caret sits in whitespace. */
export function wordAt(text: string, at: number, wide = false): { from: number; to: number } | null {
  // A caret past the last character stands on nothing, and nothing has no word around it.
  if (at >= text.length) return null;
  const sep = wide ? /\s/.source : /[^\S]/.source;
  const pattern = wide ? /\S+/gy : new RegExp(WORD_RUN.source, "gy");
  void sep; // kept honest below: wide walks non-whitespace runs, narrow walks word runs
  let i = Math.max(0, Math.min(at, text.length));
  if (i < text.length && !patternMatchesAt(pattern, text, i)) {
    while (i < text.length && pattern.test(text.slice(i))) i += 1; // skip a separator-free oddity
  }
  // Slide left into the middle of a run, then take the whole run.
  let start = i;
  pattern.lastIndex = 0;
  while (start > 0) {
    pattern.lastIndex = start - 1;
    const probe = pattern.exec(text.slice(0, start));
    if (probe === null || probe.index + probe[0].length !== start) break;
    start -= 1;
  }
  pattern.lastIndex = start;
  const match = pattern.exec(text);
  if (match === null || match.index !== start || match[0].length === 0) return null;
  return { from: match.index, to: match.index + match[0].length };
}

function patternMatchesAt(pattern: RegExp, text: string, at: number): boolean {
  pattern.lastIndex = at;
  const match = pattern.exec(text);
  return match !== null && match.index === at;
}

/** Where `w` lands: past the word under the caret, over any whitespace, at the next word's start. */
export function nextWord(text: string, from: number): number {
  let i = Math.max(0, Math.min(from, text.length));
  while (i < text.length && !/\s/.test(text[i]!)) i += 1;
  while (i < text.length && /\s/.test(text[i]!)) i += 1;
  return Math.min(i, text.length);
}

/** Where `b` lands: back over any whitespace, then to the start of the word that follows it. */
export function prevWord(text: string, at: number): number {
  let i = Math.max(0, Math.min(at, text.length));
  while (i > 0 && /\s/.test(text[i - 1]!)) i -= 1;
  while (i > 0 && !/\s/.test(text[i - 1]!)) i -= 1;
  return i;
}
