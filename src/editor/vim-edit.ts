/**
 * Vim's hands on the milkdown model: movements, search highlights, and mutations that keep
 * the file's own bytes.
 *
 * Every operation here is a ProseMirror transaction like any other — which is the point: the
 * history plugin already watching the view records them, so one mutation is one undo step for
 * free. And a mutation never reloads the session: it replaces exactly the blocks it names with
 * freshly parsed nodes, so blocks nobody named never moved in the model and the splice-save
 * path keeps writing them back as their own bytes.
 *
 * The coordinate system everything shares is the document's **flat text**: each top-level
 * block contributes its characters, and a blank line stands between neighbours. Search runs
 * over that string and maps every match back to positions; mutations run over the same string
 * and replace whole blocks. One vocabulary, three surfaces.
 */

import { editorViewCtx } from "@milkdown/core";
import type { Ctx } from "@milkdown/ctx";
import type { Node } from "@milkdown/prose/model";
import { Plugin, PluginKey, TextSelection, Transaction, type Selection } from "@milkdown/prose/state";
import { Decoration, DecorationSet } from "@milkdown/prose/view";
import { $prose } from "@milkdown/utils";

import type { Compiled, Hit } from "../shell/vim/search.js";
import { findMatches } from "../shell/vim/search.js";

/** The motions this surface answers to; structurally the parser's own vocabulary. */
export type VimMotion =
  | "left" | "down" | "up" | "right"
  | "word-next" | "word-prev" | "word-end"
  | "line-start" | "line-end"
  | "top" | "end-of-document"
  | "viewport-top" | "viewport-middle" | "viewport-bottom"
  | "page-down" | "page-up" | "half-down" | "half-up";

interface EditorState {
  doc: Node;
  schema: unknown;
  selection: { from: number; to: number; empty: boolean };
}

/** Transactions are built, not fetched: the state holds no maker of its own. */
function freshTransaction(state: EditorState): Transaction {
  return new Transaction(state as unknown as ConstructorParameters<typeof Transaction>[0]);
}

interface EditorView {
  state: EditorState;
  dispatch(tr: Transaction): void;
  nodeDOM?(pos: number): HTMLElement | null;
}

function viewOf(ctx: Ctx): EditorView {
  return ctx.get(editorViewCtx) as unknown as EditorView;
}

// ---- the flat vocabulary ------------------------------------------------------------------

/** One top-level block: where it stands in the document and what it says. */
export interface BlockSpan {
  /** Position of the block's opening token. */
  readonly pmStart: number;
  /** The block's full node size, bounds included. */
  readonly nodeSize: number;
  /** The block's characters, in order. */
  readonly text: string;
  /** Where its first character sits in the flat text. */
  readonly flatStart: number;
  /** Whether the block is a heading, which is what section stepping walks. */
  readonly heading: boolean;
}

export function blockSpans(doc: Node): BlockSpan[] {
  const out: BlockSpan[] = [];
  let pmCursor = 0;
  let flatCursor = 0;
  for (let i = 0; i < doc.childCount; i += 1) {
    const child = doc.child(i);
    const text = collectText(child);
    out.push({
      pmStart: pmCursor,
      nodeSize: child.nodeSize,
      text,
      flatStart: flatCursor,
      heading: child.type.name === "heading",
    });
    pmCursor += child.nodeSize;
    flatCursor += text.length + 2; // the blank line between neighbours belongs to the gaps
  }
  return out;
}

function collectText(node: Node): string {
  if (node.isText) return node.text ?? "";
  let out = "";
  node.forEach((child) => {
    out += collectText(child);
  });
  return out;
}

/** The flat text itself: what `/` searches and `:%s` edits. */
export function flatDocumentText(doc: Node): string {
  return blockSpans(doc)
    .map((span) => span.text)
    .join("\n\n");
}

/** Which block a flat offset falls in, and the offset within it. */
export function locateFlat(spans: BlockSpan[], offset: number): { index: number; local: number } {
  if (spans.length === 0) return { index: 0, local: 0 };
  const bounded = Math.max(0, offset);
  for (let i = spans.length - 1; i >= 0; i -= 1) {
    const span = spans[i]!;
    if (bounded >= span.flatStart) {
      return { index: i, local: Math.min(bounded - span.flatStart, span.text.length) };
    }
  }
  return { index: 0, local: 0 };
}

