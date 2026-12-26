/**
 * The mode knob: what MARKDOWN_MCP_AUTO_ANSWER may be, what anything else falls back to, and the
 * one line every start reports about how it resolved.
 */
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CommentBoard } from "../src/server/comments.js";
import { DEFAULT_COMMAND, createCommentPipeline, dispatchDir, parseDispatchMode } from "../src/server/dispatch.js";

let dir: string | undefined;
afterEach(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});
async function fresh(): Promise<string> {
  dir = await mkdtemp(path.join(tmpdir(), "dispatch-mode-"));
  return dir;
}
async function flush(): Promise<void> {
  await new Promise((resolve) => setImmediate(() => setImmediate(resolve)));
}

describe("the mode knob", () => {
  it("reads honestly: empty means off, anything unknown is off too", () => {
    expect(parseDispatchMode(undefined)).toEqual({ mode: "off", invalid: false });
    expect(parseDispatchMode("")).toEqual({ mode: "off", invalid: false });
    expect(parseDispatchMode("dry-run").mode).toBe("dry-run");
    expect(parseDispatchMode("live").mode).toBe("live");
    expect(parseDispatchMode("yes please")).toEqual({ mode: "off", invalid: true });
  });

  it("notes an unknown value once and resolves the start around it", async () => {
    const root = await fresh();
    const lines: string[] = [];
    const pipeline = createCommentPipeline(
      root,
      { say: (line) => lines.push(line) },
      { MARKDOWN_MCP_AUTO_ANSWER: "yes please" },
    );
    expect(pipeline.dispatcher.active).toBe(false);
    expect(lines.filter((line) => line.includes("not off, dry-run or live"))).toHaveLength(1);
    // The resolution itself is reported whatever the outcome — mode=off is a choice worth seeing.
    expect(lines.some((line) => line.startsWith("mode=off"))).toBe(true);
    const board = CommentBoard.at(root);
    await board.ask({ document: "index.md", anchor: "w", body: "" });
    await flush();
    expect((await readdir(dispatchDir(root))).filter((name) => name.startsWith("dispatch"))).toEqual([]);
  });

  it("reports its mode at every start, including the quiet one", async () => {
    const root = await fresh();
    const lines: string[] = [];
    const pipeline = createCommentPipeline(root, { say: (line) => lines.push(line) }, {} as NodeJS.ProcessEnv);
    await pipeline.reconcile();
    const board = CommentBoard.at(root);
    await board.ask({ document: "index.md", anchor: "hello", body: "" });
    await flush();
    expect(lines).toEqual([`mode=off command=${DEFAULT_COMMAND} cwd=${root}`]);
    expect((await readdir(dispatchDir(root))).filter((name) => name.startsWith("dispatch"))).toEqual([]);
  });
});
