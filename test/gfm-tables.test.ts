/**
 * Tables, which are not commonmark.
 *
 * The Technoir documents carry tables, and a table shown as the pipe characters that wrote it
 * is not that document. Two halves are checked here, and the second is the one that could go
 * wrong quietly: a table drawn is worthless if editing one rewrites the file around it.
 */

import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";
import type { BlockLayout } from "../src/editor/save-path.js";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
for (const key of [
  "window", "document", "DOMParser", "Node", "HTMLElement", "Element", "Text", "Range",
  "MutationObserver", "getComputedStyle", "Event", "CustomEvent", "KeyboardEvent",
  "MouseEvent", "InputEvent", "FocusEvent", "DragEvent", "ClipboardEvent", "Selection",
] as const) {
  const value = (dom.window as unknown as Record<string, unknown>)[key];
  if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value;
}

const core = await import("@milkdown/core");
const utils = await import("@milkdown/utils");
const { createDocumentRenderer } = await import("../src/shell/renderer.js");
const { commonmarkWithOurCodeBlock } = await import("../src/editor/preset.js");
const { spliceSave } = await import("../src/editor/save-path.js");

const TABLE = [
  "# Technoir",
  "",
  "## Domain map",
  "",
  "| Concept | What it carries |",
  "| --- | --- |",
  "| [Exposition](exposition.md) | premise |",
  "| [Contention](contention.md) | the dice engine |",
  "",
  "A paragraph after the table.",
  "",
].join("\n");

let render: Awaited<ReturnType<typeof createDocumentRenderer>>;

interface Harness {
  load(source: string): BlockLayout;
  replaceText(find: string, replacement: string): void;
  save(layout: BlockLayout): string;
}
let h: Harness;

beforeAll(async () => {
  render = await createDocumentRenderer();
  const root = document.createElement("div");
  document.body.appendChild(root);
  const made = await core
    .Editor.make()
    .config((ctx) => {
      ctx.set(core.rootCtx, root);
      ctx.set(core.preserveSourceCtx, true);
    })
    .use(commonmarkWithOurCodeBlock())
    .create();
  const view = () => made.action((ctx) => ctx.get(core.editorViewCtx));
  h = {
    load(source) {
      made.action(utils.setMarkdown(source));
      const layout = made.action((ctx) => {
        const current = core.markdownSourceKey.getState(view().state)?.current;
        if (!current) throw new Error("milkdown kept no source layout for this document");
        return { source: current.source, blocks: current.blocks, doc: current.doc } as BlockLayout;
      });
      return layout;
    },
    replaceText(find, replacement) {
      made.action((ctx) => {
        const state = view().state;
        let at = -1;
        state.doc.descendants((node, pos) => {
          const text = node.isText ? (node.text ?? "") : "";
          if (at < 0 && text.includes(find)) at = pos + text.indexOf(find);
        });
        if (at < 0) throw new Error(`not in the document: ${find}`);
        view().dispatch(state.tr.replaceWith(at, at + find.length, state.schema.text(replacement)));
      });
    },
    save(layout) {
      const doc = view().state.doc;
      return spliceSave(layout, doc as never, (node: unknown) =>
        made.action((ctx) => {
          const one = ctx.get(core.schemaCtx).topNodeType.create(null, [node as never]);
          return ctx.get(core.serializerCtx)(one!);
        }),
      );
    },
  };
});

describe("a table", () => {
  it("is drawn as a table, not as the pipes that wrote it", () => {
    const html = render(TABLE).html;
    expect(html).toContain("<table");
    expect(html).toContain("<th");
    expect(html).toContain("<td");
    expect(html, "no pipe characters are left on the page").not.toMatch(/\|\s*---/);
  });

  it("keeps a link inside a cell a link the shell can follow", () => {
    const html = render(TABLE).html;
    expect(html).toContain('href="exposition.md"');
    expect(html).toContain('data-link="exposition.md"');
  });

  it("writes back byte for byte when nobody edited it", () => {
    const crlf = TABLE.replace(/\n/g, "\r\n");
    const layout = h.load(crlf);
    expect(h.save(layout)).toBe(crlf);
  });

  it("changes the cell that was edited, and the file around it", () => {
    const crlf = TABLE.replace(/\n/g, "\r\n");
    const layout = h.load(crlf);
    h.replaceText("Contention", "Contension");
    const written = h.save(layout);

    // Everything either side of the table is the file's own bytes, CRLF and all.
    expect(written.startsWith("# Technoir\r\n\r\n## Domain map\r\n\r\n")).toBe(true);
    expect(written).toContain("A paragraph after the table.\r\n");
    // The edit landed and the old word did not.
    expect(written).toContain("Contension");
    expect(written).not.toContain("Contention");
    // The table itself comes back drawn the way the writer draws it — padded cells, its own
    // delimiter row. That is the one place a save does not keep the file's bytes, and it is worth
    // saying rather than discovering: the writer cannot reproduce the markdown it was handed.
    expect(written).toMatch(/\| Concept +\| What it carries \|/);
    expect(written.split("\n").filter((line) => line.startsWith("|"))).toHaveLength(4);
  });

  it("keeps a table's alignment when a cell in it is edited", () => {
    const source = TABLE.replace("| --- | --- |", "|:---|---:|");
    const crlf = source.replace(/\n/g, "\r\n");
    const layout = h.load(crlf);
    h.replaceText("premise", "premises");
    const written = h.save(layout);
    // Alignment is meaning, so it survives a save that redraws the table around it.
    expect(written).toContain(":---");
    expect(written).toContain("---:");
    expect(written).toContain("premises");
  });

  it("does not read an edit inside a code block as no edit at all", () => {
    // The reason a code block is left out of the loose comparison: there, spaces are the content,
    // and a comparison that ignored them would pair the block with itself and drop the edit.
    const doc = "# T\n\n```sh\n  indented\n```\n\ntail\n";
    const layout = h.load(doc);
    h.replaceText("  indented", "    indented");
    expect(h.save(layout)).toContain("    indented");
  });
});
