/**
 * Rendering a document through milkdown, without an editor view.
 *
 * The document is parsed into a ProseMirror document and serialised to DOM by the schema
 * milkdown built, so what is rendered is what milkdown's own grammar says the document
 * means — not a hand-written approximation of it. There is no view: nothing here is
 * editable, and editing stays the textarea's. Saving never round-trips through this,
 * because milkdown's serialiser re-flows the text it writes.
 *
 * The DOM is post-processed into the shape the shell already knows how to live with:
 * headings carry the ids the table of contents points at, code blocks are wrapped in the
 * `.card` the mounter looks for, and links carry `data-link` so the shell can follow them.
 */

import { Editor, parserCtx, rootCtx, schemaCtx } from "@milkdown/core";
import { DOMSerializer } from "@milkdown/prose/model";

import { commonmarkWithOurCodeBlock } from "./preset.js";

export interface RenderedHeading {
  readonly level: number;
  readonly text: string;
  readonly id: string;
}

export interface RenderedCodeBlock {
  readonly language: string;
  readonly meta: string;
  readonly source: string;
}

export interface RenderedBody {
  readonly html: string;
  readonly headings: readonly RenderedHeading[];
  readonly codeBlocks: readonly RenderedCodeBlock[];
}

export interface MilkdownRenderer {
  readonly render: (markdown: string) => RenderedBody;
  readonly destroy: () => Promise<unknown>;
}

/**
 * Build the renderer. One editor serves every document: creating it is the expensive part,
 * and parsing a document is not.
 */
export async function createMilkdownRenderer(): Promise<MilkdownRenderer> {
  const root = document.createElement("div");
  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
    })
    // No view. A view is a live editor sitting on a DOM, and this renderer has neither to
    // give nor to take away: the document is parsed and serialised, and the shell puts the
    // result into the page itself. Building one would be work done for nothing, and a
    // second document for the shell to have to keep out of the way of.
    .enableView(false)
    .use(commonmarkWithOurCodeBlock())
    .create();

  return {
    render(markdown: string): RenderedBody {
      return editor.action((ctx) => {
        const doc = ctx.get(parserCtx)(markdown);
        const fragment = DOMSerializer.fromSchema(ctx.get(schemaCtx)).serializeFragment(
          doc.content,
          { document },
        );
        const container = document.createElement("div");
        container.appendChild(fragment);

        const headings = giveHeadingsIds(container);
        const codeBlocks = wrapCodeBlocks(container);
        markLinks(container);

        return { html: container.innerHTML, headings, codeBlocks };
      });
    },
    destroy: () => editor.destroy(),
  };
}

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"];

function giveHeadingsIds(container: HTMLElement): RenderedHeading[] {
  const headings: RenderedHeading[] = [];
  for (const element of Array.from(container.querySelectorAll(HEADINGS.join(",")))) {
    const heading = element as HTMLElement;
    const id = `h-${headings.length}`;
    heading.id = id;
    // A link written `#domain-map` names the heading by its words, not by the id this shell gave
    // it, so both are carried: the id for the table of contents, the slug for whoever linked here.
    heading.dataset["slug"] = slugOf(heading.textContent ?? "");
    headings.push({
      level: Number(heading.tagName.slice(1)),
      text: heading.textContent ?? "",
      id,
    });
  }
  return headings;
}

/**
 * The name a markdown link gives a heading: lowercased, punctuation gone, spaces as dashes. The
 * same rule GitHub applies, and the reason is that a document's own links are written against it.
 */
function slugOf(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

/**
 * A fenced block becomes a card, which is what the shell mounts an app into. The language
 * and the info string's attributes travel on the card, and the source under `pre.src`,
 * because that is where the shell reads both from.
 */
function wrapCodeBlocks(container: HTMLElement): RenderedCodeBlock[] {
  const codeBlocks: RenderedCodeBlock[] = [];
  for (const pre of Array.from(container.querySelectorAll("pre"))) {
    const element = pre as HTMLElement;
    const language = element.dataset["language"] ?? "";
    const meta = element.dataset["meta"] ?? "";
    const source = element.textContent ?? "";

    const card = document.createElement("div");
    card.className = "card";
    card.dataset["language"] = language;
    card.dataset["meta"] = meta;

    // The card is where the shell reads the block from, so the attributes live there and
    // only there: the same pair on both would be two places to keep in agreement.
    delete element.dataset["language"];
    delete element.dataset["meta"];
    element.classList.add("src");
    element.replaceWith(card);
    card.appendChild(element);

    codeBlocks.push({ language, meta, source });
  }
  return codeBlocks;
}

/**
 * The shell follows `data-link`, so every link says what it points at. The `href` stays
 * what milkdown wrote rather than becoming `#`: following is the click's business, and
 * taking the target away would take a middle click's with it.
 */
function markLinks(container: HTMLElement): void {
  for (const anchor of Array.from(container.querySelectorAll("a[href]"))) {
    const element = anchor as HTMLElement;
    element.dataset["link"] = element.getAttribute("href") ?? "";
  }
}
