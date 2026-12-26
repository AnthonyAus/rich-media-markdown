/**
 * Live dispatch: one detached spawn per ask with the frame as a single argument, in the Space root
 * unless told otherwise, bodies carried as data — and the write path stays untouched by any of it.
 */
import { chmod, mkdir, mkdtemp, realpath, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CommentBoard } from "../src/server/comments.js";
import { createCommentPipeline, dispatchDir } from "../src/server/dispatch.js";

let dir: string | undefined;
afterEach(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});
async function fresh(): Promise<string> {
  dir = await mkdtemp(path.join(tmpdir(), "dispatch-live-"));
  return dir;
}
async function flush(): Promise<void> {
  await new Promise((resolve) => setImmediate(() => setImmediate(resolve)));
}
interface CapturedRun { readonly argv: string[]; readonly cwd: string }
async function stubHarness(spaceRoot: string): Promise<{ command: string; captures: () => Promise<CapturedRun[]> }> {
  const stub = path.join(spaceRoot, "stub.mjs");
  const capture = path.join(spaceRoot, "captures.jsonl");
  await writeFile(
    stub,
    `#!/usr/bin/env node\n` +
      `import { appendFileSync } from "node:fs";\n` +
      `appendFileSync(${JSON.stringify(capture)}, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }) + "\\n");\n`,
    "utf8",
  );
  await chmod(stub, 0o755);
  return {
    command: `${stub} {task}`,
    captures: async () => {
      try {
        const text = await readFile(capture, "utf8");
        return text.split("\n").filter((line) => line.length > 0).map((line) => JSON.parse(line) as CapturedRun);
      } catch {
        return [];
      }
    },
  };
}
async function until(check: () => Promise<boolean>, note = "condition", ms = 6000): Promise<void> {
  const started = Date.now();
  for (;;) {
    if (await check()) return;
    if (Date.now() - started > ms) throw new Error(`timed out waiting for ${note}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

describe("live", () => {
  it("spawns in the Space root with the frame travelling as a single argument", async () => {
    const root = await fresh();
    const stub = await stubHarness(root);
    const board = CommentBoard.at(root);
    const seeded = await board.ask({ document: "index.md", anchor: "the city", body: "what year?" });
    const real = await realpath(root);
    const pipeline = createCommentPipeline(root, { mode: "live", command: stub.command, say: () => {} }, {} as NodeJS.ProcessEnv);
    const summary = await pipeline.reconcile();
    expect(summary).toEqual({ dispatched: 1, capped: 0 });
    await until(async () => (await stub.captures()).length > 0, "the stub to report");
    const runs = await stub.captures();
    expect(runs).toHaveLength(1);
    expect(runs[0]?.cwd).toBe(real);
    expect(runs[0]?.argv).toHaveLength(1);
    expect(runs[0]?.argv[0]).toContain(`reply_comment("${seeded.id}"`);
    expect(runs[0]?.argv[0]).toContain("what year?");
  });

  it("carries bodies as data: shell metacharacters stay characters", async () => {
    const root = await fresh();
    const stub = await stubHarness(root);
    const board = CommentBoard.at(root);
    const nasty = '$(touch pwned) `id` $HOME "; rm -rf';
    await board.ask({ document: "index.md", anchor: "w", body: nasty });
    const pipeline = createCommentPipeline(root, { mode: "live", command: stub.command, say: () => {} }, {} as NodeJS.ProcessEnv);
    await pipeline.reconcile();
    await until(async () => (await stub.captures()).length > 0, "the stub to report");
    const runs = await stub.captures();
    expect(runs[0]?.argv[0]).toContain(nasty);
    expect(existsSync(path.join(root, "pwned"))).toBe(false);
  });

  it("honours a configured working directory over the Space root", async () => {
    const root = await fresh();
    const elsewhere = path.join(root, "elsewhere");
    await mkdir(elsewhere, { recursive: true });
    const stub = await stubHarness(root);
    const board = CommentBoard.at(root);
    await board.ask({ document: "index.md", anchor: "w", body: "" });
    const realElsewhere = await realpath(elsewhere);
    const pipeline = createCommentPipeline(
      root,
      { mode: "live", command: stub.command, cwd: elsewhere, say: () => {} },
      {} as NodeJS.ProcessEnv,
    );
    await pipeline.reconcile();
    await until(async () => (await stub.captures()).length > 0, "the stub to report");
    expect((await stub.captures())[0]?.cwd).toBe(realElsewhere);
  });

  it("logs a failed launch and leaves the ask pending rather than altering the board", async () => {
    const root = await fresh();
    const board = CommentBoard.at(root);
    const seeded = await board.ask({ document: "index.md", anchor: "w", body: "" });
    const pipeline = createCommentPipeline(
      root,
      { mode: "live", command: "/definitely/not/a/command {task}", say: () => {} },
      {} as NodeJS.ProcessEnv,
    );
    await pipeline.reconcile();
    await until(async () => {
      try {
        return (await readFile(path.join(dispatchDir(root), "dispatch.log"), "utf8")).includes('"launch-failed"');
      } catch {
        return false;
      }
    }, "the failure to be logged");
    const waiting = await board.pending();
    expect(waiting.map((ask) => ask.id)).toEqual([seeded.id]);
  });

  it("serialises: three asks wait their turn and leave oldest-first", async () => {
    const root = await fresh();
    const stub = await stubHarness(root);
    const board = CommentBoard.at(root);
    const first = await board.ask({ document: "index.md", anchor: "first", body: "" });
    const second = await board.ask({ document: "index.md", anchor: "second", body: "" });
    const third = await board.ask({ document: "index.md", anchor: "third", body: "" });
    const pipeline = createCommentPipeline(root, { mode: "live", command: stub.command, say: () => {} }, {} as NodeJS.ProcessEnv);
    const summary = await pipeline.reconcile();
    expect(summary.dispatched).toBe(3);
    // The queue writes its own receipts one after another while it launches, so the log's spawn
    // lines carry the order the runs were given — the children may finish in any order they like.
    const deadline = Date.now() + 6000;
    let spawns: string[] = [];
    for (;;) {
      try {
        const text = await readFile(path.join(dispatchDir(root), "dispatch.log"), "utf8");
        spawns = text.split("\n").filter((line) => line.length > 0)
          .map((line) => JSON.parse(line))
          .filter((entry) => entry.event === "spawn")
          .map((entry) => entry.id);
        if (spawns.length === 3) break;
      } catch { /* not written yet */ }
      if (Date.now() > deadline) throw new Error("timed out waiting for the three launches");
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(spawns).toEqual([first.id, second.id, third.id]);
    await until(async () => (await stub.captures()).length === 3, "all three runs to report");
  });
});

describe("the write path", () => {
  it("hands every landing to the listener, and a throwing listener never alters the answer", async () => {
    const root = await fresh();
    const seen: string[] = [];
    const board = CommentBoard.at(root, {
      onAsked: (ask) => {
        if (ask.anchor === "boom") throw new Error("dispatcher exploded");
        seen.push(ask.id);
      },
    });
    const calm = await board.ask({ document: "a.md", anchor: "calm", body: "" });
    await flush();
    expect(seen).toEqual([calm.id]);
    const loud = await board.ask({ document: "a.md", anchor: "boom", body: "" });
    await flush();
    expect(loud.id.length).toBeGreaterThan(0);
    expect(seen).toEqual([calm.id]);
    expect((await board.pending()).map((ask) => ask.id)).toEqual([calm.id, loud.id]);
  });
});
