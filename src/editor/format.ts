import { commandsCtx } from "@milkdown/core";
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

