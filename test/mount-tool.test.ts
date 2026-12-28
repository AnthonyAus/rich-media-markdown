import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "fake-app-server.mjs");
const CLI = path.join(import.meta.dirname, "..", "dist", "cli.js");

let outside: string;
let child: ReturnType<typeof spawn> | undefined;

afterEach(() => {
  child?.kill("SIGKILL");
  child = undefined;
  rmSync(outside, { recursive: true, force: true });
});

/** Start the built CLI over a Space whose mapping points at a real server. */
function start(mapping: unknown) {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "mount-tool-")));
  const root = path.join(outside, "space");
  mkdirSync(root);
  writeFileSync(path.join(root, "index.md"), "# Root\n");
  if (mapping !== null) {
    writeFileSync(path.join(root, "markdown-mcp.json"), JSON.stringify(mapping));
  }
  child = spawn(process.execPath, [CLI, "markdown", "mcp", root], { stdio: ["pipe", "pipe", "pipe"] });
  let log = "";
  child.stderr!.setEncoding("utf8");
  child.stderr!.on("data", (chunk: string) => {
    log += chunk;
  });
  let buffer = "";
  const pending: ((value: unknown) => void)[] = [];
  child.stdout!.setEncoding("utf8");
  child.stdout!.on("data", (chunk: string) => {
    buffer += chunk;
    let index: number;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      if (line.trim().length === 0) continue;
      const message = JSON.parse(line) as { id?: number; result?: unknown };
      const waiting = pending.shift();
      waiting?.(message);
    }
  });
  let nextId = 0;
  return {
    root,
    log: () => log,
    call(name: string, args: Record<string, unknown>): Promise<never> {
      const id = ++nextId;
      const reply = new Promise((resolve) => pending.push(resolve));
      child!.stdin!.write(
        JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) + "\n",
      );
      return reply as Promise<never>;
    },
  };
}

const MAPPING = {
  mappings: {
    d2: [{ uri: "ui://fake/viewer.html", server: "fake-app" }],
  },
  servers: {
    "fake-app": { kind: "command", command: process.execPath, args: [FIXTURE], env: {}, cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false },
  },
};

describe("mounting through a tool", () => {
  it("serves an app from our origin and hands back a URL to put in a frame", async () => {
    const host = start(MAPPING);
    const reply = (await host.call("_mount_codeblock_app", { language: "d2" })) as {
      result?: { structuredContent?: { url?: string; grant?: string; policy?: string }; isError?: boolean };
    };
    const content = reply.result?.structuredContent;
    expect(reply.result?.isError).toBeUndefined();
    expect(content?.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/w\/[0-9a-f]+$/);
    expect(content?.grant).toMatch(/^[0-9a-f]{32}$/);
    expect(content?.policy).toContain("default-src 'none'");

    const page = await fetch(content!.url!);
    expect(await page.text()).toContain("an app, served by another server");
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
  }, 30000);

  it("revokes a grant so nothing it served resolves afterwards", async () => {
    const host = start(MAPPING);
    const mounted = (await host.call("_mount_codeblock_app", { language: "d2" })) as {
      result?: { structuredContent?: { url?: string; grant?: string } };
    };
    const { url, grant } = mounted.result!.structuredContent!;
    expect((await fetch(url!)).status).toBe(200);

    await host.call("_unmount_codeblock_app", { grant });
    expect((await fetch(url!)).status).toBe(404);
  }, 30000);

  it("says what to do when nothing is mapped", async () => {
    const host = start(null);
    const reply = (await host.call("_mount_codeblock_app", { language: "d2" })) as {
      result?: { isError?: boolean; content?: { text?: string }[] };
    };
    expect(reply.result?.isError).toBe(true);
    expect(reply.result?.content?.[0]?.text).toContain("markdown-mcp.json");
  }, 20000);

  it("refuses a block naming an app that is not there, rather than mounting another", async () => {
    const host = start(MAPPING);
    const reply = (await host.call("_mount_codeblock_app", {
      language: "d2",
      meta: "app=something-else",
    })) as { result?: { isError?: boolean; content?: { text?: string }[] } };
    expect(reply.result?.isError).toBe(true);
    // It names what was asked for and what is there instead, rather than a shrug.
    expect(reply.result?.content?.[0]?.text).toContain("something-else");
    expect(reply.result?.content?.[0]?.text).toContain("fake-app");
  }, 20000);
});
