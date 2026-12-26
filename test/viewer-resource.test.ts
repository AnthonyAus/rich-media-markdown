import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import path from "node:path";
import { tmpdir } from "node:os";

interface Registered {
  metadata: Record<string, unknown>;
  // Called the way the SDK calls it; typed loosely here because what matters is the document it returns.
  readCallback: (...args: unknown[]) => Promise<unknown>;
}
import { announce, peerOrigins } from "../src/server/peers.js";
import { describe, expect, it } from "vitest";
import { readViewer, registerViewer, VIEWER_MIME_TYPE, VIEWER_URI, viewerPath } from "../src/server/resource.js";

describe("the View as a resource", () => {
  it("is declared under the ui:// scheme the specification requires", () => {
    expect(VIEWER_URI).toMatch(/^ui:\/\//);
  });

  it("is served with the profile mime type, which is not optional", () => {
    expect(VIEWER_MIME_TYPE).toBe("text/html;profile=mcp-app");
  });

  it("is a built document, with its script inside it", async () => {
    const text = await readViewer();
    expect(text).toContain('<div id="app">');
    expect(text).toContain("<script>");
    // A placeholder left in place would mean the build never ran.
    expect(text.includes("<!--BUNDLE-->")).toBe(false);
  });

  it("declares the surface it is drawn on, rather than borrowing the host's", async () => {
    // Framed by another page, a document with no surface of its own is a transparent one: the host's
    // background becomes the page and the marks keep the browser's defaults, which is how a strip of
    // `currentColor` icons came up black on black. `Canvas` with `CanvasText` is the pair the
    // operating system keeps readable in both directions.
    const text = await readViewer();
    expect(text).toMatch(/html\s*\{[^}]*background:\s*Canvas/);
    expect(text).toMatch(/html\s*\{[^}]*color:\s*CanvasText/);
  });

  it("gives the pinned bar somewhere to stand", async () => {
    // A bar pinned over a document with no surface of its own lets that document scroll through
    // it: the icons end up drawn across the first line of prose, which reads as a broken page
    // rather than a scrolled one.
    const text = await readViewer();
    const bar = /\.command-bar\s*\{[^}]*\}/.exec(text)?.[0] ?? "";
    expect(bar).toContain("position: sticky");
    expect(bar).toMatch(/background:\s*Canvas/);
  });

  it("says what to do when it has not been built", async () => {
    // A path with no package above it cannot find the root, and says so rather than
    // quietly serving nothing.
    expect(() => viewerPath("file:///nowhere/tools.js")).toThrow(/package root/);
  });

  it("is found from the package root, so it is the same file in test and in production", () => {
    expect(viewerPath()).toBe(path.join(packageRoot(), "dist", "ui", "viewer.html"));
  });

  it("refuses a template that was never bundled", async () => {
    const { viewerPath: vp } = await import("../src/server/resource.js");
    const { readFile } = await import("node:fs/promises");
    const template = await readFile(path.join(packageRoot(), "src/ui/viewer.html"), "utf8");
    expect(template.includes("<!--BUNDLE-->")).toBe(true);
    expect(vp()).not.toBe(path.join(packageRoot(), "src/ui/viewer.html"));
  });
});

function packageRoot(): string {
  return path.resolve(import.meta.dirname, "..");
}

describe("the inlined bundle", () => {
  it("arrives as itself, not as a string replacement's vocabulary", async () => {
    // `String.replace` reads `$&`, `$'` and `$\`` out of a string replacement and puts the
    // matched text in. Minified JavaScript is full of those sequences: milkdown's bundle
    // carried four, and each became the marker itself, spliced into the middle of an
    // expression the browser then refused to parse. So the document is checked for the
    // marker anywhere in it, and for the script parsing at all.
    const text = await readViewer();
    expect(text.includes("<!--BUNDLE-->")).toBe(false);

    const script = /<script[^>]*>([\s\S]*?)<\/script>/.exec(text)?.[1] ?? "";
    expect(script.length).toBeGreaterThan(0);
    expect(() => new Function(script)).not.toThrow();
  });
});


describe("The View names the one nested frame it places", () => {
  /**
   * A host applies the strictest reading to a view that declares nothing: `frame-src 'none'`, which
   * blocks every card and shows "This content is blocked". That is not a refusal from us — it is a
   * permission we never asked for, and asking now names the origin this session serves mounts from.
   */
  it("declares the previews origin, because wildcards are refused and guessing would overreach", async () => {
    const server = new McpServer({ name: "probe", version: "0.0.0" });
    registerViewer(server, { previewOrigins: ["http://127.0.0.1:59999", "http://127.0.0.1:60000"] });
    // Read back through the SDK's own registry rather than a field of our own: what matters is what
    // would go over the wire, and that is assembled from here.
    const held: { _registeredResources: Record<string, Registered> } = server as never;
    const entry = held._registeredResources[VIEWER_URI]!;
    expect(entry.metadata._meta).toMatchObject({ ui: { csp: { frameDomains: ["http://127.0.0.1:59999", "http://127.0.0.1:60000"] } } });
    const read = (await entry.readCallback(new URL(VIEWER_URI), {})) as { contents: { _meta?: unknown }[] };
    expect(read.contents[0]?._meta, "named on the document too, where a host looks before framing").toMatchObject({
      ui: { csp: { frameDomains: ["http://127.0.0.1:59999", "http://127.0.0.1:60000"] } },
    });
  });

  it("says nothing about frames when there are none to place", async () => {
    const server = new McpServer({ name: "probe", version: "0.0.0" });
    registerViewer(server);
    const held: { _registeredResources: Record<string, Registered> } = server as never;
    const entry = held._registeredResources[VIEWER_URI]!;
    expect((entry.metadata._meta as { ui?: Record<string, unknown> }).ui?.["csp"], "nothing named, so a host stays strict").toBeUndefined();
  });
});

describe("several copies of us, one window", () => {
  it("announces where it serves mounts, and reads back what the others said", async () => {
    const directory = path.join(tmpdir(), `peers-${process.pid}`);
    mkdirSync(directory, { recursive: true });
    try {
      const withdraw = announce(["http://127.0.0.1:41000", "http://127.0.0.1:41001"], directory);
      // A copy still running: this process is not it, so its addresses are somebody else's to use.
      writeFileSync(path.join(directory, `${spawn(process.execPath, ["-e", "setTimeout(() => {}, 4000)"]).pid}.json`), JSON.stringify({ pid: process.pid, origins: [] }));
      expect(peerOrigins(directory)).toEqual([]);

      const other = spawn(process.execPath, ["-e", "setTimeout(() => {}, 4000)"]);
      writeFileSync(
        path.join(directory, `${other.pid}.json`),
        JSON.stringify({ pid: other.pid, origins: ["http://127.0.0.1:41999"] }),
      );
      expect(peerOrigins(directory)).toContain("http://127.0.0.1:41999");

      // One we killed left a name behind: declaring an address nobody answers would be worse than silence.
      writeFileSync(path.join(directory, "999999.json"), JSON.stringify({ pid: 999999, origins: ["http://x"] }));
      expect(peerOrigins(directory).some((o) => o === "http://x")).toBe(false);

      withdraw();
      expect(existsSync(path.join(directory, `${process.pid}.json`))).toBe(false);
      other.kill("SIGKILL");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
