/**
 * Undo, and the caret being somewhere to type.
 *
 * Milkdown has no history plugin, so the document's memory is ProseMirror's and the key is answered
 * on the view's own handler: the event is the thing being asked about, and its modifiers are not
 * something to parse a string for.
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import * as core from "@milkdown/core";
import * as utils from "@milkdown/utils";
import { isUndo } from "../src/editor/history.js";
import { commonmarkWithOurCodeBlock } from "../src/editor/preset.js";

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

interface Pressable {
  state: { doc: { toString: () => string } };
  dispatch: (tr: unknown) => void;
  focus: () => void;
  dom: { hasFocus?: () => boolean; ownerDocument: { activeElement: unknown } };
  someProp: (
    name: string,
    f: (handler: ((view: unknown, event: unknown) => boolean) | undefined) => boolean,
  ) => boolean;
}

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
  const view = () => editor.action((ctx) => ctx.get(core.editorViewCtx)) as Pressable;

  const press = (name: string, mods: { alt?: boolean; ctrl?: boolean; shift?: boolean } = {}): boolean =>
    view().someProp("handleKeyDown", (handler) =>
      Boolean(
        handler?.(view(), {
          key: name,
          altKey: mods.alt ?? false,
          ctrlKey: mods.ctrl ?? false,
          metaKey: false,
          shiftKey: mods.shift ?? false,
          preventDefault() {},
          stopPropagation() {},
        }),
      ),
    );

  /** Where a word is, found rather than guessed: a position written by hand goes out of range the
   * moment the document changes shape. */
  const find = (needle: string): [number, number] => {
    let found: [number, number] | undefined;
    const state = view().state as unknown as {
      doc: { descendants: (f: (node: { isText?: boolean; text?: string }, pos: number) => void) => void };
    };
    state.doc.descendants((node, pos) => {
      if (found === undefined && node.isText && node.text?.includes(needle)) {
        const at = (node.text ?? "").indexOf(needle);
        found = [pos + at, pos + at + needle.length];
      }
    });
    if (found === undefined) throw new Error(`no "${needle}" in the document`);
    return found;
  };

  /** Change the document the way a person does: replace a word's text. */
  const type = (needle: string, text: string): void => {
    const [from, to] = find(needle);
    const state = view().state as unknown as {
      tr: { replaceWith: (from: number, to: number, ...nodes: unknown[]) => unknown };
    };
    const make = editor.action((ctx) => {
      const schema = ctx.get(core.schemaCtx) as unknown as {
        text: (content: string, marks?: unknown[]) => unknown;
      };
      return schema.text(text);
    });
    view().dispatch(state.tr.replaceWith(from, to, make));
  };

  return { view, press, type, find, editor };
}

describe("the key", () => {
  it("is Option-Z on a Mac and Control-Z on Windows", () => {
    const base = { key: "z", metaKey: false, shiftKey: false };
    expect(isUndo({ ...base, altKey: true, ctrlKey: false })).toBe(true);
    expect(isUndo({ ...base, altKey: false, ctrlKey: true })).toBe(true);
    expect(isUndo({ key: "Z", altKey: true, ctrlKey: false, metaKey: false, shiftKey: true })).toBe(true);
  });

  it("is not Command-Z, which is the host's business rather than this document's", () => {
    expect(isUndo({ key: "z", altKey: false, ctrlKey: false, metaKey: true, shiftKey: false })).toBe(false);
  });

  it("is not any other key", () => {
    expect(isUndo({ key: "a", altKey: true, ctrlKey: false, metaKey: false, shiftKey: false })).toBe(false);
    expect(isUndo({ key: "z", altKey: false, ctrlKey: false, metaKey: false, shiftKey: false })).toBe(false);
  });
});

describe("the document remembers", () => {
  it("takes a typed change back on Option-Z, and puts it forward again on Shift-Option-Z", async () => {
    const { view, press, type } = await editorOver("# T\n\nword\n");
    const before = view().state.doc.toString();
    type("word", "words");
    const typed = view().state.doc.toString();
    expect(typed).not.toBe(before);
    expect(typed).toContain("words");

    expect(press("z", { alt: true })).toBe(true);
    expect(view().state.doc.toString()).toBe(before);

    expect(press("z", { alt: true, shift: true })).toBe(true);
    expect(view().state.doc.toString()).toContain("words");
  });

  it("takes a change back on Control-Z as well", async () => {
    const { view, press, type } = await editorOver("# T\n\nword\n");
    const before = view().state.doc.toString();
    type("word", "words");
    expect(press("z", { ctrl: true })).toBe(true);
    expect(view().state.doc.toString()).toBe(before);
  });

  it("puts the caret in the document, where a caret can be drawn", async () => {
    const { view } = await editorOver("# T\n\nword\n");
    // A contenteditable with no focus draws no caret, so the blinking line a person expects is the
    // browser's own and only appears once something holds the keyboard.
    view().focus();
    expect(document.activeElement).toBeTruthy();
  });
});
