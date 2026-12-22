import { commandsCtx, editorViewCtx } from "@milkdown/core";
import type { Ctx } from "@milkdown/ctx";
import {
  addColAfterCommand,
  addColBeforeCommand,
  addRowAfterCommand,
  addRowBeforeCommand,
  deleteSelectedCellsCommand,
  insertTableCommand,
  selectCol,
  selectRow,
} from "@milkdown/preset-gfm";
import type { Command } from "@milkdown/prose/state";

/**
 * What a table control asks for.
 *
 * Insertion carries its own size, because the picker is a drag and the drag ends on a number.
 */
export type TableKind =
  | { insert: { row: number; col: number } }
  | "row-before"
  | "row-after"
  | "row-remove"
  | "col-before"
  | "col-after"
  | "col-remove";

/**
 * Where the caret is in a table, so the palette knows whether to offer the table controls at all.
 * They are of no use over a paragraph, and a control that does nothing where it is drawn reads as
 * a broken control.
 */
export interface TablePlace {
  inTable: boolean;
  rows: number;
  columns: number;
}

/**
 * Run one table control.
 *
 * Removing a row or a column is the preset's own, and it works on a selection of cells: the row or
 * the column is selected first and then deleted, which is the same two steps a person takes.
 *
 * **Merging and splitting cells are not here, and cannot be.** A markdown table has no colspan and
 * no rowspan: there is no markdown a merged cell could be written as, so a control that merged two
 * cells would be drawing something the file cannot hold, and every save would throw it away. That
 * is a limit of the format rather than of this editor, and it is named rather than papered over.
 */
export function applyTable(ctx: Ctx, kind: TableKind): boolean {
  const commands = ctx.get(commandsCtx);
  if (typeof kind === "object") {
    return Boolean(commands.call(insertTableCommand.key, kind.insert));
  }
  switch (kind) {
    case "row-before":
      return Boolean(commands.call(addRowBeforeCommand.key));
    case "row-after":
      return Boolean(commands.call(addRowAfterCommand.key));
    case "col-before":
      return Boolean(commands.call(addColBeforeCommand.key));
    case "col-after":
      return Boolean(commands.call(addColAfterCommand.key));
    case "row-remove":
      return remove(ctx, "row");
    case "col-remove":
      return remove(ctx, "col");
  }
}

/**
 * Select a line, then delete it.
 *
 * The preset's selection is by index in the table's own map, not by "where the caret is", so the
 * index has to be worked out here: the row is the caret's row's place among the table's rows, and
 * the column its place among the row's cells. Deleting without a selection is refused, so half of
 * this would be a control that quietly does nothing.
 */
function remove(ctx: Ctx, line: "row" | "col"): boolean {
  const commands = ctx.get(commandsCtx);
  const index = lineIndex(ctx, line);
  if (index === undefined) return false;
  // The table is rebuilt without the line rather than cut: the schema will not have a row deleted
  // out from under a caret, and the two routes tried through the preset's own selection ended with
  // the cells of a row emptied rather than the row gone.
  return Boolean(commands.inline(line === "row" ? withoutRow(index) : withoutColumn(index)));
}

interface RebuiltNode {
  type: { name: string; create: (attrs: unknown, content: unknown[]) => unknown };
  attrs: unknown;
  nodeSize: number;
  childCount: number;
  child: (index: number) => CutNode;
  forEach: (f: (child: CutNode, offset: number) => void) => void;
}

interface CutNode {
  type: { name: string; create: (attrs: unknown, content: unknown[]) => unknown };
  nodeSize: number;
  childCount: number;
  child: (index: number) => CutNode;
  forEach: (f: (child: CutNode, offset: number) => void) => void;
}

/** The table above the caret, its place in the document, and how wide and tall it is. */
function tableAbove(state: LooseState): { table: RebuiltNode; start: number; row: number; column: number } | undefined {
  const caret = state.selection.from;
  let found: { table: RebuiltNode; start: number; row: number; column: number } | undefined;
  (state.doc as { descendants: (f: (node: RebuiltNode, pos: number) => void) => void }).descendants((node, pos) => {
    if (node.type.name !== "table" || pos > caret || caret > pos + node.nodeSize) return;
    let row = -1;
    let column = -1;
    let offset = 0;
    let rowIndex = 0;
    node.forEach((each, at) => {
      const rowStart = pos + 1 + at;
      // The row's place among the table's rows, not the first row that happened to match: counting
      // matches would call the second row the first and cut out the header instead.
      if (rowStart < caret && caret <= rowStart + each.nodeSize) {
        row = rowIndex;
        let inner = 0;
        let index = 0;
        each.forEach((cell: CutNode) => {
          const cellStart = rowStart + 1 + inner;
          if (cellStart < caret && caret <= cellStart + cell.nodeSize) column = index;
          index += 1;
          inner += cell.nodeSize;
        });
      }
      rowIndex += 1;
      offset += each.nodeSize;
    });
    if (row >= 0 && column >= 0) found = { table: node, start: pos, row, column };
  });
  return found;
}

