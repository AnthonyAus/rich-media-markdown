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
import {
  blockSpans, flatDocumentText, flatOffsetOf, locateFlat, vimApplyBlockEdits, vimBlockAt,
  vimGotoHit, vimHeadingStep, vimHighlight, vimMove, vimSearch, vimSelectedRange,
  type BlockGroup, type VimMotion, type VimSearchResult,
} from "./vim-edit.js";
import type { Compiled, Hit } from "../shell/vim/search.js";
import { alignPlainToSource } from "../shell/vim/align.js";
import { wordAt } from "../shell/vim/words.js";
import { applyTable, tablePlace, type TableKind, type TablePlace } from "./table-edit.js";
import { commonmarkWithOurCodeBlock } from "./preset.js";
import { spliceSave, type BlockLayout, type SerialiseBlock } from "./save-path.js";

/** Vim's operations over the live model; see `./vim-edit.ts` for what each owes. */
export interface VimOps {
  /** The document as one flat text: what search reads and substitution edits. */
  text(): string;
  /** Search it, matches mapped back into positions. */
  search(compiled: Compiled): VimSearchResult;
  /** Show matches as marks, one of them the current. */
  highlight(hits: Hit[], active: number): void;
  /** Put the caret on a hit and bring it into sight. */
  gotoHit(hit: Hit): void;
  /** A motion with its count. Viewport motions are the pane's business and land nowhere here. */
  move(motion: VimMotion, count: number): void;
  /** Step to the next or previous heading; false at the wall. */
  headingStep(dir: 1 | -1): boolean;
  /** What a mouse selection covers, in flat coordinates, or null when collapsed. */
  selectedRange(): { from: number; to: number } | null;
  /** Where the caret stands, in flat coordinates. */
  caretFlat(): number;
  /** The block a flat offset falls inside, with its text — edits replace whole blocks. */
  blockAt(offset: number): { index: number; start: number; text: string } | null;
  /**
   * What a surround would act upon, read against the block's own markdown: which block it is,
   * where it starts in the flat text, the markdown itself, and the span the target names. Null
   * when the target reaches across blocks, which surrounds never do.
   */
  surroundContext(target: "iw" | "iW" | "line" | "selection"): {
    index: number; start: number; markdown: string; from: number; to: number;
  } | null;
  /** Replace whole blocks with parsed markdown, as one undoable step. A hint names where the
   * caret should stand afterwards, in the new document's own coordinates. */
  applyBlockEdits(groups: BlockGroup[], caretFlatBefore: number, caretHintFlat?: number): { caret: number } | { error: string };
}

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
  /** The document as it stands, for readers that only need the tree. */
  docNode(): Node;
  /** Take the editor down. The host is the shell's, and it gets it back clean. */
  destroy(): void;
  /** Vim's hands on the model, built once per editor and gone with it. */
  vim(): VimOps;
}

