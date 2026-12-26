/**
 * Dry-run: the frame lands as a readable record beside the board, the log carries its line, and
 * whatever the command says — even a command that cannot exist — is never launched.
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createCommentPipeline, dispatchDir } from "../src/server/dispatch.js";

let dir: string | undefined;
afterEach(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

describe("dry-run", () => {
  it("leaves the readable record of the frame and never launches, whatever the command says", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dispatch-dry-"));
    const root = dir;
    const pipeline = createCommentPipeline(
      root,
      { mode: "dry-run", command: "/definitely/not/a/command {task}", say: () => {} },
      {} as NodeJS.ProcessEnv,
    );
    const seeded = await pipeline.board.ask({ document: "essay.md", anchor: "the river", body: "what year?" });
    const deadline = Date.now() + 4000;
    while (!existsSync(path.join(dispatchDir(root), `dispatch-${seeded.id}.md`))) {
      if (Date.now() > deadline) throw new Error("timed out waiting for the frame to appear");
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    const frame = await readFile(path.join(dispatchDir(root), `dispatch-${seeded.id}.md`), "utf8");
    expect(frame).toContain(`reply_comment("${seeded.id}"`);
    expect(frame).toContain("what year?");
    const log = await readFile(path.join(dispatchDir(root), "dispatch.log"), "utf8");
    const entries = log.trim().split("\n").map((line) => JSON.parse(line));
    expect(entries.map((entry) => entry.event)).toEqual(["frame"]);
  });
});
