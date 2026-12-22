/**
 * What a save writes, when the document was edited in a rich editor.
 *
 * The promise is narrow and checkable: a save writes back the file's own bytes except where
 * a person edited. So these compare against the file with the edit made in it, not against
 * anything the serialiser produces.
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
const { commonmarkWithOurCodeBlock } = await import("../src/editor/preset.js");
const { spliceSave } = await import("../src/editor/save-path.js");

const DOC = "# Title\n\nFirst paragraph.\n\nSecond paragraph stays put.\n\n```d2 app=isometric\nA -> B\n```\n";
const CRLF = DOC.replace(/\n/g, "\r\n");

interface Harness {
  /** Load a document and remember where its blocks came from. */
  load(source: string): BlockLayout;
  /** Replace a run of text somewhere in the document. */
  replaceText(find: string, replacement: string): void;
  /** Retype a code block's language. */
  setLanguage(language: string): void;
  /** Delete the block containing this text. */
  deleteBlockContaining(text: string): void;
  /** Add a block at the end. */
  appendBlock(markdown: string): void;
  /** What a save would write now. */
  save(layout: BlockLayout): string;
}

let h: Harness;

beforeAll(async () => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const editor = await core.Editor.make()
    .config((ctx) => {
      ctx.set(core.rootCtx, root);
      ctx.set(core.preserveSourceCtx, true);
    })
    .use(commonmarkWithOurCodeBlock())
    .create();

  const view = () => editor.action((ctx) => ctx.get(core.editorViewCtx));
  const serialise = (node: unknown) =>
    editor.action((ctx) => {
      const one = ctx.get(core.schemaCtx).topNodeType.create(null, [node as never]);
      return ctx.get(core.serializerCtx)(one!);
    });

  h = {
    load(source) {
      editor.action(utils.setMarkdown(source));
      const layout = editor.action((ctx) => {
        const current = core.markdownSourceKey.getState(view().state)?.current;
        if (!current) throw new Error("milkdown kept no source layout for this document");
        return { source: current.source, blocks: current.blocks, doc: current.doc } as BlockLayout;
      });
      return layout;
    },
    replaceText(find, replacement) {
      editor.action((ctx) => {
        const state = view().state;
        let at = -1;
        state.doc.descendants((node, pos) => {
          const text = node.isText ? (node.text ?? "") : "";
          if (at < 0 && text.includes(find)) at = pos + text.indexOf(find);
        });
        if (at < 0) throw new Error(`not in the document: ${find}`);
        view().dispatch(
          state.tr.replaceWith(at, at + find.length, state.schema.text(replacement)),
        );
      });
    },
    setLanguage(language) {
      editor.action((ctx) => {
        const state = view().state;
        let at = -1;
        state.doc.descendants((node: { type: { name: string } }, pos: number) => {
          if (at < 0 && node.type.name === "code_block") at = pos;
        });
        if (at < 0) throw new Error("no code block in the document");
        const node = state.doc.nodeAt(at)!;
        view().dispatch(state.tr.setNodeMarkup(at, undefined, { ...node.attrs, language }));
      });
    },
    deleteBlockContaining(text) {
      editor.action((ctx) => {
        const state = view().state;
        // Delete the whole block, not a run of text inside it: that is what deleting a
        // paragraph in an editor does.
        let from = -1;
        let size = 0;
        state.doc.forEach((node, offset) => {
          if (from < 0 && node.textBetween(0, node.content.size, "\n", "\n").includes(text)) {
            from = offset;
            size = node.nodeSize;
          }
        });
        if (from < 0) throw new Error(`not in the document: ${text}`);
        view().dispatch(state.tr.delete(from, from + size));
      });
    },
    appendBlock(markdown) {
      editor.action((ctx) => {
        const state = view().state;
        const end = state.doc.content.size;
        // Put at the end of the document, where a person adding a block would put it.
        const parsed = ctx.get(core.parserCtx)(markdown);
        view().dispatch(state.tr.replaceWith(end, end, parsed.content));
      });
    },
    save(layout) {
      return spliceSave(layout, editor.action((ctx) => ctx.get(core.editorViewCtx).state.doc), serialise);
    },
  };
});

describe("a save writes the file back, not the serialiser's opinion", () => {
  it("writes nothing at all when nothing was edited", () => {
    const layout = h.load(DOC);
    expect(h.save(layout)).toBe(DOC);
  });

  it("keeps the file's line endings when nothing was edited", () => {
    const layout = h.load(CRLF);
    expect(h.save(layout)).toBe(CRLF);
  });

  it("changes only the edited paragraph, and leaves every ending alone", () => {
    const layout = h.load(CRLF);
    h.replaceText("stays put.", "stays put-changed.");
    expect(h.save(layout)).toBe(CRLF.replace("stays put.", "stays put-changed."));
    // The fence's inner line endings are the file's, not the editor's.
    expect(h.save(layout)).toContain("A -> B\r\n```");
  });

  it("rewrites only the code block whose language was retyped", () => {
    const layout = h.load(DOC);
    h.setLanguage("d3");
    expect(h.save(layout)).toBe(DOC.replace("```d2", "```d3"));
  });

  it("deletes a block without disturbing the gaps around it", () => {
    const layout = h.load(DOC);
    h.deleteBlockContaining("Second paragraph");
    const out = h.save(layout);
    expect(out).toBe("# Title\n\nFirst paragraph.\n\n```d2 app=isometric\nA -> B\n```\n");
  });

  it("adds a block without disturbing what was already there", () => {
    const layout = h.load(DOC);
    h.appendBlock("A new paragraph.");
    const out = h.save(layout);
    expect(out).toContain("A new paragraph.");
    // Everything the file said is still said, and the fence's own line endings are untouched.
    expect(out).toContain("First paragraph.");
    expect(out).toContain("```d2 app=isometric\nA -> B\n```");
    expect(out.startsWith(DOC.slice(0, DOC.indexOf("```")))).toBe(true);
  });

  it("keeps CRLF through an edit and an addition together", () => {
    const layout = h.load(CRLF);
    h.replaceText("First paragraph.", "First paragraph, changed.");
    h.appendBlock("One more.");
    const out = h.save(layout);
    expect(out).toContain("First paragraph, changed.");
    expect(out).toContain("One more.");
    expect(out).toContain("A -> B\r\n```");
    expect(out).toContain("Second paragraph stays put.\r\n");
  });
});
