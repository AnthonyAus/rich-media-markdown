/**
 * The front matter a document opens with.
 *
 * It is a block with a known shape — `---`, fields, `---` — and it sits at a known place in the
 * file, which matters more than it looks: a document is saved by **splicing into its own text**
 * rather than round-tripping it through an editor, because a round trip re-flows the file. Knowing
 * where the block starts and ends is what lets it be edited without touching anything else.
 */

export interface FrontMatterField {
  readonly key: string;
  readonly value: string;
}

export interface FrontMatter {
  /** The block exactly as it is written, the `---` lines included. */
  readonly block: string;
  readonly start: number;
  readonly end: number;
  readonly fields: readonly FrontMatterField[];
}

/** A line of `key: value`. Anything else in the block is left as written. */
const FIELD = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/;

export function parseFrontMatter(text: string): FrontMatter | undefined {
  if (!text.startsWith("---")) return undefined;
  const lines = text.split("\n");
  // The closing fence has to be a line of its own; `---` inside a value is not an end. Each line
  // is compared without the `\r` a Windows file leaves on it, while the offsets below stay counts
  // into the file as it was read: recognising a line is not rewriting one, and `end` has to keep
  // pointing at the file's own bytes so a splice lands where the person expects it.
  let close = -1;
  for (let index = 1; index < lines.length; index += 1) {
    const bare = (lines[index] ?? "").replace(/\r$/, "");
    if (bare === "---" || bare === "...") {
      close = index;
      break;
    }
  }
  if (close === -1) return undefined;

  const block = lines.slice(0, close + 1).join("\n");
  const fields: FrontMatterField[] = [];
  for (const line of lines.slice(1, close)) {
    const found = FIELD.exec(line.replace(/\r$/, ""));
    if (found) fields.push({ key: found[1]!, value: found[2] ?? "" });
  }
  return { block, start: 0, end: block.length, fields };
}

/**
 * The block as it is shown. Fields become a definition list; a line that is not a field is kept
 * as written rather than dropped, because a document's own words are not ours to lose.
 */
export function renderFrontMatter(frontMatter: FrontMatter): string {
  const rows = frontMatter.fields
    .map(
      (field) =>
        `<dt>${escapeHtml(field.key)}</dt><dd>${escapeHtml(unquote(field.value))}</dd>`,
    )
    .join("");
  return `<dl class="front-matter">${rows}</dl>`;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && /^(".*"|'.*')$/s.test(trimmed)) return trimmed.slice(1, -1);
  return trimmed;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
