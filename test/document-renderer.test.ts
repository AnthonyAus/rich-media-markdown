/**
 * The shell driven by the renderer the View actually ships with.
 *
 * The shell's own tests hand it `simpleRenderer`, so what they prove is the shell's half
 * of the contract. These prove the other half: that the document milkdown renders is the
 * document the shell knows how to live with — cards it can mount into, links it can
 * follow, headings for the table of contents.
 */

import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Shell } from "../src/shell/shell.js";
import type { ShellDeps } from "../src/shell/shell.js";
import { createDocumentRenderer, type Renderer } from "../src/shell/renderer.js";

const dom = new JSDOM(`<!doctype html><body></body>`, { url: "https://h.test/" });
(globalThis as never as { window: unknown }).window = dom.window;
(globalThis as never as { document: unknown }).document = dom.window.document;

const DOCUMENT = [
  "---",
  "title: A note",
  "---",
  "",
  "# A note",
  "",
  "See [the other note](notes/one.md).",
  "",
  "```d2 app=isometric",
  "A -> B",
  "```",
  "",
].join("\n");

async function make(render: Renderer, overrides: Partial<ShellDeps> = {}) {
  const root = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(root);
  const shell = new Shell({
    root,
    list: async () => [
      { name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true },
    ],
    read: async () => DOCUMENT,
    render,
    configuration: () => ({ servers: {}, mappings: {} }),
    faultsFor: async () => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    resolveLink: async (target: string) => (target.startsWith("notes/") ? target : undefined),
    ...overrides,
  });
  return { shell, root };
}

const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

describe("the shell over the milkdown renderer", () => {
  it("mounts nothing but finds the card, with the language and the info string", async () => {
    const render = await createDocumentRenderer();
    const { shell, root } = await make(render);
    await shell.start();
    await settle();

    expect(shell.cards2).toHaveLength(1);
    expect(shell.cards2[0]?.spec.language).toBe("d2");
    expect(shell.cards2[0]?.spec.meta).toBe("app=isometric");
    expect(shell.cards2[0]?.spec.source).toContain("A -> B");
  });

  it("follows a link the milkdown renderer marked", async () => {
    const render = await createDocumentRenderer();
    const { shell, root } = await make(render);
    await shell.start();
    await settle();

    const anchor = root.querySelector<HTMLElement>('a[data-link="notes/one.md"]');
    expect(anchor).not.toBeNull();
    anchor!.click();
    await settle();
    expect(shell.currentDocument).toBe("notes/one.md");
  });

  it("follows a link after the document has been drawn again", async () => {
    // Wiring each anchor when the document is drawn leaves the next drawing's anchors dead,
    // and a click that does nothing reads as a broken link. The delegate has to survive it.
    const render = await createDocumentRenderer();
    const { shell, root } = await make(render);
    await shell.start();
    await settle();
    shell.setMode("edit");
    await settle();
    shell.setMode("view");
    await settle();

    const anchor = root.querySelector<HTMLElement>('a[data-link="notes/one.md"]');
    expect(anchor).not.toBeNull();
    anchor!.click();
    await settle();
    expect(shell.currentDocument).toBe("notes/one.md");
  });

  it("renders the front matter as fields rather than as two rules", async () => {
    const render = await createDocumentRenderer();
    const { shell, root } = await make(render);
    await shell.start();
    await settle();

    const fields = root.querySelectorAll("dl dt");
    expect(Array.from(fields).map((f) => f.textContent)).toContain("title");
    expect(root.querySelector("dl")?.textContent).toContain("A note");
  });

  it("gives the table of contents a heading to point at", async () => {
    const render = await createDocumentRenderer();
    const { shell, root } = await make(render);
    await shell.start();
    await settle();

    const heading = root.querySelector("h1");
    expect(heading?.id).toBe("h-0");
    expect(heading?.textContent).toBe("A note");
  });
});
