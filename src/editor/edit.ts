/**
 * Editing a document, in milkdown.
 *
 * The editor is a real editor: a ProseMirror view over milkdown's schema, so a document is
 * edited as the thing it is and not as a string. What it is *not* is the thing that writes
 * the file. A rich editor holds its own model, and a serialiser writes what its model says —
 * which re-flows a document nobody asked to be re-flowed.
 *
 * So saving goes through `spliceSave`, which is handed the layout of where each block came
 * from and writes back the file's own bytes for every block the edit did not touch.
 */

import { Editor, editorViewCtx, markdownSourceKey, preserveSourceCtx, rootCtx, schemaCtx, serializerCtx } from "@milkdown/core";
import type { Node } from "@milkdown/prose/model";
import { setMarkdown } from "@milkdown/utils";

import { applyFormat, formatState, type FormatKind, type FormatState } from "./format.js";
import { applyTable, tablePlace, type TableKind, type TablePlace } from "./table-edit.js";
import { commonmarkWithOurCodeBlock } from "./preset.js";
import { spliceSave, type BlockLayout, type SerialiseBlock } from "./save-path.js";

export interface MilkdownEditor {
  /** Run one formatting control over the selection, and say whether it took. */
  format(kind: FormatKind): boolean;
  /** What is applied where the caret is, so a palette can say so. */
  formatState(): FormatState;
  /** Run one table control, and say whether it took. */
  table(kind: TableKind): boolean;
  /** Where the caret is in a table, so the palette knows when to offer them. */
  tableAt(): TablePlace;
  /** Put the caret in the document, which is the only way a caret is drawn at all. */
  focus(): void;
  /** Watch the caret. Returns the way to stop watching. */
  onSelectionChange(handler: () => void): () => void;
  /** Show a document, and remember where its blocks came from in it. */
  load(markdown: string): void;
  /** What a save would write: the file's bytes, with only the edit in them. */
  save(): string;
  /** Take the editor down. The host is the shell's, and it gets it back clean. */
  destroy(): void;
}

export async function createMilkdownEditor(host: HTMLElement): Promise<MilkdownEditor> {
  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, host);
      // The document keeps the markdown it was read as, so a block nobody touched can be
      // written back as the bytes it came from.
      ctx.set(preserveSourceCtx, true);
    })
    .use(commonmarkWithOurCodeBlock())
    .create();

  let layout: BlockLayout | undefined;

  const view = () => editor.action((ctx) => ctx.get(editorViewCtx));

  const serialise: SerialiseBlock = (node: Node) =>
    editor.action((ctx) => {
      const schema = ctx.get(schemaCtx);
      const alone = schema.topNodeType.create(null, [node]);
      return ctx.get(serializerCtx)(alone!);
    });

  return {
    format: (kind) => editor.action((ctx) => applyFormat(ctx, kind)),
    formatState: () => editor.action((ctx) => formatState(ctx)),
    table: (kind) => editor.action((ctx) => applyTable(ctx, kind)),
    tableAt: () => editor.action((ctx) => tablePlace(ctx)),
    focus: () => {
      // A contenteditable with no focus draws no caret: the blinking line a person expects is the
      // browser's own, and it is only there once something has the keyboard.
      const view = editor.action((ctx) => ctx.get(editorViewCtx) as unknown as { focus: () => void });
      view.focus();
    },
    onSelectionChange: (handler) => {
      // Milkdown has no event for the caret moving, so the view's own DOM is watched: a palette
      // that only answers when a button is pressed would never say what typing had just applied.
      const dom = editor.action((ctx) => (ctx.get(editorViewCtx) as unknown as { dom: HTMLElement }).dom);
      const events = ["keyup", "mouseup", "focus", "selectstart"] as const;
      for (const event of events) dom.addEventListener(event, handler);
      return () => {
        for (const event of events) dom.removeEventListener(event, handler);
      };
    },
    load(markdown: string) {
      editor.action((ctx) => setMarkdown(markdown)(ctx));
      const current = markdownSourceKey.getState(view().state)?.current;
      if (!current) {
        throw new Error("milkdown kept no source layout, so a save could not preserve the file");
      }
      layout = { source: current.source, blocks: current.blocks, doc: current.doc };
    },
    save(): string {
      if (!layout) throw new Error("nothing was loaded, so there is nothing to save");
      return spliceSave(layout, view().state.doc, serialise);
    },
    destroy() {
      layout = undefined;
      void editor.destroy();
    },
  };
}

