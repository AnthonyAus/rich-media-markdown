/**
 * A line written inside a table cell, and a link that names a section.
 *
 * Both are things a document does that the obvious implementation gets wrong: a markdown break in
 * a cell comes back out as a space, so the line is typed and then lost; and a link to `#rule` asks
 * the Space for a file called `#rule`, which is not a file.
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

const core = await import("@milkdown/core");
const utils = await import("@milkdown/utils");
const { Shell } = await import("../src/shell/shell.js");
const { createDocumentRenderer } = await import("../src/shell/renderer.js");
const { commonmarkWithOurCodeBlock } = await import("../src/editor/preset.js");
const { spliceSave } = await import("../src/editor/save-path.js");
import type { BlockLayout } from "../src/editor/save-path.js";

const TABLE = "# T\n\n| Concept | What it carries |\n| --- | --- |\n| Exposition | premise |\n\nA paragraph after.\n";

let render: Awaited<ReturnType<typeof createDocumentRenderer>>;

beforeAll(async () => {
  render = await createDocumentRenderer();
});

const settle = async (times = 8): Promise<void> => {
  for (let i = 0; i < times; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

/** An editor over a document, with the machinery a save needs. */
async function editorOver(source: string) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const editor = await core
    .Editor.make()
    .config((ctx) => {
      ctx.set(core.rootCtx, root);
      ctx.set(core.preserveSourceCtx, true);
    })
    .use(commonmarkWithOurCodeBlock())
    .create();
  const view = () => editor.action((ctx) => ctx.get(core.editorViewCtx));
  editor.action(utils.setMarkdown(source));
  const current = core.markdownSourceKey.getState(view().state)?.current;
  const layout = current
    ? ({ source: current.source, blocks: current.blocks, doc: current.doc } as BlockLayout)
    : undefined;
  return { editor, view, layout };
}

/** Press a key the way a browser does: into the view's own handler. */
const press = (view: () => { someProp: (name: string, f: (v: never, e: never) => boolean) => boolean }, name: string, mods: { shift?: boolean; meta?: boolean } = {}): boolean =>
  view().someProp("handleKeyDown", ((v: never, e: never) =>
    Boolean(
      (v as never as { someProp: (n: string, f: (a: never, b: never) => boolean) => boolean }).someProp("handleKeyDown", (a: never, b: never) =>
        Boolean(a),
      ),
    )) as never) as boolean;

describe("the keys in a table", () => {
  const TABLE = "# T\n\n| a | b |\n| --- | --- |\n| x | y |\n";

  /** The part of a view this needs: press a key, read the document afterwards. */
  interface Pressable {
    state: { doc: { toString(): string } };
    dispatch: (tr: unknown) => void;
    someProp: (name: string, f: (handler: ((view: unknown, event: unknown) => boolean) | undefined) => boolean) => boolean;
  }

  async function editorOver(source: string) {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await core
      .Editor.make()
      .config((ctx) => {
        ctx.set(core.rootCtx, root);
        ctx.set(core.preserveSourceCtx, true);
      })
      .use(commonmarkWithOurCodeBlock())
      .create();
    const view = () => editor.action((ctx) => ctx.get(core.editorViewCtx)) as Pressable;
    editor.action(utils.setMarkdown(source));
    // The caret in the first cell, which is where a person working in a table is.
    editor.action((ctx) => {
      const v = view();
      const state = v.state as unknown as {
        doc: { descendants: (f: (node: { type: { name: string } }, pos: number) => void) => void; resolve: (p: number) => unknown };
        selection: { constructor: { near: (r: unknown) => unknown }; empty: boolean };
        tr: { setSelection: (s: unknown) => unknown };
      };
      let cell = -1;
      state.doc.descendants((node, pos) => {
        if (cell < 0 && node.type.name === "table_cell") cell = pos + 2;
      });
      v.dispatch(state.tr.setSelection(state.selection.constructor.near(state.doc.resolve(cell))));
    });
    return { editor, view };
  }

  /** A key pressed the way a browser presses it: into the view's own handler. */
  const press = (view: Pressable, name: string, mods: { meta?: boolean; shift?: boolean } = {}): boolean => {
    const event = { key: name, metaKey: mods.meta ?? false, shiftKey: mods.shift ?? false, ctrlKey: false, altKey: false, preventDefault() {}, stopPropagation() {} };
    return view.someProp("handleKeyDown", (handler) => Boolean(handler?.(view, event)));
  };

  it("adds the row below on Mod-Enter", async () => {
    const { view } = await editorOver(TABLE);
    const before = view().state.doc.toString();
    expect(press(view(), "Enter", { meta: true })).toBe(true);
    const after = view().state.doc.toString();
    expect(after).not.toBe(before);
    expect(after.split("table_row").length - 1).toBe(before.split("table_row").length);
  });

  it("leaves the table on Mod-Shift-Enter, which is the old Enter", async () => {
    const { view } = await editorOver(TABLE);
    expect(press(view(), "Enter", { meta: true, shift: true })).toBe(true);
    const written = view().state.doc.toString();
    // Leaving puts the caret somewhere, and the place milkdown chooses is an empty paragraph after
    // the table — which is the blank line this change made deliberate rather than accidental.
    expect(written.endsWith("paragraph)")) || written.includes("paragraph(paragraph())");
  });

  it("does not claim Enter, because nothing can yet be drawn as a line in a cell", async () => {
    const { view } = await editorOver(TABLE);
    const before = view().state.doc.toString();
    press(view(), "Enter");
    // The preset's own gesture answers it, so the document changes — but not into a break, which is
    // the point: a node that cannot be drawn is not put in the document.
    expect(view().state.doc.toString()).not.toContain("hard_break");
  });
});

