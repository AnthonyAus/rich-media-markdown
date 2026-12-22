import { commandsCtx, editorViewCtx } from "@milkdown/core";
import type { Ctx } from "@milkdown/ctx";
import {
  insertHrCommand,
  toggleBlockquoteCommand,
  toggleBulletListCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleOrderedListCommand,
  toggleStrongCommand,
  toggleLinkCommand,
  wrapInHeadingCommand,
} from "@milkdown/preset-commonmark";
import { toggleStrikethroughCommand } from "@milkdown/preset-gfm";

/**
 * What a formatting control asks for. A heading is not a mark but a block, and it is asked for by
 * its level, so it is the one kind that carries a number; level 0 is the paragraph, which is
 * milkdown's own way of saying "not a heading".
 */
export type FormatKind =
  | "bold"
  | "italic"
  | "strike"
  | "code"
  | "bullet-list"
  | "ordered-list"
  | "quote"
  | "rule"
  | "link"
  | { heading: number };

const COMMANDS: Record<string, { key: unknown }> = {
  bold: toggleStrongCommand,
  italic: toggleEmphasisCommand,
  strike: toggleStrikethroughCommand,
  code: toggleInlineCodeCommand,
  "bullet-list": toggleBulletListCommand,
  "ordered-list": toggleOrderedListCommand,
  quote: toggleBlockquoteCommand,
  rule: insertHrCommand,
  link: toggleLinkCommand,
};

/**
 * Run one formatting control.
 *
 * Every one of these is a markdown command milkdown already carries, which is why a palette is safe
 * here in a way that a break in a table cell was not: bold, lists, headings and rules are all
 * expressible in the file and come back out of the serialiser as the markdown a person would have
 * typed, so the save path splices the block that changed and leaves the rest of the file alone.
 *
 * Which buttons are *active* over a selection is deliberately not answered here — milkdown has no
 * helper for it, and pretending otherwise is worse than not claiming it.
 */
export function applyFormat(ctx: Ctx, kind: FormatKind): boolean {
  const commands = ctx.get(commandsCtx);
  if (typeof kind === "object") {
    return Boolean(commands.call(wrapInHeadingCommand.key, kind.heading));
  }
  const command = COMMANDS[kind];
  if (command === undefined) return false;
  // A link needs somewhere to point. An empty href is what the control can honestly offer: the
  // selection is wrapped, and the address is the thing typed next.
  return Boolean(
    kind === "link"
      ? commands.call(toggleLinkCommand.key, { href: "" })
      : commands.call(command.key as never),
  );
}


/**
 * What is applied where the caret is.
 *
 * Milkdown has no helper for this — there is no `isActive` anywhere in its packages — so it is read
 * off the document state itself: the marks at the caret, and the blocks around it. `heading` is the
 * level, and 0 means the caret is not in a heading, which is the same "not a heading" the level
 * picker uses to mean a paragraph.
 */
export interface FormatState {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  link: boolean;
  bulletList: boolean;
  orderedList: boolean;
  quote: boolean;
  heading: number;
}

interface Resolved {
  pos: number;
  marks: (includeApplicable?: boolean) => Array<{ type: { name: string } }>;
  node: (depth: number) => { type: { name: string }; attrs: Record<string, unknown> };
  depth: number;
}

export function formatState(ctx: Ctx): FormatState {
  const view = ctx.get(editorViewCtx) as unknown as {
    state: {
      storedMarks?: unknown;
      doc: { nodesBetween: (from: number, to: number, f: (node: { marks: Array<{ type: { name: string } }> }) => void) => void };
      selection: { $from: Resolved; $to: Resolved };
    };
  };
  const selection = view.state.selection;
  const names = new Set<string>();
  const from = selection.$from.pos;
  const to = selection.$to.pos;

  if (from === to) {
    // A caret, not a selection: what is applied around it, which is what a mark that is not
    // inclusive — milkdown's inline code is not — would otherwise be missed.
    for (const mark of [
      ...((view.state.storedMarks as Array<{ type: { name: string } }>) ?? []),
      ...selection.$from.marks(),
    ]) {
      names.add(mark.type.name);
    }
  } else {
    // Words, and the marks on them: a palette asked about a selection has to look at the selection.
    view.state.doc.nodesBetween(from, to, (node) => {
      for (const mark of node.marks) names.add(mark.type.name);
    });
  }

  const $from = view.state.selection.$from;
  let bulletList = false;
  let orderedList = false;
  let quote = false;
  let heading = 0;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "bullet_list") bulletList = true;
    if (node.type.name === "ordered_list") orderedList = true;
    if (node.type.name === "blockquote") quote = true;
    if (node.type.name === "heading") heading = Number(node.attrs["level"] ?? 0);
  }

  return {
    bold: names.has("strong"),
    italic: names.has("emphasis"),
    strike: names.has("strike_through"),
    code: names.has("inlineCode"),
    link: names.has("link"),
    bulletList,
    orderedList,
    quote,
    heading,
  };
}