/** The document position of a flat offset, by walking the block's own characters. */
export function positionAtFlat(doc: Node, spans: BlockSpan[], offset: number): number {
  const { index, local } = locateFlat(spans, offset);
  const span = spans[index]!;
  const block = doc.child(index);
  let remaining = local;
  let pos = span.pmStart + 1; // just inside the block's opening token
  let settled = false;
  const visit = (node: Node): void => {
    if (settled) return;
    if (node.isText) {
      const taken = node.text ?? "";
      if (remaining <= taken.length) {
        // Walk into the run to exactly where the offset stands, then stop walking.
        pos += remaining;
        settled = true;
        return;
      }
      remaining -= taken.length;
      pos += taken.length;
      return;
    }
    pos += 1; // entering the node opens a token
    node.forEach((child) => visit(child));
    pos += 1; // and closing it closes one
  };
  block.forEach((child) => visit(child));
  return Math.max(span.pmStart + 1, Math.min(pos, span.pmStart + span.nodeSize - 1));
}

/** A document position's place in the flat text — the walk above, read backwards. */
export function flatOffsetOf(doc: Node, spans: BlockSpan[], pos: number): number {
  let index = spans.length - 1;
  for (let i = 0; i < spans.length; i += 1) {
    const span = spans[i]!;
    if (pos < span.pmStart + span.nodeSize) {
      index = i;
      break;
    }
  }
  const span = spans[index]!;
  const block = doc.child(index);
  const within = Math.max(0, Math.min(pos - span.pmStart - 1, block.content.size));
  let counted = 0;
  let seen = 0;
  let settled = false;
  const visit = (node: Node): void => {
    if (settled) return;
    if (node.isText) {
      const taken = node.text ?? "";
      if (seen + taken.length >= within) {
        counted += Math.max(0, within - seen);
        settled = true;
        return;
      }
      counted += taken.length;
      seen += taken.length;
      return;
    }
    seen += 1;
    node.forEach((child) => visit(child));
    seen += 1;
  };
  block.forEach((child) => visit(child));
  return span.flatStart + Math.min(counted, span.text.length);
}

function cursorAt(doc: Node, pos: number): Selection {
  const bounded = Math.max(1, Math.min(pos, doc.content.size - 1));
  for (let probe = bounded; probe >= 1; probe -= 1) {
    const resolved = doc.resolve(probe);
    if (resolved.parentOffset >= 0 && resolved.depth > 0) {
      try {
        return TextSelection.near(resolved, 1);
      } catch {
        continue;
      }
    }
  }
  return TextSelection.near(doc.resolve(1), 1);
}

// ---- search -------------------------------------------------------------------------------

export interface VimSearchResult {
  readonly hits: Hit[];
  readonly error?: string;
}

export function vimSearch(ctx: Ctx, compiled: Compiled): VimSearchResult {
  if (compiled.error !== undefined) return { hits: [], error: compiled.error };
  const view = viewOf(ctx);
  const doc = view.state.doc;
  const spans = blockSpans(doc);
  const hits: Hit[] = [];
  for (const hit of findMatches(flatDocumentText(doc), compiled)) {
    if (hit.start === hit.end) continue;
    const from = locateFlat(spans, hit.start);
    const to = locateFlat(spans, hit.end - 1);
    if (from.index !== to.index) continue; // a match crossing blocks is declined, not split
    hits.push({
      start: positionAtFlat(doc, spans, hit.start),
      end: positionAtFlat(doc, spans, hit.end - 1) + 1,
    });
  }
  return { hits };
}

const MATCH_KEY = new PluginKey("rich-media-vim-matches");

/** The decoration plugin: matches shown as marks, the current one brighter. Pure eyes. */
export const vimMatchPlugin = $prose(() =>
  new Plugin({
    key: MATCH_KEY,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, previous: DecorationSet) {
        const meta = tr.getMeta(MATCH_KEY) as { hits: Hit[]; active: number } | undefined;
        if (meta === undefined) return previous.map(tr.mapping, tr.doc);
        const decorations: Decoration[] = [];
        meta.hits.forEach((hit, index) => {
          if (hit.end <= hit.start) return;
          decorations.push(
            Decoration.inline(hit.start, hit.end, {
              class: index === meta.active ? "vim-match vim-match-active" : "vim-match",
            }),
          );
        });
        return DecorationSet.create(tr.doc, decorations);
      },
    },
    props: {
      decorations(state) {
        return MATCH_KEY.getState(state) ?? DecorationSet.empty;
      },
    },
  }),
);

