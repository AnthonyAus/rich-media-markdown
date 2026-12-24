/**
 * Aligning a block's plain text with its own markdown.
 *
 * A block's characters are what the reader sees; its markdown is those same characters with
 * markup woven between them — wrappers, prefixes, link brackets and targets. Nothing is ever
 * removed or reordered by that weaving, only inserted, so a single forward walk can say where
 * every plain character stands in the markdown, and where a caret between two of them belongs.
 */

/** For every plain offset (including one past the last character), the markdown offset it stands at. */
export function alignPlainToSource(plain: string, source: string): number[] {
  const map: number[] = new Array(plain.length + 1).fill(source.length);
  let j = 0;
  for (let i = 0; i < plain.length; i += 1) {
    const wanted = plain[i]!;
    while (j < source.length && source[j] !== wanted) j += 1;
    if (j >= source.length) {
      // Whatever the markdown holds beyond here was never in the plain text's sight.
      for (let rest = i; rest <= plain.length; rest += 1) map[rest] = source.length;
      return map;
    }
    map[i] = j;
    j += 1;
  }
  map[plain.length] = j;
  return map;
}
