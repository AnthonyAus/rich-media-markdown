/**
 * The formatting palette.
 *
 * The valuable half of this is at the editor: a control is only a control if pressing it writes the
 * markdown a person would have typed. The shell half is that the palette exists in edit mode and is
 * not offered over a document being read.
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import * as core from "@milkdown/core";
import * as utils from "@milkdown/utils";
import { applyFormat, type FormatKind } from "../src/editor/format.js";
import { commonmarkWithOurCodeBlock } from "../src/editor/preset.js";
import { Shell } from "../src/shell/shell.js";
import { createDocumentRenderer } from "../src/shell/renderer.js";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/" });
for (const key of ["Event","CustomEvent","KeyboardEvent","MouseEvent","InputEvent","FocusEvent","DragEvent","ClipboardEvent","Selection","DOMParser","Range","Node","HTMLElement","Element","Text","MutationObserver","getComputedStyle"] as const) {
  (globalThis as unknown as Record<string, unknown>)[key] = (dom.window as unknown as Record<string, unknown>)[key];
}
(globalThis as unknown as Record<string, unknown>)["document"] = dom.window.document;
(globalThis as unknown as Record<string, unknown>)["window"] = dom.window;



async function editorOver(source: string) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const editor = await core.Editor.make()
    .config((ctx) => { ctx.set(core.rootCtx, root); ctx.set(core.preserveSourceCtx, true); })
    .use(commonmarkWithOurCodeBlock())
    .create();
  editor.action(utils.setMarkdown(source));
  /** Select the words of the paragraph, then press one of the controls. */
  const press = (kind: FormatKind): boolean =>
    editor.action((ctx) => {
      const view = ctx.get(core.editorViewCtx) as unknown as {
        state: {
          doc: unknown;
          tr: { setSelection: (s: unknown) => unknown };
          selection: { constructor: unknown };
        };
        dispatch: (tr: unknown) => void;
      };
      const state = view.state;
      let from = -1;
      let to = -1;
      // A block, not the first words in the document: a heading control is pressed over words that
      // are not yet a heading, and once one has been pressed the block is no longer a paragraph.
      const doc = state.doc as {
        descendants: (f: (node: { type: { name: string }; isText?: boolean; text?: string; nodeSize: number }, pos: number) => void) => void;
      };
      let block = -1;
      let blockEnd = -1;
      doc.descendants((node, pos) => {
        if (block < 0 && node.type.name === "paragraph") {
          block = pos + 1;
          blockEnd = pos + node.nodeSize - 1;
        }
      });
      if (block >= 0) {
        from = block;
        to = blockEnd;
      } else {
        doc.descendants((node, pos) => {
          if (from < 0 && node.isText) {
            from = pos;
            to = pos + (node.text?.length ?? 0);
          }
        });
      }
      const selection = state.selection.constructor as unknown as {
        create: (doc: unknown, from: number, to: number) => unknown;
      };
      view.dispatch(state.tr.setSelection(selection.create(state.doc, from, to)));
      return applyFormat(ctx, kind);
    });
  const written = (): string =>
    editor.action((ctx) => {
      const view = ctx.get(core.editorViewCtx) as unknown as { state: { doc: unknown } };
      return ctx.get(core.serializerCtx)(view.state.doc as never) as string;
    });
  return { editor, press, written };
}

describe("a control that writes the markdown a person would have typed", () => {
  it.each([
    ["bold", "**word**"],
    ["italic", "*word*"],
    ["strike", "~~word~~"],
    ["code", "`word`"],
  ] as const)("%s wraps the selection", async (kind, expected) => {
    const { press, written } = await editorOver("# T\n\nword\n");
    expect(press(kind)).toBe(true);
    expect(written()).toContain(expected);
  });

  it.each([
    ["bullet-list", "* word"],
    ["ordered-list", "1. word"],
    ["quote", "> word"],
  ] as const)("%s turns the paragraph into that block", async (kind, expected) => {
    const { press, written } = await editorOver("# T\n\nword\n");
    expect(press(kind)).toBe(true);
    expect(written()).toContain(expected);
  });

  it("makes a heading of the level asked for, and a paragraph again at level 0", async () => {
    const { press, written } = await editorOver("word\n");
    expect(press({ heading: 3 })).toBe(true);
    expect(written()).toBe("### word\n");
    expect(press({ heading: 0 })).toBe(true);
    // Level 0 is milkdown's way of saying "not a heading", and it is the paragraph a person gets
    // back — which is the only way a picker can undo itself.
    expect(written()).toBe("word\n");
  });

  it("puts a rule in the document", async () => {
    const { press, written } = await editorOver("# T\n\nword\n");
    expect(press("rule")).toBe(true);
    expect(written()).toContain("***");
  });

  it("wraps a selection in a link, which still needs its address", async () => {
    const { press, written } = await editorOver("# T\n\nword\n");
    expect(press("link")).toBe(true);
    expect(written()).toContain("[word]()");
  });
});

describe("the palette itself", () => {

  it("is there in edit mode and not over a document being read", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const shell = new Shell({
      root: host,
      list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
      read: async () => "# T\n\nword\n",
      render: await createDocumentRenderer(),
      configuration: () => ({ servers: {}, mappings: {} }),
      faultsFor: async () => [],
      hasUnsavedEdits: () => false,
      setUnsavedEdits: () => {},
      resolveLink: async (target: string) => target,
      onOpen: () => {},
    });
    await shell.start();
    expect((host.querySelector(".format-bar") as HTMLElement).hidden).toBe(true);
    expect(host.querySelectorAll(".format-button").length).toBe(9);
    expect(host.querySelector(".format-heading")).not.toBeNull();
    expect(host.querySelectorAll(".format-heading option").length).toBe(7);

    (host.querySelector('.command-bar button[data-role="mode"]') as HTMLElement).click();
    await Promise.resolve();
    expect((host.querySelector(".format-bar") as HTMLElement).hidden).toBe(false);
  });
});