export function vimHighlight(ctx: Ctx, hits: Hit[], active: number): void {
  const view = viewOf(ctx);
  view.dispatch(freshTransaction(view.state).setMeta(MATCH_KEY, { hits, active }));
}

/** Put the caret on a hit and bring it into sight. */
export function vimGotoHit(ctx: Ctx, hit: Hit): void {
  const view = viewOf(ctx);
  view.dispatch(freshTransaction(view.state).setSelection(cursorAt(view.state.doc, hit.start)));
  view.nodeDOM?.(Math.min(hit.start, view.state.doc.content.size - 1))?.scrollIntoView?.({ block: "nearest" });
}

// ---- movement ---------------------------------------------------------------------------

export function vimMove(ctx: Ctx, motion: VimMotion, count: number): void {
  const view = viewOf(ctx);
  const doc = view.state.doc;
  const spans = blockSpans(doc);
  if (spans.length === 0) return;
  const here = locateFlat(spans, flatOffsetOf(doc, spans, view.state.selection.from));
  const at = (index: number, local: number): number => spans[index]!.flatStart + local;
  let target: number;
  switch (motion) {
    case "left": target = at(here.index, Math.max(0, here.local - count)); break;
    case "right": target = at(here.index, Math.min(here.local + count, spans[here.index]!.text.length)); break;
    case "word-next":
    case "word-prev":
    case "word-end":
      target = at(here.index, wordTarget(spans[here.index]!.text, here.local, motion, count));
      break;
    case "line-start": target = at(here.index, 0); break;
    case "line-end": target = at(here.index, spans[here.index]!.text.length); break;
    case "down":
    case "up": {
      const direction = motion === "down" ? 1 : -1;
      const next = Math.max(0, Math.min(spans.length - 1, here.index + direction * count));
      target = at(next, Math.min(here.local, spans[next]!.text.length));
      break;
    }
    case "top": target = at(0, 0); break;
    case "end-of-document": {
      const last = spans.length - 1;
      target = at(last, spans[last]!.text.length);
      break;
    }
    default:
      // Viewport motions scroll the pane; the caret follows what the scroll shows. Answered by
      // the shell over whichever surface is showing, leaving the model alone.
      return;
  }
  view.dispatch(freshTransaction(view.state).setSelection(cursorAt(doc, positionAtFlat(doc, spans, target))));
}

import { walkWord } from "../shell/vim/words.js";

function wordTarget(text: string, at: number, motion: VimMotion, count: number): number {
  if (motion !== "word-next" && motion !== "word-prev" && motion !== "word-end") return at;
  return walkWord(text, at, { motion, count });
}

/** Step to the next or previous heading; false when the wall is reached. */
export function vimHeadingStep(ctx: Ctx, dir: 1 | -1): boolean {
  const view = viewOf(ctx);
  const doc = view.state.doc;
  const spans = blockSpans(doc);
  const headings = spans.filter((span) => span.heading);
  if (headings.length === 0) return false;
  const here = locateFlat(spans, flatOffsetOf(doc, spans, view.state.selection.from));
  const currentStart = spans[here.index]!.flatStart;
  const ahead =
    dir === 1
      ? headings.find((span) => span.flatStart > currentStart)
      : [...headings].reverse().find((span) => span.flatStart < currentStart);
  if (ahead === undefined) return false;
  view.dispatch(freshTransaction(view.state).setSelection(cursorAt(doc, positionAtFlat(doc, spans, ahead.flatStart))));
  return true;
}

/** Which block a flat offset stands in, with its own text — how edits find their whole block. */
export function vimBlockAt(ctx: Ctx, offset: number): { index: number; start: number; text: string } | null {
  const doc = viewOf(ctx).state.doc;
  const spans = blockSpans(doc);
  if (spans.length === 0) return null;
  const { index } = locateFlat(spans, offset);
  const span = spans[index]!;
  return { index, start: span.flatStart, text: span.text };
}

/** What is selected, for a surround target taken from a mouse selection. Null when collapsed. */
export function vimSelectedRange(ctx: Ctx): { from: number; to: number } | null {
  const sel = viewOf(ctx).state.selection;
  if (sel.empty || sel.to <= sel.from) return null;
  return { from: sel.from, to: sel.to };
}

