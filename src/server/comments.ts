/**
 * The board comments travel on: questions asked from highlighted words, and the harness's answers.
 *
 * An offer is a thing that waits to become work. A comment ask is a thing that waits for an
 * answer: the card cannot receive a push from anywhere, so what leaves the frame is a record here,
 * and what comes back is read by the card asking for its own ids. Both live beside the documents
 * in the Space's machine state, never among them, and a thread closed — or a card gone — takes
 * its records with it through `_drop_comment`, so nothing outlives its question by design.
 */

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { accepts } from "./arguments.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { uiMeta } from "./tools.js";

export interface CommentAsk {
  readonly id: string;
  readonly createdAt: string;
  /** The document the words were highlighted in, relative to the Space. */
  readonly document: string;
  /** The words themselves. */
  readonly anchor: string;
  /** What the person wrote, if anything beyond the anchor. */
  readonly body: string;
}

export interface CommentReply {
  readonly id: string;
  readonly commentId: string;
  readonly at: string;
  readonly text: string;
}

type Row =
  | ({ readonly kind: "ask" } & CommentAsk)
  | ({ readonly kind: "reply" } & CommentReply);

/** Where a Space keeps its comment traffic. */
export function commentsPath(spaceRoot: string): string {
  return join(spaceRoot, ".markdown-mcp", "comments.jsonl");
}

/** What the board tells someone the moment a question lands — the dispatcher's door, nothing more. */
export interface CommentBoardOptions {
  readonly onAsked?: ((ask: CommentAsk) => void) | undefined;
}

export class CommentBoard {
  constructor(readonly file: string, private readonly options: CommentBoardOptions = {}) {}

  static at(spaceRoot: string, options?: CommentBoardOptions): CommentBoard {
    return new CommentBoard(commentsPath(spaceRoot), options ?? {});
  }

  // One change at a time, the same discipline the queue keeps: two writers rewriting one file
  // would lose whichever landed last.
  private chain: Promise<unknown> = Promise.resolve();

  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async readAll(): Promise<Row[]> {
    let text: string;
    try {
      text = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const rows: Row[] = [];
    text.split("\n").forEach((line, index) => {
      if (line.trim().length === 0) return;
      try {
        rows.push(JSON.parse(line) as Row);
      } catch {
        throw new Error(
          `The comment board at ${this.file} holds a line that is not JSON (line ${index + 1}). It was not overwritten; deleting the file loses threads and nothing else.`,
        );
      }
    });
    return rows;
  }

  private async writeAll(rows: readonly Row[]): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length > 0 ? "\n" : ""), "utf8");
    await rename(tmp, this.file);
  }

  /** Ask a question from highlighted words. It waits for an answer, and tells the board's listener when it lands. */
  async ask(asked: Pick<CommentAsk, "document" | "anchor" | "body">): Promise<CommentAsk> {
    return this.exclusive(async () => {
      const row: Row = {
        kind: "ask",
        ...asked,
        id: randomUUID(),
        createdAt: new Date().toISOString(),
      };
      const all = await this.readAll();
      all.push(row);
      await this.writeAll(all);
      const { kind: _kind, ...record } = row;
      void _kind;
      // Told once the record is truly on the board — deferred so no answer ever waits on the
      // listener, and wrapped because a dispatcher that throws must never alter _send_comment.
      if (this.options.onAsked !== undefined) {
        const tell = this.options.onAsked;
        setImmediate(() => {
          try {
            tell(record);
          } catch {
            /* The answer stands regardless of what the listener makes of it. */
          }
        });
      }
      return record;
    });
  }

  /** The asks waiting for a first answer, oldest first. */
  async pending(document?: string): Promise<CommentAsk[]> {
    const rows = await this.readAll();
    const answered = new Set(rows.filter((row) => row.kind === "reply").map((row) => row.commentId));
    return rows
      .filter((row): row is Row & { kind: "ask" } => row.kind === "ask")
      .filter((ask) => !answered.has(ask.id))
      .filter((ask) => document === undefined || ask.document === document)
      // Ordered by the moment they were made, and left alone when those moments are equal: rows sit
      // in this file in the order they arrived, and a stable sort keeps that. Breaking the tie on an
      // identifier instead decided it by whichever half of a random pair sorted lower, so two answers
      // made in the same millisecond could read back upside down.
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(({ kind: _kind, ...rest }) => { void _kind; return rest; });
  }

  /** Answer an ask. An answer to nothing names the absence rather than landing unheard. */
  async reply(commentId: string, text: string): Promise<CommentReply> {
    return this.exclusive(async () => {
      const rows = await this.readAll();
      const asked = rows.some((row) => row.kind === "ask" && row.id === commentId);
      if (!asked) {
        throw new Error(`No comment ask with id "${commentId}" is on the board — it may have been dropped or already taken down.`);
      }
      const reply: Row = { kind: "reply", commentId, id: randomUUID(), at: new Date().toISOString(), text };
      rows.push(reply);
      await this.writeAll(rows);
      const { kind: _kind, ...record } = reply;
      void _kind;
      return record;
    });
  }

  /** Everything said under the named asks — or, when none are named, every reply on the board. */
  async repliesFor(ids?: readonly string[]): Promise<CommentReply[]> {
    const rows = await this.readAll();
    const wanted = ids !== undefined && ids.length > 0 ? new Set(ids) : undefined;
    return rows
      .filter((row): row is Row & { kind: "reply" } => row.kind === "reply")
      .filter((row) => wanted === undefined || wanted.has(row.commentId))
      // The same rule as pending asks: time first, arrival second, never the identifier.
      .sort((a, b) => a.at.localeCompare(b.at))
      .map(({ kind: _kind, ...rest }) => { void _kind; return rest; });
  }

  /** Take a thread off the board entirely — question and every answer with it. */
  async drop(commentId: string): Promise<{ removed: number }> {
    return this.exclusive(async () => {
      const rows = await this.readAll();
      const kept = rows.filter((row) => row.id !== commentId && !("commentId" in row && row.commentId === commentId));
      await this.writeAll(kept);
      return { removed: rows.length - kept.length };
    });
  }
}

