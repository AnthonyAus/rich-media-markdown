/**
 * Editing a document, through the shell.
 *
 * What a person cares about is that they changed one thing and one thing changed in the file.
 * That half is `test/save-path.test.ts`, which edits a real milkdown document and reads what
 * a save would write. These are the other half: that the View puts a real editor where the
 * document was, and that a save through it writes the document as it was read — line endings
 * and all — rather than what a serialiser happened to feel like.
 */

import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
for (const key of [
  "window", "document", "DOMParser", "Node", "HTMLElement", "Element", "Text", "Range",
  "MutationObserver", "getComputedStyle", "Event", "CustomEvent", "KeyboardEvent",
  "MouseEvent", "InputEvent", "FocusEvent", "DragEvent", "ClipboardEvent", "Selection",
] as const) {
  const value = (dom.window as unknown as Record<string, unknown>)[key];
  if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value;
}

const { Shell } = await import("../src/shell/shell.js");
const { createDocumentRenderer } = await import("../src/shell/renderer.js");

const CRLF_DOC =
  "# A note\r\n\r\nFirst paragraph.\r\n\r\n```d2 app=isometric\r\nA -> B\r\n```\r\n";

let render: Awaited<ReturnType<typeof createDocumentRenderer>>;

beforeAll(async () => {
  render = await createDocumentRenderer();
});

async function openInEdit(doc: string) {
  const written: string[] = [];
  const host = document.createElement("div");
  document.body.appendChild(host);
  const shell = new Shell({
    root: host,
    list: async () => [{ name: "a.md", relativePath: "a.md", isDirectory: false, isDocument: true }],
    read: async () => doc,
    render,
    configuration: () => ({ servers: {}, mappings: {} }),
    faultsFor: async () => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    versionOf: () => ({ size: doc.length, mtimeMs: 1 }),
    save: async (_path: string, text: string) => {
      written.push(text);
      return { written: true };
    },
  });
  await shell.open("a.md");
  shell.setMode("edit");
  for (let i = 0; i < 8; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  return { shell, host, written };
}

describe("the editor the View shows", () => {
  it("is a real editor, not a field of text", async () => {
    const { host } = await openInEdit(CRLF_DOC);
    expect(host.querySelector(".ProseMirror")).not.toBeNull();
    expect(host.querySelector("textarea")).toBeNull();
  });

  it("writes the document as it was read when nothing was edited", async () => {
    const { shell, written } = await openInEdit(CRLF_DOC);
    await shell.saveCurrent();
    expect(written).toEqual([CRLF_DOC]);
  });

  it("takes the editor down when the document is looked at again", async () => {
    const { shell, host } = await openInEdit(CRLF_DOC);
    expect(host.querySelector(".ProseMirror")).not.toBeNull();
    shell.setMode("view");
    expect(host.querySelector(".ProseMirror")).toBeNull();
    // The rendered document comes back, cards and all.
    expect(host.querySelector(".card")).not.toBeNull();
  });

  it("leaves a document it cannot keep the source of alone", async () => {
    // An empty file has no blocks, and a save of it is the file's own empty text.
    const { shell, written, host } = await openInEdit("");
    await shell.saveCurrent();
    expect(written).toEqual([""]);
  });
});
