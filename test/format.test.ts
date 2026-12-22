/**
 * The formatting palette.
 *
 * The valuable half of this is at the editor: a control is only a control if pressing it writes the
 * markdown a person would have typed, and only a palette that can say what is applied is worth
 * looking at. The shell half is that the strip exists in edit mode and is not offered over a
 * document being read.
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import * as core from "@milkdown/core";
import * as utils from "@milkdown/utils";
import { applyFormat, formatState, type FormatKind, type FormatState } from "../src/editor/format.js";
import { commonmarkWithOurCodeBlock } from "../src/editor/preset.js";
import { Shell } from "../src/shell/shell.js";
import { createDocumentRenderer } from "../src/shell/renderer.js";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/" });
for (const key of [
  "Event", "CustomEvent", "KeyboardEvent", "MouseEvent", "InputEvent", "FocusEvent",
  "DragEvent", "ClipboardEvent", "Selection", "DOMParser", "Range", "Node", "HTMLElement",
  "Element", "Text", "MutationObserver", "getComputedStyle",
] as const) {
  (globalThis as unknown as Record<string, unknown>)[key] = (dom.window as unknown as Record<string, unknown>)[key];
}
(globalThis as unknown as Record<string, unknown>)["document"] = dom.window.document;
(globalThis as unknown as Record<string, unknown>)["window"] = dom.window;

async function editorOver(source: string) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const editor = await core.Editor.make()
    .config((ctx) => {
      ctx.set(core.rootCtx, root);
      ctx.set(core.preserveSourceCtx, true);
    })
    .use(commonmarkWithOurCodeBlock())
    .create();
  editor.action(utils.setMarkdown(source));

  /** Select the words of a block, then press one of the controls. */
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
      const doc = state.doc as {
        descendants: (
          f: (node: { type: { name: string }; isText?: boolean; text?: string; nodeSize: number }, pos: number) => void,
        ) => void;
      };
      let from = -1;
      let to = -1;
      // A block, not the first words in the document: a heading control is pressed over words that
      // are not yet a heading, and once one has been pressed the block is no longer a paragraph.
      doc.descendants((node, pos) => {
        if (from < 0 && node.type.name === "paragraph") {
          from = pos + 1;
          to = pos + node.nodeSize - 1;
        }
      });
      if (from < 0) {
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

  const state = (): FormatState => editor.action((ctx) => formatState(ctx));

  return { editor, press, written, state };
}

async function shellOver(source: string) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const shell = new Shell({
    root: host,
    list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
    read: async () => source,
    render: await createDocumentRenderer(),
    configuration: () => ({ servers: {}, mappings: {} }),
    faultsFor: async () => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    resolveLink: async (target: string) => target,
    onOpen: () => {},
  });
  await shell.start();
  return { shell, host };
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
    // Milkdown writes a bullet as `*`, not `-`, which is the same list and not the one typed.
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
    // Level 0 is milkdown's way of saying "not a heading", and it is the only way a picker can
    // undo itself.
    expect(press({ heading: 0 })).toBe(true);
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
    // An iframe cannot ask a person for a URL, so the honest offer is the words wrapped and the
    // address left for them to type.
    expect(written()).toContain("[word]()");
  });
});

describe("what is applied where the caret is", () => {
  it("says bold once bold has been pressed, and stops saying it", async () => {
    const { press, state } = await editorOver("word\n");
    expect(state().bold).toBe(false);
    press("bold");
    expect(state().bold).toBe(true);
    press("bold");
    expect(state().bold).toBe(false);
  });

  it.each([
    ["italic", "italic"],
    ["strike", "strike"],
    ["code", "code"],
    ["link", "link"],
  ] as const)("says %s", async (kind, flag) => {
    const { press, state } = await editorOver("word\n");
    press(kind);
    expect(state()[flag]).toBe(true);
  });

  it("says which list the caret is in, and not the other one", async () => {
    const bullet = await editorOver("word\n");
    bullet.press("bullet-list");
    expect(bullet.state().bulletList).toBe(true);
    expect(bullet.state().orderedList).toBe(false);

    const ordered = await editorOver("word\n");
    ordered.press("ordered-list");
    expect(ordered.state().orderedList).toBe(true);
    expect(ordered.state().bulletList).toBe(false);
  });

  it("says which level the heading is at, and zero when it is not one", async () => {
    const { press, state } = await editorOver("word\n");
    expect(state().heading).toBe(0);
    press({ heading: 4 });
    expect(state().heading).toBe(4);
    press({ heading: 0 });
    expect(state().heading).toBe(0);
  });

  it("says a quote", async () => {
    const { press, state } = await editorOver("word\n");
    press("quote");
    expect(state().quote).toBe(true);
  });
});

describe("the palette itself", () => {
  it("is there in edit mode and not over a document being read", async () => {
    const { host, shell } = await shellOver("# T\n\nword\n");
    expect((host.querySelector(".format-bar") as HTMLElement).hidden).toBe(true);
    expect(host.querySelectorAll(".format-button").length).toBe(9);
    expect(host.querySelector(".format-heading")).not.toBeNull();
    expect(host.querySelectorAll(".format-heading option").length).toBe(7);
    // The palette is the bar's own second line rather than a second bar: one strip, pinned, with
    // the controls for writing on it. The geometry is the browser's to prove; that the palette is
    // inside the bar is this file's.
    expect(host.querySelector(".command-bar > .format-bar")).not.toBeNull();

    shell.setMode("edit");
    expect((host.querySelector(".format-bar") as HTMLElement).hidden).toBe(false);
  });

  it("leaves every control unlit until someone has applied something", async () => {
    const { host, shell } = await shellOver("# T\n\nword\n");
    // A control that claimed a state nobody had chosen would be worse than one that said nothing,
    // so the strip starts honest and is lit by what the caret is inside.
    const controls = [...host.querySelectorAll<HTMLElement>(".format-button")];
    expect(controls.length).toBe(9);
    for (const control of controls) {
      expect(control.dataset["format"]).toBeTruthy();
      expect(control.getAttribute("data-active")).toBe("false");
    }

    shell.setMode("view");
    expect((host.querySelector(".format-bar") as HTMLElement).hidden).toBe(true);
  });
});
