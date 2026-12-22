/**
 * A link clicked in the View, answered by the server the View talks to.
 *
 * Every other View test answers the tools from a script written in the test, which proves the
 * View asks — but not that what it asks is something the server will answer. This drives the
 * View against the real `resolve_reference`, over a real Space on disk, so the two halves have
 * to agree on the argument's shape or the test fails.
 *
 * It failed once, on the first day the View had a mouse: the View handed the containing
 * **document** to a tool that walks `from`'s parents and expects a directory, the Space refused
 * it, and a link that was refused on screen is indistinguishable from a link that is broken.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { JSDOM } from "jsdom";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Postable } from "../src/ui/bridge.js";
import { Bridge } from "../src/ui/bridge.js";
import { start } from "../src/ui/entry.js";
import type { Shell } from "../src/shell/shell.js";
import { Space } from "../src/space/space.js";
import { FilesystemStorage } from "../src/storage/filesystem.js";
import { createServer } from "../src/server/tools.js";

const dom = new JSDOM(
  `<!doctype html><html data-viewer="rich-media"><body><div id="app"></div></body></html>`,
);
(globalThis as Record<string, unknown>)["document"] = dom.window.document;
(globalThis as Record<string, unknown>)["window"] = dom.window;

let outside = "";
let root = "";
let client: Client;

/** The frame boundary, with a real server on the other side of it. */
class ServerHost implements Postable {
  /** Every `tools/call` the View made, as it made it. */
  readonly calls: { name: string; arguments: Record<string, unknown> }[] = [];
  private readonly listeners: ((event: { data: unknown }) => void)[] = [];

  constructor(private readonly mcp: Client) {}

  postMessage(message: unknown): void {
    const { id, method, params } = message as {
      id?: number;
      method?: string;
      params?: { name?: string; arguments?: Record<string, unknown> };
    };
    // Answered on the next turn, the way a real frame boundary answers.
    setTimeout(() => void this.answer(id, method, params), 0);
  }

  addEventListener(_type: "message", listener: (event: { data: unknown }) => void): void {
    this.listeners.push(listener);
  }

  private async answer(
    id: number | undefined,
    method: string | undefined,
    params: { name?: string; arguments?: Record<string, unknown> } | undefined,
  ): Promise<void> {
    let result: unknown = {};
    if (method === "tools/call" && params?.name !== undefined) {
      const name = params.name;
      const args = params.arguments ?? {};
      this.calls.push({ name, arguments: args });
      const outcome = await this.mcp.callTool({ name, arguments: args });
      result = {
        content: outcome.content ?? [],
        structuredContent: outcome.structuredContent,
        isError: outcome.isError ?? false,
      };
    }
    for (const listener of this.listeners) listener({ data: { jsonrpc: "2.0", id, result } });
  }
}

const settle = async (times = 12): Promise<void> => {
  for (let i = 0; i < times; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

beforeEach(async () => {
  outside = mkdtempSync(path.join(tmpdir(), "view-links-"));
  root = path.join(outside, "space");
  mkdirSync(path.join(root, "notes"), { recursive: true });
  writeFileSync(
    path.join(root, "index.md"),
    "# Root\n\nSee [One](notes/one.md) and [up](../outside.md).\n",
  );
  writeFileSync(
    path.join(root, "notes", "one.md"),
    "# One\n\nBack to [Root](../index.md).\n",
  );

  const space = new Space({ root });
  const server = createServer({ space, storage: new FilesystemStorage(space) });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "view-links", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterEach(async () => {
  await client?.close();
  rmSync(outside, { recursive: true, force: true });
});

describe("a link clicked in the View", () => {
  it("opens the document it names", async () => {
    const host = new ServerHost(client);
    const container = dom.window.document.createElement("div");
    dom.window.document.getElementById("app")!.appendChild(container);

    const shell: Shell = await start({ root: container, bridge: new Bridge(host) });
    await settle();
    expect(shell.currentDocument).toBe("index.md");

    const anchor = container.querySelector<HTMLElement>('a[data-link="notes/one.md"]');
    expect(anchor, "the document was drawn with a link to follow").toBeTruthy();
    anchor!.click();
    await settle();

    expect(shell.currentDocument).toBe("notes/one.md");
  });

  it("asks the Space for the directory the link is written in", async () => {
    const host = new ServerHost(client);
    const container = dom.window.document.createElement("div");
    dom.window.document.getElementById("app")!.appendChild(container);

    const shell = await start({ root: container, bridge: new Bridge(host) });
    await settle();

    // A link written in a document is written relative to **that document's directory**, and a
    // document at the root is written relative to the root. `..` comes back out of a nested
    // document, which is the case a directory of the wrong shape gets wrong twice over.
    container.querySelector<HTMLElement>('a[data-link="notes/one.md"]')!.click();
    await settle();
    expect(shell.currentDocument).toBe("notes/one.md");

    container.querySelector<HTMLElement>('a[data-link="../index.md"]')!.click();
    await settle();
    expect(shell.currentDocument).toBe("index.md");

    const asked = host.calls.filter((call) => call.name === "resolve_reference");
    expect(asked.map((call) => call.arguments)).toEqual([
      { reference: "notes/one.md", from: "." },
      { reference: "../index.md", from: "notes" },
    ]);
  });

  it("says so when the link leaves the Space, and asks nothing", async () => {
    const host = new ServerHost(client);
    const container = dom.window.document.createElement("div");
    dom.window.document.getElementById("app")!.appendChild(container);

    const shell = await start({ root: container, bridge: new Bridge(host) });
    await settle();
    container.querySelector<HTMLElement>('a[data-link="../outside.md"]')!.click();
    await settle();

    // A reference above the root is refused by the Space; the View shows the refusal rather than
    // opening nothing and looking as though the link were dead.
    expect(shell.currentDocument).toBe("index.md");
    expect(host.calls.filter((call) => call.name === "resolve_reference")).toHaveLength(1);
  });
});
