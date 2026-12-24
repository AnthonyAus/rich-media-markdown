/**
 * Documents written on Windows, which keep a `\r` at the end of every line.
 *
 * Found while building the editing surfaces, where three requirements promised a CRLF document
 * survives a crossing and a save. It did not: it never got that far. `.` in a regular expression
 * never matches a carriage return, so `# Heading\r` matched neither the heading pattern nor the
 * blank-line test, and the paragraph branch pushed an empty paragraph without moving past the line
 * — a loop that filled the heap and took the process with it. The same reason made a Windows
 * file's front matter unreadable: its closing fence was `---\r`, which is not `---`.
 *
 * Both are answered here, because a promise about preserving bytes is worthless when opening the
 * file to preserve them takes the application down.
 */

import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Shell } from "../src/shell/shell.js";
import type { ShellDeps } from "../src/shell/shell.js";
import { createDocumentRenderer, simpleRenderer } from "../src/shell/renderer.js";

const WINDOWS = "# Root\r\n\r\nSome text.\r\n\r\n- one\r\n- two\r\n\r\n```d2 app=isometric\r\nA -> B\r\n```\r\nTail";

describe("a document written with Windows endings", () => {
  it("renders as headings, lists and blocks rather than hanging", () => {
    const rendered = simpleRenderer(WINDOWS);
    expect(rendered.html).toContain("<h1");
    expect(rendered.html).toContain("<li>one</li>");
    expect(rendered.codeBlocks[0]?.language).toBe("d2");
    expect(rendered.codeBlocks[0]?.meta).toBe("app=isometric");
    // No stray carriage return reaches the page: it is matched away, never shown.
    expect(rendered.html).not.toContain("\r");
  }, 20_000);

  it("never spins on a line no branch claims", () => {
    // A line whose trim is not empty but which no pattern claims is still a line the loop has to
    // walk past. Before the guard, this is the shape that hung forever.
    const rendered = simpleRenderer("# Heading\r\nSecond\r\n");
    expect(rendered.headings[0]?.text).toBe("Heading");
    expect(rendered.html).toContain("Second");
  }, 20_000);

  it("is read and edited through without losing its endings", async () => {
    const dom = new JSDOM(`<!doctype html><body><div id="app"></div></body>`, { url: "https://h.test/" });
    (globalThis as never as { window: unknown }).window = dom.window;
    (globalThis as never as { document: unknown }).document = dom.window.document;
    for (const n of ["Event","CustomEvent","KeyboardEvent","MouseEvent","InputEvent","FocusEvent","DragEvent","ClipboardEvent","Range","Node","HTMLElement","MutationObserver","getComputedStyle","Selection"] as const) {
      const v = (dom.window as unknown as Record<string, unknown>)[n];
      if (v !== undefined) (globalThis as Record<string, unknown>)[n] = v;
    }
    const render = await createDocumentRenderer();
    let saved: string | undefined;
    const root = dom.window.document.getElementById("app")!;
    const shell = new Shell({
      root,
      list: async () => [{ name: "win.md", relativePath: "win.md", isDirectory: false, isDocument: true }],
      read: async () => WINDOWS,
      render,
      configuration: () => ({ servers: {}, mappings: {} }),
      faultsFor: async () => [],
      hasUnsavedEdits: () => false,
      setUnsavedEdits: () => {},
      versionOf: () => ({ size: WINDOWS.length, mtimeMs: 1 }),
      save: async (_path, text) => {
        saved = text;
        return { written: true };
      },
    } satisfies ShellDeps);

    await shell.start();
    for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    expect(root.querySelector(".document-view")?.innerHTML).not.toBe("");

    shell.setMode("edit");
    for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    shell.setSurface("verbatim");
    for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0));

    // The field itself holds the document under the platform's own folding of `\r\n` into `\n` —
    // that is what an editable area does to what it is given, and fighting it would be fighting the
    // browser. What matters is what leaves: the endings are put back on the way out.
    const field = root.querySelector<HTMLTextAreaElement>("textarea.text-surface")!;
    expect(field.value).not.toContain("\r");

    root.querySelector<HTMLElement>('.command-bar button[data-role="save"]')!.click();
    for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saved).toBe(WINDOWS);
  }, 30_000);
});
