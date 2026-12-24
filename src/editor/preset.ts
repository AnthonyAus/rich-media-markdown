/**
 * The editor's parts, assembled from the preset's own plugins with our code block in
 * place of the preset's.
 *
 * The preset's `commonmark` is a flat array of plugins, and every plugin of one node
 * carries that node's group in its `meta`: for the code block, the schema, the attribute,
 * the input rule, the command and the keymap, seven of them. `withoutGroups` takes the
 * group out in one step and throws if the group is not there, so a renamed group does not
 * pass unnoticed as a document that quietly lost its code blocks.
 *
 * All seven go, not just the pair that defines the node. The rest are the preset's
 * editing furniture for a code block it is no longer defining — an input rule and a
 * language command that would reach for a schema nothing registered — and this app edits
 * through a textarea, so nothing would call them.
 */

import { commonmark } from "@milkdown/preset-commonmark";
import { gfm } from "@milkdown/preset-gfm";
import { withoutGroups } from "@milkdown/utils";

import { ourCodeBlockSchema } from "./code-block.js";
import { historyPlugin, undoKeysPlugin } from "./history.js";
import { tableKeys } from "./table-keys.js";
import { vimMatchPlugin } from "./vim-edit.js";

/**
 * What the editor is made of: commonmark with our code block in the preset's place, and
 * the GitHub-flavoured additions beside it.
 *
 * The additions are a separate array rather than part of `commonmark`, and `gfm` does not
 * carry commonmark with it — it borrows two schemas from it and adds the table, the task
 * list, strikethrough, the autolink and the footnote. A document written for GitHub has
 * tables in it, and a table shown as the pipe characters that wrote it is not the document.
 */
export function commonmarkWithOurCodeBlock() {
  // `$nodeSchema` hands back a pair, the schema and the attribute beside it, which is
  // why the preset's own code block is a pair too. Both belong in the list.
  // History before the parts that change the document, so the memory of it is the first thing
  // watching: a transaction the history never saw cannot be undone.
  return [
    ...withoutGroups(commonmark, "CodeBlock"),
    ...ourCodeBlockSchema,
    ...gfm,
    tableKeys,
    historyPlugin,
    undoKeysPlugin,
    // Vim's search marks ride with the editor everywhere it runs, including the scratch parser,
    // where they simply never light: nothing highlights a snippet nobody searched.
    vimMatchPlugin,
  ];
}