/**
 * Rebuild parsed nodes inside the live document's own schema.
 *
 * A snippet parsed beside the editor carries nodes of a second schema instance, and the document
 * will not hold what its own schema did not mint: every node is therefore recast here by name —
 * type, attributes, marks and all — so what replaces a block is born into the tree it joins.
 */
function rebindNode(node: Node, schema: unknown): Node {
  const s = schema as {
    text: (text: string, marks?: readonly unknown[]) => Node;
    marks: Record<string, { create(attrs?: unknown): unknown }>;
    nodes: Record<string, { create(attrs?: unknown, content?: unknown, marks?: readonly unknown[]): Node }>;
    mark?: Record<string, { create(attrs?: unknown): unknown }>;
  };
  if (node.isText) {
    const marks = (node.marks ?? []).map((mark) => {
      const maker = s.mark?.[mark.type.name] ?? s.marks[mark.type.name];
      return maker === undefined ? undefined : maker.create(mark.attrs);
    }).filter((mark) => mark !== undefined);
    return s.text(node.text ?? "", marks as never);
  }
  const maker = s.nodes[node.type.name];
  if (maker === undefined) throw new Error(`"${node.type.name}" has no place in this document`);
  const children: Node[] = [];
  node.forEach((child) => children.push(rebindNode(child, schema)));
  return maker.create(node.attrs, children as never, (node.marks ?? []).map((mark) => {
    const mk = s.mark?.[mark.type.name] ?? s.marks[mark.type.name];
    return mk === undefined ? undefined : mk.create(mark.attrs);
  }).filter((mark) => mark !== undefined) as never);
}

// ---- mutations --------------------------------------------------------------------------

/** The last mutation's stamp, so the next one is always strictly later. */
let mutationStamp = 0;

export interface BlockGroup {
  readonly blockIndex: number;
  readonly markdown: string;
}

/**
 * Replace the named blocks with freshly parsed markdown, as one transaction.
 *
 * Groups must be ordered by distinct block index; they are applied back to front so earlier
 * positions stay true while later ones stand. The caret is carried through the change by the
 * transaction's own mapping, so what comes back is where the person was, in the new text.
 */
export function vimApplyBlockEdits(
  ctx: Ctx,
  parseSnippet: (markdown: string) => Node[],
  groups: BlockGroup[],
  caretFlatBefore: number,
  caretHintFlat?: number,
): { readonly caret: number } | { readonly error: string } {
  const view = viewOf(ctx);
  const doc = view.state.doc;
  const spans = blockSpans(doc);
  if (groups.length === 0) return { error: "nothing to change" };
  for (const group of groups) {
    if (group.blockIndex < 0 || group.blockIndex >= spans.length) return { error: "a block is missing" };
  }
  const caretBefore = positionAtFlat(doc, spans, caretFlatBefore);
  let tr = freshTransaction(view.state);
  const ordered = [...groups].sort((a, b) => b.blockIndex - a.blockIndex);
  for (const group of ordered) {
    const parsed = parseSnippet(group.markdown);
    if (parsed.length === 0) return { error: `"${group.markdown.slice(0, 20)}" parses to nothing` };
    const nodes = parsed.map((node) => rebindNode(node, view.state.schema));
    const span = spans[group.blockIndex]!;
    tr = tr.replaceWith(span.pmStart, span.pmStart + span.nodeSize, nodes);
  }
  // History joins what arrives at the same instant into one act. Vim's mutations are separate
  // acts even when keys fall fast between them, so each transaction carries a stamp that never
  // repeats: one command, one undo step, whatever the clock's grain.
  mutationStamp = Math.max(Date.now(), mutationStamp + 1);
  tr.setTime(mutationStamp);
  const mapped = tr.mapping.map(caretBefore);
  view.dispatch(tr);
  // The caret is placed by a selection-only transaction: no steps, so history sees one change.
  // A caller that knows where the caret should stand afterwards says so in the new document's
  // own coordinates; without one, the person's place through the change is their caret's fate.
  const after = blockSpans(view.state.doc);
  const landing =
    caretHintFlat === undefined
      ? mapped
      : positionAtFlat(view.state.doc, after, caretHintFlat);
  view.dispatch(freshTransaction(view.state).setSelection(cursorAt(view.state.doc, landing)));
  return { caret: caretHintFlat ?? flatOffsetOf(view.state.doc, after, mapped) };
}