/** The same table, one row shorter. */
function withoutRow(row: number): Command {
  return (state, dispatch) => {
    const found = tableAbove(state as unknown as LooseState);
    if (found === undefined) return false;
    const rows: unknown[] = [];
    for (let index = 0; index < found.table.childCount; index += 1) {
      if (index !== found.row) rows.push(found.table.child(index));
    }
    const next = found.table.type.create(found.table.attrs, rows);
    replaceTable(state as unknown as LooseState, dispatch, found, next);
    return true;
  };
}

/** The same table, one column narrower, taken out of every row. */
function withoutColumn(column: number): Command {
  return (state, dispatch) => {
    const found = tableAbove(state as unknown as LooseState);
    if (found === undefined) return false;
    const rows: unknown[] = [];
    for (let index = 0; index < found.table.childCount; index += 1) {
      const row = found.table.child(index) as CutNode & { attrs: unknown };
      // A ragged row is left as it is: the column asked for is not in it, and deleting "that
      // column" from it would be deleting something else.
      const cells: unknown[] = [];
      for (let at = 0; at < row.childCount; at += 1) {
        if (at !== column) cells.push(row.child(at));
      }
      // The row is rebuilt with the cells that are left, because a row's content is its cells and
      // nothing else can be asked of it.
      // Called on the type rather than through a captured function: a node type's `create` is not
      // one that can be lifted off and called elsewhere.
      rows.push(cells.length === row.childCount ? row : row.type.create(row.attrs, cells.filter(Boolean)));
    }
    const next = found.table.type.create(found.table.attrs, rows);
    replaceTable(state as unknown as LooseState, dispatch, found, next);
    return true;
  };
}

interface LooseState {
  doc: unknown;
  tr: unknown;
  selection: { from: number };
}

const replaceTable = (
  state: LooseState,
  dispatch: ((tr: never) => void) | undefined,
  found: { start: number; table: { nodeSize: number } },
  next: unknown,
): void => {
  const tr = state.tr as { replaceWith: (from: number, to: number, ...nodes: unknown[]) => unknown };
  dispatch?.(tr.replaceWith(found.start, found.start + found.table.nodeSize, next) as never);
};

/**
 * The caret's row or column, counted the way the preset counts them.
 *
 * `index()` rather than `before()`: the selection is asked for a place in the table's own map, and
 * `before()` would hand it a position in the document, which is a different kind of thing.
 */
function lineIndex(ctx: Ctx, line: "row" | "col"): number | undefined {
  const view = ctx.get(editorViewCtx) as unknown as {
    state: {
      selection: {
        $from: {
          depth: number;
          node: (depth: number) => { type: { name: string } };
          index: (depth: number) => number;
        };
      };
    };
  };
  const $from = view.state.selection.$from;
  let table = -1;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === "table") {
      table = depth + 1;
      break;
    }
  }
  if (table < 0) return undefined;
  return line === "row" ? $from.index(table - 1) : $from.index(table);
}

/** Where the caret is, and how big the table under it is. */
export function tablePlace(ctx: Ctx): TablePlace {
  const view = ctx.get(editorViewCtx) as unknown as {
    state: { selection: { $from: { depth: number; node: (d: number) => { type: { name: string } } } } };
  };
  const $from = view.state.selection.$from;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === "table") {
      return { inTable: true, rows: countRows(ctx), columns: countColumns(ctx) };
    }
  }
  return { inTable: false, rows: 0, columns: 0 };
}

function countRows(ctx: Ctx): number {
  // The header is its own node type, so counting only the rows would report a table with a header
  // and one line as a table with one line.
  return countOf(ctx, "table_row") + countOf(ctx, "table_header_row");
}

function countColumns(ctx: Ctx): number {
  const view = ctx.get(editorViewCtx) as unknown as {
    state: {
      doc: { descendants: (f: (node: { type: { name: string }; childCount: number }) => void) => void };
    };
  };
  // Counted off the header row, because the cells in it are `table_header` nodes and a header cell
  // holds one paragraph however wide the table is: counting those would report every table as one
  // column wide.
  let columns = 0;
  view.state.doc.descendants((node) => {
    if (columns === 0 && (node.type.name === "table_header_row" || node.type.name === "table_row")) {
      columns = node.childCount;
    }
  });
  return columns;
}

function countOf(ctx: Ctx, name: string): number {
  const view = ctx.get(editorViewCtx) as unknown as {
    state: { doc: { descendants: (f: (node: { type: { name: string } }) => void) => void } };
  };
  let rows = 0;
  view.state.doc.descendants((node) => {
    if (node.type.name === name) rows += 1;
  });
  return rows;
}
