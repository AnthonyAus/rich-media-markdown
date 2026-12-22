import { JSDOM } from "jsdom";
import type { MilkdownRenderer } from "../src/editor/render.js";
import { beforeAll, describe, expect, it } from "vitest";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
for (const key of [
  "window", "document", "DOMParser", "Node", "HTMLElement", "Element", "Text",
  "Range", "MutationObserver", "getComputedStyle",
] as const) {
  const value = (dom.window as unknown as Record<string, unknown>)[key];
  if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value;
}

const { createMilkdownRenderer } = await import("../src/editor/render.js");

let renderer: MilkdownRenderer;

beforeAll(async () => {
  renderer = await createMilkdownRenderer();
});

/** The markup a fragment renders to, without the shell's post-processing in the way. */
function htmlOf(markdown: string): string {
  return renderer.render(markdown).html;
}

describe("rendering through milkdown", () => {
  it("renders emphasis, inline code and a heading", () => {
    const html = htmlOf("# Title\n\nSome **bold** and `code`.\n");
    expect(html).toContain("<h1");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<code>code</code>");
  });

  it("renders a list as a list", () => {
    const html = htmlOf("- one\n- two\n");
    expect(html).toContain("<ul");
    expect(html).toContain("<li");
  });

  it("gives every heading the id the table of contents points at", () => {
    const rendered = renderer.render("# One\n\n## Two\n\n### Three\n");
    expect(rendered.html).toContain('id="h-0"');
    expect(rendered.html).toContain('id="h-1"');
    expect(rendered.html).toContain('id="h-2"');
    expect(rendered.headings).toEqual([
      { level: 1, text: "One", id: "h-0" },
      { level: 2, text: "Two", id: "h-1" },
      { level: 3, text: "Three", id: "h-2" },
    ]);
  });

  it("marks a link with what it points at, and keeps its href", () => {
    const html = htmlOf("See [the other document](other.md).\n");
    expect(html).toContain('data-link="other.md"');
    // The href is the link's own: taking it away to follow a click would take a middle
    // click's with it.
    expect(html).toContain('href="other.md"');
  });

  it("leaves an image's source alone rather than following it", () => {
    // An image is not a link to follow; milkdown emits no anchor for it.
    expect(htmlOf("![alt](picture.png)\n")).not.toContain("data-link");
  });
});

describe("the code block", () => {
  it("keeps the language and the info string's attributes on the card", () => {
    // T16 found milkdown's own node drops everything after the language. Ours is the
    // reason this app has a code block node of its own.
    const rendered = renderer.render("```d2 app=isometric theme=dark\nA -> B\n```\n");
    expect(rendered.html).toContain('<div class="card"');
    expect(rendered.html).toContain('data-language="d2"');
    expect(rendered.html).toContain('data-meta="app=isometric theme=dark"');
    expect(rendered.codeBlocks).toEqual([
      { language: "d2", meta: "app=isometric theme=dark", source: "A -> B" },
    ]);
  });

  it("shows the source, so a card with no app still says something", () => {
    // T07: a card shows its source first; the source is always true.
    const rendered = renderer.render("```d2\nA -> B\n```\n");
    expect(rendered.html).toContain('<pre class="src"><code>A -&gt; B</code></pre>');
    expect(rendered.codeBlocks[0]?.source).toBe("A -> B");
  });

  it("escapes the source rather than trusting it", () => {
    // The renderer's half of T07's purity: escaped markup out. A document that says
    // `<script>` says it as text.
    const html = htmlOf("```mermaid\n<script>alert(1)</script>\n```\n");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("carries a language with no app mapped, so a typo does not lock the viewer out", () => {
    const rendered = renderer.render("```d3 app=isometric\nA -> B\n```\n");
    expect(rendered.codeBlocks[0]).toEqual({
      language: "d3",
      meta: "app=isometric",
      source: "A -> B",
    });
  });

  it("marks a plain fence too, with nothing to choose from", () => {
    const rendered = renderer.render("```\nplain\n```\n");
    expect(rendered.codeBlocks).toEqual([{ language: "", meta: "", source: "plain" }]);
  });

  it("keeps a nested fence's inner ticks as text", () => {
    const rendered = renderer.render("````d2\n```\nx\n```\n````\n");
    expect(rendered.codeBlocks[0]?.source).toBe("```\nx\n```");
  });
});

describe("the renderer's own state", () => {
  it("renders one document after another without carrying either over", () => {
    const first = renderer.render("# First\n\n```d2\nA\n```\n");
    const second = renderer.render("## Second\n");
    expect(first.headings).toHaveLength(1);
    expect(second.headings).toEqual([{ level: 2, text: "Second", id: "h-0" }]);
    expect(second.codeBlocks).toEqual([]);
    expect(second.html).not.toContain("card");
  });
});
