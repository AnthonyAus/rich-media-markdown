/**
 * Dead threads fail visibly: take a thread off the board and the refusal names the absence, the
 * board keeps exactly what it kept, and the queue goes on around the corpse.
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CommentBoard, commentsPath } from "../src/server/comments.js";
import { createCommentPipeline } from "../src/server/dispatch.js";

let dir: string | undefined;
afterEach(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

describe("dead threads", () => {
  it("refuses a late answer naming the absence, adds no stray rows, and the queue continues", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dispatch-dead-"));
    const root = dir;
    const board = CommentBoard.at(root);
    const doomed = await board.ask({ document: "index.md", anchor: "doomed", body: "" });
    const survivor = await board.ask({ document: "index.md", anchor: "survivor", body: "" });
    // The card's owner takes the thread down between dispatch and answer.
    const dropped = await board.drop(doomed.id);
    expect(dropped.removed).toBe(1);
    // A reply arriving for the corpse is refused by name — the run hears why nothing landed.
    await expect(board.reply(doomed.id, "too late")).rejects.toThrow(/No comment ask/);
    // The board holds exactly the survivor's row: no stray lines were written by the refusal.
    const text = await readFile(commentsPath(root), "utf8");
    const rows = text.split("\n").filter((line) => line.length > 0).map((line) => JSON.parse(line));
    expect(rows).toHaveLength(1);
    expect((rows[0] as { id?: string }).id).toBe(survivor.id);
    // And the dispatcher goes on around it: reconcile still sends the survivor out.
    const pipeline = createCommentPipeline(root, { mode: "live", command: "true", say: () => {} }, {} as NodeJS.ProcessEnv);
    const summary = await pipeline.reconcile();
    expect(summary).toEqual({ dispatched: 1, capped: 0 });
    expect(await board.pending()).toHaveLength(1);
  });
});
