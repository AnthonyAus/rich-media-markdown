/**
 * What a document can say about itself in one line.
 *
 * Hosts that show several app cards need a caption for each: a title, and when the document does
 * not carry one, the first words of its own prose. The derivation reads only what the document
 * already says — front matter, then the first heading outside a code fence, then the first
 * paragraph — because a description the document never wrote would be ours, not theirs.
 */

import { parseFrontMatter } from "../shell/front-matter.js";

export interface Description {
  readonly title: string;
  /** Empty when the document has no prose to offer; callers fall back rather than invent. */
  readonly summary: string;
}

/** How long a summary may be before it stops being brief. Cut at a word boundary, marked. */
const SUMMARY_LIMIT = 200;

/** The basename of a path without its extension, as the last-resort title. */
export function titleFromPath(path: string): string {
  const base = path.split("/").filter(Boolean).pop() ?? path;
  return base.replace(/\.(md|markdown|txt)$/i, "").replace(/[-_]+/g, " ").trim() || path;
}

/** Markdown marks stripped so the words remain and the syntax does not. */
function plain(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")     // images leave their alt text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")      // links leave their label
    .replace(/<[^>]*>/g, "")                       // raw html tags go
    .replace(/^[>#\-*+]\s+/, "")                   // a leading block mark
    .replace(/`([^`]*)`/g, "$1")                     // inline code keeps its words
    .replace(/\*\*([^*]+)\*\*/g, "$1")             // bold
    .replace(/__([^_]+)__/g, "$1")                   // bold, underscore form
    .replace(/\*([^*]+)\*/g, "$1")                  // emphasis
    .replace(/(?<![\w])_([^_]+)_(?![\w])/g, "$1")   // emphasis, but never an inside-word underscore
    .replace(/~~([^~]+)~~/g, "$1")                   // strike
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(text: string): string {
  if (text.length <= SUMMARY_LIMIT) return text;
  const cut = text.slice(0, SUMMARY_LIMIT);
  const last = cut.lastIndexOf(" ");
  return `${last > SUMMARY_LIMIT / 2 ? cut.slice(0, last) : cut}…`;
}

/**
 * Lines of a document outside fenced code blocks, paired with their index, so neither a heading nor
 * a paragraph can be found inside someone's example.
 */
function proseLines(text: string): { line: string; index: number }[] {
  const out: { line: string; index: number }[] = [];
  let fence: string | null = null;
  text.split("\n").forEach((line, index) => {
    const mark = /^\s*(```|~~~)/.exec(line);
    if (mark) {
      const opener = mark[1]!.slice(0, 3);
      fence = fence === null ? opener : fence === opener ? null : fence;
      return;
    }
    if (fence === null) out.push({ line: line.replace(/\r$/, ""), index });
  });
  return out;
}

/** The first ATX (`# …`) or setext (a line underlined with `=` or `-`) heading, without its marks. */
function firstHeading(lines: readonly { line: string; index: number }[]): string | undefined {
  for (let i = 0; i < lines.length; i += 1) {
    const atx = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(lines[i]!.line);
    if (atx) return plain(atx[1]!);
    const under = lines[i + 1]?.line;
    if (atx === undefined && under !== undefined && /^\s*={2,}\s*$/.test(under) && lines[i]!.line.trim()) {
      return plain(lines[i]!.line);
    }
  }
  return undefined;
}

/** The first paragraph of real prose: not a heading, mark, fence, table rule or empty line. */
function firstParagraph(lines: readonly { line: string; index: number }[], after: number): string {
  const gathered: string[] = [];
  for (const { line, index } of lines) {
    if (index < after) continue;
    const bare = line.trim();
    if (!bare) {
      if (gathered.length) break;                  // a blank line ends the paragraph
      continue;
    }
    if (/^(#{1,6}\s|>|```|~~~|\s*\||\s*[-*+]\s|\s*\d+[.)]\s|={3,}$|-{3,}$)/.test(bare)) {
      if (gathered.length) break;
      continue;                                    // skip structural lines until prose starts
    }
    gathered.push(bare);
    if (gathered.join(" ").length > SUMMARY_LIMIT) break;
  }
  return truncate(plain(gathered.join(" ")));
}

/**
 * The title and brief description of one document's text. Front matter wins over headings, which
 * win over the file's name; the summary is the first prose the document writes, or nothing.
 */
export function describeDocument(path: string, text: string): Description {
  const front = parseFrontMatter(text);
  const field = (key: string) => front?.fields.find((f) => f.key.toLowerCase() === key)?.value.trim();
  const body = front ? text.slice(front.block.length) : text;
  const lines = proseLines(body);
  const title = field("title") || firstHeading(lines) || titleFromPath(path);
  const headingEnd = lines.find(({ line }) => /^#{1,6}\s/.test(line))?.index ?? -1;
  const summary = field("description") || field("summary") || firstParagraph(lines, headingEnd + 1);
  return { title, summary };
}
