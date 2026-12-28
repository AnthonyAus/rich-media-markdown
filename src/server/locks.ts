/**
 * The vim-style swap files that mark a document as being edited.
 *
 * Entering Edit places `.name.md.swp` beside the document — hidden, adjacent, exactly where a
 * person who knows vim would look for it — and leaving Edit removes it. While it exists it says
 * two things: someone is writing here, and the version they started from was `size` bytes with
 * an mtime of `mtimeMs`. A second editor is refused, not queued behind: the first to arrive owns
 * the words until they leave.
 *
 * The file is also the channel back. An agent working a queued offer over a document under edit
 * does not race the editor; it adds a note with `_note_edit`, which updates the swap file, and
 * the editor — which watches nothing else about the disk — is told to offer a reload. Detection
 * belongs to the poller; this side only records.
 */

import { randomUUID } from "node:crypto";
import { link, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, join, normalize } from "node:path";
import { z } from "zod";
import { accepts } from "./arguments.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export interface LockNote {
  readonly at: string;
  readonly text: string;
}

export interface EditorLock {
  /** Who took the edit: a label chosen by the view that opened it. */
  readonly holder: string;
  readonly createdAt: string;
  /** The version the editor opened from, so a save can be checked and movement detected. */
  readonly baseSize: number;
  readonly baseMtimeMs: number;
  readonly notes: readonly LockNote[];
}

/** Where a document keeps its swap file: beside it, hidden, vim's own shape. */
/** How many times a claim may meet a file where it wants to put its temp file before giving up. */
const CLAIM_ATTEMPTS = 3;

/** A temp name no two attempts can share: who is writing, when, and a part only this writer has. */
function claimName(file: string): string {
  return `${file}.${process.pid}.${Date.now()}.${randomUUID()}.claim`;
}

export function swapFileFor(documentPath: string): string {
  const dir = dirname(documentPath);
  const base = documentPath.slice(dir.length + 1);
  return join(dir, `.${base}.swp`);
}

/** Relative to the Space, and refusing anything that tries to leave it. */
function guardRelative(relativePath: string): string {
  const clean = normalize(relativePath);
  if (clean.startsWith("..") || clean.split(/[/\\]/).includes("..")) {
    throw new Error(`"${relativePath}" is not a path inside the Space`);
  }
  return clean;
}

export type BeginResult = { readonly taken: true; readonly lock: EditorLock } | {
  readonly taken: false;
  readonly message: string;
  readonly held?: EditorLock | undefined;
};

export class LockStore {
  constructor(readonly spaceRoot: string) {}

  /** Every way in resolves the same guarded target: nothing leaves the Space, whatever asks. */
  private target(relativePath: string): string {
    return join(this.spaceRoot, guardRelative(relativePath));
  }

  private fileFor(target: string): string {
    return swapFileFor(target);
  }

