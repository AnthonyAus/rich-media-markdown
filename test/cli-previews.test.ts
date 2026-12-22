import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

let outside: string;
const children: ReturnType<typeof spawn>[] = [];

afterEach(() => {
  for (const child of children) child.kill("SIGKILL");
  children.length = 0;
  rmSync(outside, { recursive: true, force: true });
});

/** Start the built CLI over a Space and collect what it says. */
function startCli(space: string): { child: ReturnType<typeof spawn>; stderr: () => Promise<string> } {
  const child = spawn(process.execPath, [path.join("dist", "cli.js"), "markdown", "mcp", space], {
    cwd: path.resolve(import.meta.dirname, ".."),
    stdio: ["pipe", "pipe", "pipe"],
  });
  children.push(child);
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });
  return { child, stderr: async () => stderr };
}

function makeSpace(): string {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "cli-previews-")));
  const root = path.join(outside, "space");
  mkdirSync(root);
  writeFileSync(path.join(root, "index.md"), "# Root\n");
  return root;
}

describe("the CLI, as a process", () => {
  it("opens the previews origin on the same process and says where it is", async () => {
    const { child, stderr } = startCli(makeSpace());
    const request =
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) + "\n";
    child.stdin!.end(request);

    const said = await new Promise<string>((resolve) => {
      const timer = setTimeout(() => resolve(""), 4000);
      child.on("close", async () => {
        clearTimeout(timer);
        resolve(await stderr());
      });
      child.stdout!.on("data", () => {
        setTimeout(() => {
          clearTimeout(timer);
          resolve("");
        }, 1200);
      });
    });

    expect(said).toContain("Previews origin: http://127.0.0.1:");
    const origin = said.match(/http:\/\/127\.0\.0\.1:(\d+)/)?.[1];
    expect(origin).toMatch(/^\d+$/);
    // A port, not a fixed one: two Spaces started at once must not collide.
    expect(Number(origin)).toBeGreaterThan(0);
  });

  it("says so on stderr, leaving stdout to the protocol", async () => {
    const { child, stderr } = startCli(makeSpace());
    child.stdin!.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) + "\n");
    let stdout = "";
    child.stdout!.setEncoding("utf8");
    child.stdout!.on("data", (chunk: string) => {
      stdout += chunk;
    });
    await new Promise<void>((resolve) => child.on("close", () => resolve()));
    // stdout carries JSON-RPC and nothing else.
    for (const line of stdout.split("\n").filter((l) => l.length > 0)) {
      expect(() => JSON.parse(line)).not.toThrow();
    }
    expect(await stderr()).toContain("Previews origin");
  });

  it("exits when its host does, taking the listener with it", async () => {
    const { child } = startCli(makeSpace());
    child.stdin!.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) + "\n");
    const code = await new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), 5000);
      child.on("close", (status) => {
        clearTimeout(timer);
        resolve(status);
      });
    });
    // A null here would mean the listener outlived the host and held the process open.
    expect(code).not.toBeNull();
  }, 8000);
});
