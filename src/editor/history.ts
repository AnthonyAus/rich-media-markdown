/**
 * Undo, and the key it is asked for.
 *
 * Milkdown ships no history of its own — there is no plugin for it among its packages — so the
 * document's memory is ProseMirror's, which is what milkdown's own plugins are written against
 * anyway.
 *
 * The key is Option-Z on a Mac and Control-Z on Windows, which is not the key milkdown's `Mod-z`
 * means: `Mod` is Command on a Mac, and Command-Z is the host's business, not this document's. Both
 * are answered here, because a person who reaches for the wrong one deserves the undo either way.
 */
import { history, redo, undo } from "prosemirror-history";
import { Plugin, PluginKey } from "@milkdown/prose/state";
import { $prose } from "@milkdown/utils";

export const HISTORY_KEY = "rich-media-history";

/** Whether a key event is the undo this editor answers to. */
export function isUndo(event: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): boolean {
  if (event.key.toLowerCase() !== "z") return false;
  // Option on a Mac, Control on Windows: either is an undo, and Shift turns it into a redo.
  const held = event.altKey || event.ctrlKey;
  return held && !event.metaKey;
}

export const historyPlugin = $prose(() => history());

/** The key, answered on the view's own handler rather than through a shortcut: the event is the
 * thing being asked about, and its modifiers are not something to parse a string for. */
export const undoKeysPlugin = $prose(() => {
  const key = new PluginKey(HISTORY_KEY);
  return new Plugin({
    key,
    props: {
      handleKeyDown(view, event) {
        if (!isUndo(event)) return false;
        const run = event.shiftKey ? redo : undo;
        return run(view.state, view.dispatch);
      },
    },
  });
});
