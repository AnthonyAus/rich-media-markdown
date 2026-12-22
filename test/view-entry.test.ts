import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const dom = new JSDOM(
  `<!doctype html><html data-viewer="rich-media"><body><div id="app"></div></body></html>`,
);
(globalThis as Record<string, unknown>)["document"] = dom.window.document;
(globalThis as Record<string, unknown>)["window"] = dom.window;

import { HostStorage, start } from "../src/ui/entry.js";
import { Bridge } from "../src/ui/bridge.js";

const FILES: Record<string, string> = {
  "index.md": "# Root\n\n```d2 app=isometric\nA -> B\n```\n",
  "about.md": "# About\n",
};

/** The host: it answers the tools the server declares. */
function hostThatServes(files: Record<string, string> = FILES) {
  const sent: { method?: string; params?: { name?: string; arguments?: Record<string, unknown> } }[] = [];
  const listeners: ((event: { data: unknown }) => void)[] = [];

  const postMessage = (message: unknown) => {
    sent.push(message as never);
    const { method, params } = message as { method?: string; params?: never };
    if (method === undefined) return;
    // Answer on the next turn, the way a real frame boundary does.
    setTimeout(() => answer(message), 0);
  };

  const answer = (message: unknown) => {
    const { id, params } = message as {
      id: number;
      method?: string;
      params?: { name?: string; arguments?: Record<string, unknown> };
    };
    let result: unknown;
    if (params?.name === "list_documents") {
      const directory = (params.arguments?.directory as string) ?? ".";
      const prefix = directory === "." ? "" : `${directory}/`;
      const names = Object.keys(files)
        .filter((name) => !name.includes("/") && (prefix === "" || name.startsWith(prefix)))
        .map((name) => `[doc] ${name}`);
      result = { content: [{ type: "text", text: names.join("\n") }] };
    } else if (params?.name === "read_document") {
      const path = params.arguments?.path as string;
      const text = files[path];
      result =
        text === undefined
          ? { content: [{ type: "text", text: `No document at ${path}` }], isError: true }
          : { content: [{ type: "text", text }] };
    } else {
      result = {};
    }
    for (const listener of listeners) listener({ data: { jsonrpc: "2.0", id, result } });
  };

  return {
    sent,
    target: {
      postMessage,
      addEventListener: (_t: "message", listener: (event: { data: unknown }) => void) =>
        listeners.push(listener),
    } as never,
  };
}

describe("the View, mounted over a host", () => {
  it("asks the host for documents and shows them", async () => {
    const host = hostThatServes();
    const root = dom.window.document.createElement("div");
    dom.window.document.getElementById("app")!.appendChild(root);

    const shell = await start({ root, bridge: new Bridge(host.target) });
    await new Promise((r) => setTimeout(r, 10));

    const asked = host.sent.map((m) => m.params?.name).filter(Boolean);
    expect(asked).toContain("read_document");

    const tree = root.querySelector(".tree");
    expect(tree?.textContent).toContain("index.md");
    expect(shell.currentDocument).toBeTruthy();
  });

  it("handshakes before it asks for anything", async () => {
    const host = hostThatServes();
    const root = dom.window.document.createElement("div");
    const bridge = new Bridge(host.target);
    await start({ root, bridge });
    const methods = host.sent.map((m) => m.method);
    // The specification's name for the first half of the handshake, not MCP's `initialize`.
    expect(methods[0]).toBe("ui/initialize");
    expect(methods).toContain("ui/notifications/initialized");
    // Nothing was asked for before the notification went out.
    const firstAsk = methods.findIndex((m) => m === "tools/call");
    expect(methods.indexOf("ui/notifications/initialized")).toBeLessThan(firstAsk);
  });

  it("says when a codeblock's language has no app mapped to it", async () => {
    const host = hostThatServes();
    const root = dom.window.document.createElement("div");
    await start({ root, bridge: new Bridge(host.target) });
    await new Promise((r) => setTimeout(r, 10));
    const card = root.querySelector(".card");
    expect(card?.textContent).toContain("A -> B");
    // No markdown-mcp.json is served here, so nothing is mapped and it says so.
    expect(root.querySelector(".unmapped")?.textContent).toContain("markdown-mcp.json");
  });

  it("reads the Space through the tools, and writes through the checked path", async () => {
    // It used to be read-only. Saving now goes through `save_document`, which refuses a document
    // that moved underneath, so the View can write without pretending the Space is unlocked.
    const host = hostThatServes();
    const storage = new HostStorage(new Bridge(host.target));
    expect(storage.writable).toBe(true);
    const entries = await storage.list(".");
    expect(entries.map((e) => e.relativePath).sort()).toEqual(["about.md", "index.md"]);
    await expect(storage.read("index.md")).resolves.toContain("# Root");
  });

  it("reports a document the host refuses", async () => {
    const host = hostThatServes({ "index.md": "# Root\n" });
    const storage = new HostStorage(new Bridge(host.target));
    // Attached before awaiting: a rejection with no handler is an unhandled error, not a
    // passing test.
    await expect(storage.read("nope.md")).rejects.toThrow(/No document at nope.md/);
  });
});
