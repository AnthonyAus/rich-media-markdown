/**
 * Saving a document from a View.
 *
 * The write path already exists and is tested — `EditableDocument` refuses a save when the file
 * has moved, and offers a whole-file choice of the two versions rather than writing over
 * something. What was missing was a way for a View to reach it: the bridge carries tool calls and
 * nothing else, so editing needs a tool.
 *
 * **This is a write tool, and that is a change of kind.** Everything else this server exposes
 * reads. The decision that a chat host does not write into a Space is amended here: the interface
 * writes, through the same checked path a person's own editor would take. A model calling this
 * tool is calling it as the person's session does, and the staleness check is what keeps that
 * honest — a document that moved underneath is not overwritten.
 */

import { z } from "zod";
import { accepts } from "./arguments.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ChoiceRequired, EditableDocument, NotEditable, SaveRefused } from "../edit/document.js";
import type { Storage } from "../storage/storage.js";
import type { Space } from "../space/space.js";
import { uiMeta } from "./tools.js";

export interface SavingDeps {
  readonly space: Space;
  readonly storage: Storage;
}

export function registerSaving(server: McpServer, deps: SavingDeps): void {
  server.registerTool(
    "_save_document",
    {
      title: "Save a document",
      description:
        "Write a document the person has edited. Refuses when the file has changed since it was " +
        "read, and says so rather than overwriting it.",
      inputSchema: accepts(
        "_save_document",
        {
          path: z.string().describe("Path relative to the Space root"),
          text: z.string().describe("The document as it should be written"),
          // What the editor saw. Without it the staleness check has nothing to compare against and
          // would only ever agree with itself.
          size: z.number().int().describe("Byte size of the version being edited"),
          mtimeMs: z.number().describe("Modification time of the version being edited"),
        },
      ),
      _meta: uiMeta(),
    },
    async ({ path, text, size, mtimeMs }) => {
      try {
        const document = await EditableDocument.open(deps.storage, deps.space, {
          relativePath: path,
          expected: { size, mtimeMs },
        });
        document.setMode("edit");
        document.replace(0, document.text.length, text);
        document.save();
        return { content: [{ type: "text" as const, text: `Saved ${path}.` }] };
      } catch (error) {
        if (error instanceof ChoiceRequired) {
          // Both versions, because the choice is the person's and it is whole-file: nothing is
          // written until they say which.
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text:
                  `Refused: ${error.reason}. Nothing was written. The document has changed since ` +
                  `it was read; choose yours or the file's.`,
              },
              {
                type: "text" as const,
                text: JSON.stringify({
                  refused: true,
                  reason: error.reason,
                  mine: error.mine,
                  theirs: error.theirs,
                }),
              },
            ],
          };
        }
        if (error instanceof SaveRefused || error instanceof NotEditable) {
          return { isError: true, content: [{ type: "text" as const, text: error.message }] };
        }
        throw error;
      }
    },
  );
}