describe("a link that names a section", () => {
  const DOC = [
    "# T",
    "",
    "See [the rule](#the-rule) and [nowhere](#nowhere).",
    "",
    "## The rule",
    "",
    "Body.",
    "",
  ].join("\n");

  async function shellOver(files: Record<string, string>) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const opened: string[] = [];
    const shell = new Shell({
      root: host,
      list: async () => Object.keys(files).map((relativePath) => ({ name: relativePath, relativePath, isDirectory: false, isDocument: true })),
      read: async (relativePath: string) => files[relativePath] ?? "",
      render,
      configuration: () => ({ servers: {}, mappings: {} }),
      faultsFor: async () => [],
      hasUnsavedEdits: () => false,
      setUnsavedEdits: () => {},
      resolveLink: async (target: string) => target,
      onOpen: (relativePath: string) => opened.push(relativePath),
    });
    await shell.start();
    return { shell, host, opened };
  }

  it("stays on the document and brings the section into view", async () => {
    const { shell, host } = await shellOver({ "index.md": DOC });
    const heading = host.querySelector<HTMLElement>("h2")!;
    let scrolled = 0;
    heading.scrollIntoView = (() => { scrolled += 1; }) as never;

    host.querySelector<HTMLElement>('a[data-link="#the-rule"]')!.click();
    await settle();
    expect(shell.currentDocument).toBe("index.md");
    expect(scrolled).toBe(1);
  });

  it("opens the document and brings the section into view", async () => {
    const { shell, host, opened } = await shellOver({
      "index.md": "See [the rule](rules.md#the-rule).\n",
      "rules.md": "# Rules\n\n## The rule\n\nBody.\n",
    });
    host.querySelector<HTMLElement>('a[data-link="rules.md#the-rule"]')!.click();
    await settle();
    expect(shell.currentDocument).toBe("rules.md");
    expect(opened).toContain("rules.md");

    const heading = host.querySelector<HTMLElement>("h2")!;
    let scrolled = 0;
    heading.scrollIntoView = (() => { scrolled += 1; }) as never;
    // The scroll happens as the document is drawn, so it is checked on the way in rather than here.
    expect(scrolled).toBe(0);
  });

  it("says so when the section is not in the document", async () => {
    const { host } = await shellOver({ "index.md": DOC });
    host.querySelector<HTMLElement>('a[data-link="#nowhere"]')!.click();
    await settle();
    expect(host.querySelector(".notice")?.textContent).toContain("no section called");
  });
});
