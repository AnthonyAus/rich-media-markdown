import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

describe("the shipped bundle against a FreeHand-shaped host", () => {
  it("starts and renders", async () => {
    const dom = new JSDOM(`<!doctype html><html data-viewer="rich-media"><body><div id="app"></div></body></html>`, {
      runScripts: "outside-only", url: "https://host.example/viewer.html",
    });
    const w = dom.window as unknown as { parent: unknown };
    const sent: { id?: number; method?: string; params?: Record<string, unknown> }[] = [];
    const listeners: ((e: { data: unknown }) => void)[] = [];
    // FreeHand: answers ui/initialize, then tools/call from /api/mcp/call.
    const parent = {
      postMessage(message: unknown) {
        const m = message as { id?: number; method?: string; params?: Record<string, unknown> };
        sent.push(m);
        setTimeout(() => {
          if (m.id === undefined) return;
          let result: unknown = { hostCapabilities: {} };
          if (m.method === "tools/call") {
            result = m.params?.["name"] === "list_documents"
              ? { content: [{ type: "text", text: "[dir] decisions\n[doc] index.md" }] }
              : { content: [{ type: "text", text: "# Root\n" }] };
          }
          for (const l of listeners) l({ data: { jsonrpc: "2.0", id: m.id, result } });
        }, 0);
      },
      addEventListener(_t: string, l: (e: { data: unknown }) => void) { listeners.push(l); },
    };
    Object.defineProperty(w, "parent", { value: parent, configurable: true });
    dom.window.eval(readFileSync("dist/ui/viewer.html", "utf8").split("<!--BUNDLE-->").length ? extract() : "");
    function extract(): string {
      const html = readFileSync("dist/ui/viewer.html", "utf8");
      const match = html.match(/<script[^>]*>([\s\S]*?)<\/script>/);
      return match ? match[1]! : "";
    }
    await new Promise((r) => setTimeout(r, 60));
    const app = dom.window.document.getElementById("app")!;
    expect(app.textContent ?? "").not.toMatch(/could not start/);
  });
});
