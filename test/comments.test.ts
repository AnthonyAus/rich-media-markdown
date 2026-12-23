/**
 * The comment board: questions asked from words, answers read back by id, threads taken down whole.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CommentBoard, commentsPath } from "../src/server/comments.js";

let dir: string | undefined;

afterEach(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

async function fresh(): Promise<CommentBoard> {
  dir = await mkdtemp(path.join(tmpdir(), "comments-"));
  return CommentBoard.at(dir);
}

describe("the board", () => {
  it("keeps its traffic beside the documents, never among them", () => {
    expect(commentsPath("/space")).toBe(path.join("/space", ".markdown-mcp", "comments.jsonl"));
  });

  it("puts an ask on and reads it back with a mark of when", async () => {
    const board = await fresh();
    const ask = await board.ask({ document: "index.md", anchor: "the city", body: "what year?" });
    expect(ask.id.length).toBeGreaterThan(0);
    expect(new Date(ask.createdAt).toString()).not.toBe("Invalid Date");
    const waiting = await board.pending();
    expect(waiting).toHaveLength(1);
    expect(waiting[0]?.anchor).toBe("the city");
  });

  it("answers an ask, and the answer stops it waiting", async () => {
    const board = await fresh();
    const ask = await board.ask({ document: "index.md", anchor: "w", body: "" });
    const reply = await board.reply(ask.id, "the second year of the century");
    expect(reply.commentId).toBe(ask.id);
    expect(await board.pending()).toHaveLength(0);
    // And further answers under the same thread are still heard — a thread is a thread.
    await board.reply(ask.id, "and again");
    const said = await board.repliesFor([ask.id]);
    expect(said).toHaveLength(2);
    expect(said[1]?.text).toBe("and again");
  });

  it("names the absence when answering an id that was never on the board", async () => {
    const board = await fresh();
    await expect(board.reply("nope", "hello?")).rejects.toThrow(/No comment ask/);
  });

  it("takes a thread off whole: question and every answer with it", async () => {
    const board = await fresh();
    const first = await board.ask({ document: "a.md", anchor: "one", body: "" });
    const second = await board.ask({ document: "a.md", anchor: "two", body: "" });
    await board.reply(first.id, "answered");
    await board.reply(second.id, "also answered");
    const dropped = await board.drop(first.id);
    expect(dropped.removed).toBe(2);
    const left = await board.repliesFor();
    expect(left.map((reply) => reply.commentId)).toEqual([second.id]);
    const raw = (await readFile(board.file, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as { kind: string });
    // The surviving thread is whole on the board: its question and its answer, and nothing of the dropped one.
    expect(raw.map((row) => row.kind)).toEqual(["ask", "reply"]);
  });

  it("calls out damage rather than forgetting a line quietly", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "comments-"));
    const board = CommentBoard.at(dir);
    await mkdir(path.dirname(board.file), { recursive: true });
    await writeFile(board.file, "not json\n", "utf8");
    await expect(board.pending()).rejects.toThrow(/not JSON/);
  });
});