  // One change at a time, the same discipline the offer queue keeps: two writers rewriting the
  // same record would lose whichever landed last.
  private chain: Promise<unknown> = Promise.resolve();

  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async read(relativePath: string): Promise<EditorLock | undefined> {
    try {
      const parsed = JSON.parse(await readFile(this.fileFor(this.target(relativePath)), "utf8")) as EditorLock;
      return parsed;
    } catch (fault) {
      const code = (fault as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return undefined;
      // A damaged swap file still marks an edit. Saying so beats pretending there is none.
      throw new Error(
        `the edit record for "${relativePath}" is damaged (${String(fault instanceof Error ? fault.message : fault)}); ` +
          `remove ${this.fileFor(this.target(relativePath))} to break it`,
      );
    }
  }

  /** Take the edit. Refused — plainly, with the holder named — when someone already holds it. */
  async begin(relativePath: string, holder: string): Promise<BeginResult> {
    return this.exclusive(async () => {
      const target = this.target(relativePath);
      let version: { size: number; mtimeMs: number };
      try {
        const s = await stat(target);
        version = { size: s.size, mtimeMs: s.mtimeMs };
      } catch {
        return { taken: false, message: `"${relativePath}" does not exist in this Space` };
      }
      const existing = await this.read(relativePath);
      if (existing !== undefined) {
        return {
          taken: false,
          held: existing,
          message:
            // The way out is said, not left to be guessed. A View that is closed — a tab shut, a
            // page reloaded, a preview process killed — cannot end the edit it was holding, and a
            // holder that is gone will never end it. Meeting this message with no exit named meant
            // pressing Edit and watching the bar flash red, over and over, with no indication that
            // anything other than bad luck was wrong.
            `"${relativePath}" is being edited by ${existing.holder} since ${existing.createdAt}. ` +
            `Their edit stands until it ends; \`_end_edit\` with \`force\` breaks a mark whose holder is gone.`,
        };
      }
      const lock: EditorLock = {
        holder,
        createdAt: new Date().toISOString(),
        baseSize: version.size,
        baseMtimeMs: version.mtimeMs,
        notes: [],
      };
      const file = this.fileFor(target);
      // Written through a temp name and renamed, so a reader never sees half a record; the temp
      // name carries the exclusivity the whole operation needs.
      //
      // Pid and millisecond are not enough to make that name unique, and it was learned the hard
      // way: two presses at Edit — one View asking while another is still in flight — landed in
      // the same millisecond, took the *same* temp name, and the loser threw EEXIST raw out of a
      // tool call. The person pressing Edit saw `EEXIST: file already exists, open …swp.95593.
      // 1798087706640.claim` where an answer about their edit belonged, could not get into edit
      // mode, and reasonably concluded the pencil was broken. A random part per attempt means no
      // two attempts can ever want the same file, and a claim still meeting one retries under a
      // fresh name rather than refusing: what it met was another attempt of its own. If the swap
      // itself turns up underneath, `link` below says so plainly and names whoever got there first.
      let claiming = claimName(file);
      for (let attempt = 1; ; attempt += 1) {
        try {
          await writeFile(claiming, `${JSON.stringify(lock, null, 2)}\n`, { flag: "wx" });
          break;
        } catch (fault) {
          if ((fault as NodeJS.ErrnoException).code !== "EEXIST" || CLAIM_ATTEMPTS <= attempt) throw fault;
          claiming = claimName(file);
        }
      }
      try {
        await link(claiming, file); // fails when the swap appeared between read and write
      } catch (fault) {
        if ((fault as NodeJS.ErrnoException).code === "EEXIST") {
          const rival = await this.read(relativePath);
          return {
            taken: false,
            held: rival,
            message: rival
              ? `"${relativePath}" was taken by ${rival.holder} while this edit was starting.`
              : `"${relativePath}" was taken while this edit was starting.`,
          };
        }
        throw fault;
      } finally {
        await unlink(claiming).catch(() => undefined);
      }
      return { taken: true, lock };
    });
  }

  /** Release the edit. Force breaks a lock left behind by an editor that never came back. */
  async end(
    relativePath: string,
    holder: string,
    force = false,
  ): Promise<{ removed: boolean; message: string }> {
    return this.exclusive(async () => {
      const file = this.fileFor(this.target(relativePath));
      let existing: EditorLock | undefined;
      try {
        existing = await this.read(relativePath);
      } catch {
        // Damaged beyond reading: removal is the only way out, and that is what force means.
        if (!force) return { removed: false, message: `The edit record for "${relativePath}" is damaged.` };
        await unlink(file).catch(() => undefined);
        return { removed: true, message: `"${relativePath}": the damaged edit record was removed.` };
      }
      if (existing === undefined) {
        return { removed: false, message: `"${relativePath}" is not being edited.` };
      }
      if (!force && existing.holder !== holder) {
        return {
          removed: false,
          message:
            `"${relativePath}" is held by ${existing.holder}, not ${holder}. ` +
            `End it with force only when the holder is gone for good.`,
        };
      }
      await unlink(file);
      return { removed: true, message: `"${relativePath}": the edit ended and its record was removed.` };
    });
  }

  /**
   * Leave word in the edit record. Without an edit in progress there is nothing to note in:
   * the change belongs in the document itself, so saying so is the honest refusal.
   */
  async note(relativePath: string, text: string): Promise<EditorLock> {
    return this.exclusive(async () => {
      const existing = await this.read(relativePath);
      if (existing === undefined) {
        throw new Error(
          `"${relativePath}" is not being edited — no record to note in. Change the document itself.`,
        );
      }
      const updated: EditorLock = {
        ...existing,
        notes: [...existing.notes, { at: new Date().toISOString(), text }],
      };
      await writeFile(this.fileFor(this.target(relativePath)), `${JSON.stringify(updated, null, 2)}\n`);
      return updated;
    });
  }

  /** What the editor asks while it types: is the record changed, did the document move? */
  async status(
    relativePath: string,
  ): Promise<{
    held: boolean;
    lock?: EditorLock | undefined;
    docMoved: boolean;
    documentExists: boolean;
    /** The document's version right now, for a poller comparing against what it last saw. */
    size?: number | undefined;
    mtimeMs?: number | undefined;
  }> {
    const lock = await this.read(relativePath);
    let documentExists = true;
    // A movement is measured against the version an editor opened from; with no edit open there
    // is no baseline, and saying "moved" would be answering a question nobody asked.
    let docMoved = false;
    let size: number | undefined;
    let mtimeMs: number | undefined;
    try {
      const s = await stat(this.target(relativePath));
      size = s.size;
      mtimeMs = s.mtimeMs;
      if (lock !== undefined) {
        docMoved = s.size !== lock.baseSize || Math.abs(s.mtimeMs - lock.baseMtimeMs) > 1;
      }
    } catch {
      documentExists = false;
      docMoved = lock !== undefined; // vanishing under an open edit is news; otherwise nothing moved
    }
    return { held: lock !== undefined, lock, docMoved, documentExists, size, mtimeMs };
  }
}

export function registerLocks(server: McpServer, locks: LockStore): void {
  server.registerTool(
    "_begin_edit",
    {
      title: "Begin an edit",
      description:
        "Mark a document as being edited by placing its vim-style swap file beside it. Refused " +
        "while another edit holds it. Leaving the edit must be answered by _end_edit.",
      inputSchema: accepts(
        "_begin_edit",
        {
          path: z.string().describe("The document to edit, relative to the Space"),
          holder: z.string().optional().default("an editor").describe("Who is editing"),
        },
      ),
    },
    async ({ path, holder }) => {
      const result = await locks.begin(path, holder ?? "an editor");
      if (!result.taken) {
        return {
          content: [{ type: "text", text: result.message }],
          isError: true,
          structuredContent: { taken: false, held: result.held },
        };
      }
      return {
        content: [
          { type: "text", text: `"${path}" is being edited by ${result.lock.holder}. End it with _end_edit.` },
        ],
        structuredContent: { taken: true, lock: result.lock },
      };
    },
  );

  server.registerTool(
    "_end_edit",
    {
      title: "End an edit",
      description:
        "Remove the swap file and release the document. Passing force breaks a record left behind " +
        "by an editor that never came back.",
      inputSchema: accepts(
        "_end_edit",
        {
          path: z.string().describe("The document being edited, relative to the Space"),
          holder: z.string().optional().default("an editor").describe("Who is ending their edit"),
          force: z.boolean().optional().default(false).describe("Break a lock held by someone else"),
        },
      ),
    },
    async ({ path, holder, force }) => {
      const result = await locks.end(path, holder ?? "an editor", force === true);
      return {
        content: [{ type: "text", text: result.message }],
        isError: !result.removed,
        structuredContent: result,
      };
    },
  );

  server.registerTool(
    "_note_edit",
    {
      title: "Note an edit",
      description:
        "Leave word in the swap file of a document under edit — how an agent tells a live editor " +
        "that work touched their document without racing them. Fails when nobody is editing, " +
        "because then the change belongs in the document itself.",
      inputSchema: accepts(
        "_note_edit",
        {
          path: z.string().describe("The document under edit, relative to the Space"),
          text: z.string().describe("What happened and what it means for the edit"),
        },
      ),
    },
    async ({ path, text }) => {
      const lock = await locks.note(path, text);
      return {
        content: [
          {
            type: "text",
            text: `Noted in the edit record for "${path}" (${lock.notes.length} note${lock.notes.length === 1 ? "" : "s"}).`,
          },
        ],
        structuredContent: { lock },
      };
    },
  );

  server.registerTool(
    "_edit_status",
    {
      title: "Edit status",
      description:
        "Whether a document is under edit, who holds it, what the record says, and whether the " +
        "document has moved underneath. Pollable; answers, never changes anything.",
      inputSchema: accepts(
        "_edit_status",
        {
          path: z.string().describe("The document to ask about, relative to the Space"),
        },
      ),
    },
    async ({ path }) => {
      const s = await locks.status(path);
      const lines = s.held
        ? [
            `held by ${s.lock?.holder} since ${s.lock?.createdAt}`,
            `${s.lock?.notes.length ?? 0} note(s) in the record`,
            `document moved: ${s.docMoved ? "yes" : "no"}`,
          ]
        : [`"${path}" is not being edited`];
      return {
        content: [{ type: "text", text: lines.join("; ") }],
        structuredContent: s,
      };
    },
  );
}