export function registerComments(server: McpServer, board: CommentBoard): void {
  server.registerTool(
    "_send_comment",
    {
      title: "Send a comment",
      description:
        "Put a question asked from highlighted words on this Space's comment board, waiting for " +
        "an answer. The card that asked reads its answers back by id.",
      inputSchema: accepts(
        "_send_comment",
        {
          document: z.string().describe("The document the words were highlighted in, relative to the Space"),
          anchor: z.string().describe("The words that were highlighted"),
          body: z.string().optional().default("").describe("What the person wrote, if anything"),
        },
      ),
    },
    async ({ document, anchor, body }) => {
      const ask = await board.ask({ document, anchor, body: body ?? "" });
      return {
        content: [{ type: "text", text: `Comment ${ask.id} is waiting for an answer.` }],
        structuredContent: { ask },
      };
    },
  );

  server.registerTool(
    "pending_comments",
    {
      title: "List pending comments",
      description: "The questions waiting for a first answer on the comment board, oldest first.",
      inputSchema: accepts(
        "pending_comments",
        {
          document: z.string().optional().describe("Only asks from this document, relative to the Space"),
        },
      ),
    },
    async ({ document }) => {
      const asks = await board.pending(document);
      const lines = asks.map((ask) => `${ask.id}  from ${ask.document}: "${ask.anchor}"${ask.body ? ` — ${ask.body}` : ""}`);
      return {
        content: [{ type: "text", text: lines.join("\n") || "(none waiting)" }],
        structuredContent: { asks },
      };
    },
  );

  server.registerTool(
    "reply_comment",
    {
      title: "Reply to a comment",
      description:
        "Answer a question on the comment board. The card that asked reads answers back by id; " +
        "answering an id that is not on the board says so rather than landing unheard.",
      inputSchema: accepts(
        "reply_comment",
        {
          id: z.string().describe("The comment ask being answered"),
          text: z.string().describe("The answer"),
        },
      ),
    },
    async ({ id, text }) => {
      const reply = await board.reply(id, text);
      return {
        content: [{ type: "text", text: `Answer ${reply.id} placed under comment ${reply.commentId}.` }],
        structuredContent: { reply },
      };
    },
  );

  server.registerTool(
    "_comment_replies",
    {
      title: "Comment replies",
      description: "Everything said under the named comment asks, oldest first. Pollable; changes nothing.",
      inputSchema: accepts(
        "_comment_replies",
        {
          ids: z.array(z.string()).optional().describe("The comment ask ids; omitted returns every reply"),
        },
      ),
    },
    async ({ ids }) => {
      const replies = await board.repliesFor(ids);
      const lines = replies.map((reply) => `${reply.commentId}: ${reply.text}`);
      return {
        content: [{ type: "text", text: lines.join("\n") || "(no answers yet)" }],
        structuredContent: { replies },
      };
    },
  );

  server.registerTool(
    "_drop_comment",
    {
      title: "Drop a comment thread",
      description:
        "Remove a thread from the board — the question and every answer under it. A card closing " +
        "its thread drops it, so nothing outlives its question by design.",
      inputSchema: accepts(
        "_drop_comment",
        {
          id: z.string().describe("The comment ask whose thread is closed"),
        },
      ),
    },
    async ({ id }) => {
      const dropped = await board.drop(id);
      return {
        content: [{ type: "text", text: `${dropped.removed} record(s) taken off the board.` }],
        structuredContent: dropped,
      };
    },
  );
}
