/**
 * Rendering a document. The shell is handed a renderer rather than owning one, so the
 * shell can be tested without an editor and the editor can change without the shell.
 */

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

  const lines = body.split("\n");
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
    if (line.trim().length === 0) {
      index += 1;
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length && (lines[index] ?? "").trim().length > 0 && !/^(#{1,6}\s|```)/.test(lines[index] ?? "")) {
      paragraph.push(lines[index] ?? "");
      index += 1;
    }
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