export async function createMilkdownEditor(host: HTMLElement, root = true): Promise<MilkdownEditor> {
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

  // The scratch parser: a second editor of the same parts on a host that appears nowhere, asked
  // one snippet at a time for the nodes an edited block should become. Woken beside the real
  // editor and ready long before any keystroke could ask; a snippet parsed before it wakes is
  // refused plainly rather than guessed at. Only the root editor wakes one.
  let scratch: MilkdownEditor | undefined;
  if (root) {
    void (async () => {
      const hostless = globalThis.document.createElement("div");
      try {
        scratch = await createMilkdownEditor(hostless, false);
      } catch {
        scratch = undefined;
      }
    })();
  }
  const parseSnippet = (markdown: string): Node[] => {
    if (scratch === undefined) throw new Error("the parser is still waking");
    scratch.load(markdown);
    return scratchTopLevel(scratch);
  };

  const serialise: SerialiseBlock = (node: Node) =>
    editor.action((ctx) => {
      const schema = ctx.get(schemaCtx);
      const alone = schema.topNodeType.create(null, [node]);
      return ctx.get(serializerCtx)(alone!);
    });

  const vim: VimOps = {
    text: () => editor.action((ctx) => flatDocumentText(docOf(ctx))),
    search: (compiled) => editor.action((ctx) => vimSearch(ctx, compiled)),
    highlight: (hits, active) => editor.action((ctx) => vimHighlight(ctx, hits, active)),
    gotoHit: (hit) => editor.action((ctx) => vimGotoHit(ctx, hit)),
    move: (motion, count) => editor.action((ctx) => vimMove(ctx, motion, count)),
    headingStep: (dir) => editor.action((ctx) => vimHeadingStep(ctx, dir)),
    selectedRange: () => editor.action((ctx) => vimSelectedRange(ctx)),
    caretFlat: () =>
      editor.action((ctx) => {
        const doc = docOf(ctx);
        return flatOffsetOf(doc, blockSpans(doc), view().state.selection.from);
      }),
    blockAt: (offset) => editor.action((ctx) => vimBlockAt(ctx, offset)),
    surroundContext: (target) => editor.action((ctx) => {
      const doc = docOf(ctx);
      const spans = blockSpans(doc);
      if (spans.length === 0) return null;
      const sel = view().state.selection;
      const anchors = target === "selection" && !sel.empty
        ? [flatOffsetOf(doc, spans, sel.from), flatOffsetOf(doc, spans, Math.max(sel.from, sel.to - 1))]
        : [(() => { const f = flatOffsetOf(doc, spans, sel.from); return f; })()];
      const homes = anchors.map((offset) => locateFlat(spans, offset));
      if (homes[0]!.index !== homes[homes.length - 1]!.index) return null;
      const index = homes[0]!.index;
      const markdown = serialise(doc.child(index)) as unknown as string;
      const plain = spans[index]!.text;
      const map = alignPlainToSource(plain, markdown);
      let from: number;
      let to: number;
      if (target === "line") {
        from = 0;
        to = markdown.length;
      } else if (target === "selection") {
        const a = homes[0]!.local;
        const b = homes[homes.length - 1]!.local;
        from = map[Math.min(a, b)] ?? 0;
        to = (map[Math.max(a, b) + 1] ?? map[map.length - 1] ?? markdown.length);
        // A selection landing wholly on inserted markup would name nothing; hold the wider edge.
        if (to <= from) { from = map[a] ?? 0; to = Math.max(from + 1, map[a + 1] ?? markdown.length); }
      } else {
        const caret = map[homes[0]!.local] ?? 0;
        const found = wordAt(markdown, caret, target === "iW");
        if (found === null) return null;
        from = found.from;
        to = found.to;
      }
      return { index, start: spans[index]!.flatStart, markdown, from, to };
    }),
    applyBlockEdits: (groups, caretFlatBefore, caretHintFlat) =>
      editor.action((ctx) => {
        try {
          return vimApplyBlockEdits(ctx, parseSnippet, groups, caretFlatBefore, caretHintFlat);
        } catch (fault) {
          return { error: String(fault instanceof Error ? fault.message : fault) };
        }
      }),
  };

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
    docNode: () => editor.action((ctx) => docOf(ctx)),
    destroy() {
      layout = undefined;
      if (scratch !== undefined) {
        const gone = scratch;
        scratch = undefined;
        void gone.destroy();
      }
      void editor.destroy();
    },
    vim: () => vim,
  };
}

/** The document a context holds, for the readers above that only need the tree itself. */
function docOf(ctx: unknown): Node {
  const view = (ctx as { get: (key: unknown) => unknown }).get(editorViewCtx) as { state: { doc: Node } };
  return view.state.doc;
}

/** The top-level blocks a parsed snippet became, in order. */
function scratchTopLevel(parsed: MilkdownEditor): Node[] {
  const doc = parsed.docNode();
  const out: Node[] = [];
  for (let i = 0; i < doc.childCount; i += 1) out.push(doc.child(i));
  return out;
}

