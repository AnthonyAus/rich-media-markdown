/**
 * The words a paragraph cell shows.
 *
 * A cell names a document rather than holding one, so the fence never carries a copy of the
 * prose: the Space is the record, and a board that copied it would be a second opinion about what
 * a document says. What is left here is finding the words once they have been read.
 *
 * A section is a heading's slug, the same thing a link's `#part` names, so `notes/x.md#boundaries`
 * means the words under the heading that a plain renderer would call `boundaries`.
 */

/** The slug a heading gives itself, the way a renderer gives one. */
export function slugOf(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

/**
 * A document's words, or the section it names.
 *
 * `undefined` means the section is not in the document, which is not the same as an empty one: a
 * cell shown as blank would be a cell saying nothing about a document that does say something.
 */
export function extractSection(markdown: string, section?: string): string | undefined {
  if (section === undefined || section.length === 0) return markdown;
  const lines = markdown.split("\n");
  let start = -1;
  let level = 0;
  let fence = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = (lines[index] ?? "").replace(/\r$/, "");
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) continue;
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading === null) continue;
    if (slugOf(heading[2] ?? "") === section) {
      start = index;
      level = (heading[1] ?? "#").length;
      break;
    }
  }
  if (start === -1) return undefined;
  const out: string[] = [];
  fence = false;
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = (lines[index] ?? "").replace(/\r$/, "");
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (!fence) {
      const next = /^(#{1,6})\s+/.exec(line);
      if (next !== null && (next[1] ?? "#").length <= level) break;
    }
    out.push(line);
  }
  return out.join("\n").trim();
}
