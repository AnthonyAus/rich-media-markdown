import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Bridge } from "../src/ui/bridge.js";

/**
 * The View in FreeHand came up as `Cannot read properties of undefined (reading 'content')`, and
 * the cause was here: a reply was taken for any message carrying an id we were waiting on, and a
 * **request** carries an id too. When `window.parent` is this window, our own posting comes back to
 * us and answered the request with it — which has no `result`, so the promise resolved `undefined`
 * and the failure surfaced far away, at the first `.content` read.
 */
describe("a message that is our own request coming back", () => {
  it("does not answer our own request with it", async () => {
    const dom = new JSDOM(`<!doctype html><body></body>`);
    (globalThis as never as { window: unknown }).window = dom.window;
    const bridge = new Bridge(dom.window as never);
    const settled = await Promise.race([
      bridge
        .request("tools/call", { name: "list_documents" })
        .then((value): { kind: "resolved"; value: unknown } => ({ kind: "resolved", value })),
      new Promise<{ kind: "pending" }>((r) => setTimeout(() => r({ kind: "pending" }), 50)),
    ]);
    // Nothing may answer it: no reply arrived, so the request is still out.
    expect(settled.kind).toBe("pending");
  });

  it("still answers a real reply, which carries an id and no method", async () => {
    const dom = new JSDOM(`<!doctype html><body></body>`);
    (globalThis as never as { window: unknown }).window = dom.window;
    const sent: unknown[] = [];
    const listeners: ((e: { data: unknown }) => void)[] = [];
    const host = {
      postMessage: (m: unknown) => sent.push(m),
      addEventListener: (_t: string, l: (e: { data: unknown }) => void) => listeners.push(l),
    };
    const bridge = new Bridge(host as never);
    const pending = bridge.request("tools/call", { name: "list_documents" });
    const id = (sent[0] as { id: number }).id;
    for (const l of listeners) {
      l({ data: { jsonrpc: "2.0", id, result: { content: [{ text: "hi" }] } } });
    }
    await expect(pending).resolves.toEqual({ content: [{ text: "hi" }] });
  });
});
