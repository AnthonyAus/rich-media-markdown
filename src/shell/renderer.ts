/**
 * Rendering a document. The shell is handed a renderer rather than owning one, so the
 * shell can be tested without an editor and the editor can change without the shell.
 */

import { createMilkdownRenderer } from "../editor/render.js";
import { parseFrontMatter, renderFrontMatter } from "./front-matter.js";

export interface RenderedCodeBlock {
  readonly language: string;
  readonly meta: string;
  readonly source: string;
}

export interface RenderedDocument {
  readonly html: string;
  /** What the document opens with, when it opens with front matter. */
  readonly frontMatter?: { readonly block: string; readonly fields: readonly { key: string; value: string }[] };
  readonly codeBlocks: readonly RenderedCodeBlock[];
  /** Headings, for the table of contents. */
  readonly headings: readonly { level: number; text: string; id: string }[];
}

export type Renderer = (markdown: string) => RenderedDocument;

/**
 * The renderer the document is really shown through: milkdown reads the document and its
 * schema says what each part means, and the shell's own half — the front matter block, the
 * ids the table of contents points at — is put back over the top.
 *
 * Building it is a step of its own because milkdown's editor is created once and every
 * document is then rendered by the same editor. The renderer it hands back is synchronous,
 * so the shell's contract does not change with it.
 */
export async function createDocumentRenderer(): Promise<Renderer> {
  const milkdown = await createMilkdownRenderer();

  return (markdown: string): RenderedDocument => {
    // The front matter is not prose, and showing `---` as two rules with the fields as
    // paragraphs throws away the only structure the block has.
    const frontMatter = parseFrontMatter(markdown);
    const body = frontMatter ? markdown.slice(frontMatter.end) : markdown;
    const rendered = milkdown.render(body);
    const leading = frontMatter ? [renderFrontMatter(frontMatter)] : [];

    return {
      html: [...leading, rendered.html].join("\n"),
      codeBlocks: rendered.codeBlocks,
      headings: rendered.headings,
      ...(frontMatter
        ? { frontMatter: { block: frontMatter.block, fields: [...frontMatter.fields] } }
        : {}),
    };
  };
}

/**
 * A renderer good enough to see the shell working and to test it: headings, paragraphs
 * and fenced code blocks. The real editor renders the document; this shows the shell's
 * half of the contract without an editor in the way.
 */
export const simpleRenderer: Renderer = (markdown) => {
  const collected: { level: number; text: string; id: string }[] = [];
  const codeBlocks: RenderedCodeBlock[] = [];

  // The front matter is not prose, and showing `---` as two rules with the fields as paragraphs
  // throws away the only structure the block has.
  const frontMatter = parseFrontMatter(markdown);
  let body = markdown;
  const leading: string[] = [];
  if (frontMatter) {
    body = markdown.slice(frontMatter.end);
    leading.push(renderFrontMatter(frontMatter));
  }

  // A file written on Windows keeps its `\r`, and `.` in a regular expression never matches one.
  // Without stripping it here, `# Heading\r` fails every branch below — its heading pattern cannot
  // reach `$` past the carriage return, and its trim is not empty — and the paragraph branch pushes
  // an empty paragraph without moving, which spins forever. The lines are matched without it; the
  // document itself is never rewritten, because rendering is a way of showing the file, not a way
  // of writing it.
  const lines = body.split("\n").map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
  const out: string[] = [...leading];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    const fence = /^```(\S*)[ \t]*(.*)$/.exec(line);
    if (fence) {
      const language = fence[1] ?? "";
      const meta = fence[2] ?? "";
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index]?.startsWith("```")) {
        body.push(lines[index] ?? "");
        index += 1;
      }
      index += 1;
      codeBlocks.push({ language, meta, source: body.join("\n") });
      out.push(
        `<div class="card" data-language="${escapeHtml(language)}" data-meta="${escapeHtml(meta)}">` +
          `<pre class="src">${escapeHtml(body.join("\n"))}</pre></div>`,
      );
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = (heading[1] ?? "#").length;
      const text = heading[2] ?? "";
      const id = `h-${collected.length}`;
      collected.push({ level, text, id });
      out.push(`<h${level} id="${id}">${escapeHtml(text)}</h${level}>`);
      index += 1;
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const list = renderList(lines, index);
      out.push(list.html);
      index = list.next;
      continue;
    }
    if (line.trim().length === 0) {
      index += 1;
      continue;
    }
    const paragraph: string[] = [];
    const start = index;
    while (
      index < lines.length &&
      (lines[index] ?? "").trim().length > 0 &&
      !/^(#{1,6}\s|```)/.test(lines[index] ?? "") &&
      !/^\s*([-*+]|\d+[.)])\s+/.test(lines[index] ?? "")
    ) {
      paragraph.push(lines[index] ?? "");
      index += 1;
    }
    // A line no branch claimed is still not a reason to spin. Every pass through this loop has to
    // move past at least one line, or a document stalls here for ever and takes the process with it.
    if (index === start) index += 1;
    out.push(`<p>${inline(paragraph.join(" "))}</p>`);
  }

  return {
    html: out.join("\n"),
    codeBlocks,
    headings: collected,
    ...(frontMatter
      ? { frontMatter: { block: frontMatter.block, fields: [...frontMatter.fields] } }
      : {}),
  };
};

/** Links are the one inline thing the shell has to act on, so they get a marker. */
function inline(text: string): string {
  return escapeHtml(text).replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (_all, label: string, target: string) =>
      `<a data-link="${target}" href="#">${label}</a>`,
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}


/**
 * One list, and the lists nested inside it.
 *
 * Nesting is by indentation rather than by a marker changing, because markdown allows the same
 * marker at every level and a reader that waits for `-` to become `*` would stop early.
 */
function renderList(lines: readonly string[], start: number): { html: string; next: number } {
  const item = /^([ \t]*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[start] ?? "");
  if (!item) return { html: "", next: start };
  const indent = (item[1] ?? "").length;
  const ordered = /^\d/.test(item[2] ?? "");
  const items: string[] = [];
  let index = start;

  while (index < lines.length) {
    const current = lines[index] ?? "";
    const next = /^([ \t]*)([-*+]|\d+[.)])\s+(.*)$/.exec(current);
    if (!next) break;
    const depth = (next[1] ?? "").length;
    if (depth < indent) break;
    if (depth > indent) {
      // A nested list belongs to the item above it, so it goes inside that item rather than beside it.
      const nested = renderList(lines, index);
      // The item's text comes first and the nested list inside it, which is what a reader expects:
      // splicing the sub-list in front of the word it belongs to reads as a mistake.
      // Open the item above it, nest inside, and close once.
      const last = (items.pop() ?? "<li></li>").replace(/<\/li>$/, "");
      items.push(`${last}${nested.html}</li>`);
      index = nested.next;
      continue;
    }
    items.push(`<li>${inline(next[3] ?? "")}</li>`);
    index += 1;
  }
  return { html: ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`, next: index };
}
