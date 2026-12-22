/**
 * What the keys do inside a table.
 *
 * milkdown's table binds plain Enter to *leave the table*, and leaving inserts an empty paragraph
 * after the table to land the caret in — so pressing Enter to write a second line in a cell put a
 * blank line under the table instead. That is a fair gesture for a table you are done with and a
 * bad one for a cell you are writing in, and the two want different keys.
 *
 * - **Mod-Enter** adds the row below, which is what growing a table downward means.
 * - **Mod-Shift-Enter** is the old Enter: leave the table. Deliberate now, and so its blank
 *   paragraph is something asked for rather than something stumbled into.
 *
 * **Enter is still the preset's, and this is a gap worth naming rather than papering over.** A
 * second line in a cell needs a node that is drawn as a break and written as `<br>`: a markdown
 * break comes back out of a cell as a space, and the schema's own `html` node is drawn as escaped
 * text, so pressing Enter there would put `<br>` on the page as words. Building that node is the
 * fix; putting a wrong one in is worse than leaving the key alone.
 *
 * Outside a table none of these claim the key, so Enter still splits a paragraph as it always did.
 */

import { commandsCtx } from "@milkdown/core";
import { addRowAfterCommand, exitTable } from "@milkdown/preset-gfm";
import { $shortcut } from "@milkdown/utils";
import type { Ctx } from "@milkdown/ctx";
import type { EditorState, Transaction } from "@milkdown/prose/state";

/** A ProseMirror command, which is what a keymap hands back. */
type PmCommand = (state: EditorState, dispatch?: (tr: Transaction) => void) => boolean;

const TABLE = "table";

/** Whether the caret is anywhere inside a table, which is the question all three ask. */
function inTable(state: EditorState): boolean {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === TABLE) return true;
  }
  return false;
}

export const tableKeys = $shortcut(() => {
  return {
    RowBelow: {
      key: "Mod-Enter",
      // Above the preset's own bindings, which are registered with the table and would otherwise
      // take the key first. A keymap that loses is a keymap that does nothing.
      priority: 100,
      onRun: (ctx) => onlyInside(ctx, addRowAfterCommand),
    },
    LeaveTable: {
      key: "Mod-Shift-Enter",
      priority: 100,
      onRun: (ctx) => onlyInside(ctx, exitTable),
    },
  };
});

/**
 * Run one of the preset's own commands, and only where the caret is inside a table. The preset's
 * commands do not ask where they are being run from; that question is ours.
 */
function onlyInside(ctx: Ctx, command: { key: unknown }): PmCommand {
  // milkdown runs a command through its own context and dispatches it there, so this hands back
  // whether the key was taken and lets the command do the writing.
  return (state) =>
    inTable(state) ? Boolean(ctx.get(commandsCtx).call(command.key as never)) : false;
}
