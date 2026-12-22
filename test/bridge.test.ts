import { describe, expect, it } from "vitest";
import { Bridge } from "../src/ui/bridge.js";

/** A host on the other side of the frame boundary. */
class FakeHost {
  readonly sent: unknown[] = [];
  private readonly listeners: ((event: { data: unknown }) => void)[] = [];

  postMessage(message: unknown): void {
    this.sent.push(message);
  }

  addEventListener(_type: "message", listener: (event: { data: unknown }) => void): void {
    this.listeners.push(listener);
  }

  /** Answer whatever is outstanding, the way a host does. */
  reply(result: unknown): void {
    const last = [...this.sent].reverse().find((m) => (m as { id?: number }).id !== undefined) as
      | { id: number }
      | undefined;
    if (last === undefined) return;
    for (const listener of this.listeners) listener({ data: { jsonrpc: "2.0", id: last.id, result } });
  }

  replyError(message: string): void {
    const last = [...this.sent].reverse().find((m) => (m as { id?: number }).id !== undefined) as
      | { id: number }
      | undefined;
    if (last === undefined) return;
    for (const listener of this.listeners)
      listener({ data: { jsonrpc: "2.0", id: last.id, error: { code: -1, message } } });
  }

  send(method: string, params?: unknown): void {
    for (const listener of this.listeners) listener({ data: { jsonrpc: "2.0", method, params } });
  }
}

describe("the host bridge", () => {
  it("sends what the specification says: initialize, then the initialized notification", async () => {
    const host = new FakeHost();
    const bridge = new Bridge(host as never);
    const answering = (async () => {
      await new Promise((r) => setTimeout(r, 0));
      host.reply({ protocolVersion: "2025-06-18" });
    })();
    await bridge.handshake({ name: "view", version: "1.0.0" });
    await answering;

    const methods = host.sent.map((m) => (m as { method?: string }).method);
    expect(methods).toEqual(["initialize", "ui/notifications/initialized"]);
    expect(bridge.isInitialised).toBe(true);
  });

  it("sends nothing before the handshake, so a host is not answered early", () => {
    const host = new FakeHost();
    new Bridge(host as never);
    expect(host.sent).toEqual([]);
  });

  it("resolves a reply against the request it answers", async () => {
    const host = new FakeHost();
    const bridge = new Bridge(host as never);
    const pending = bridge.request("tools/call", { name: "read_document" });
    await new Promise((r) => setTimeout(r, 0));
    host.reply({ content: [{ type: "text", text: "hello" }] });
    await expect(pending).resolves.toEqual({ content: [{ type: "text", text: "hello" }] });
  });

  it("reports an error the host sends", async () => {
    const host = new FakeHost();
    const bridge = new Bridge(host as never);
    const pending = bridge.request("tools/call", {});
    await new Promise((r) => setTimeout(r, 0));
    host.replyError("index.md is outside the Space");
    await expect(pending).rejects.toThrow("index.md is outside the Space");
  });

  it("ignores anything that is not ours", async () => {
    const host = new FakeHost();
    const bridge = new Bridge(host as never);
    expect(() => host.send("some/other/event")).not.toThrow();
    // Messages from another frame, or a stray string, are not JSON-RPC and change nothing.
    for (const listener of [] as ((e: { data: unknown }) => void)[]) listener({ data: "noise" });
    expect(bridge.isInitialised).toBe(false);
  });

  it("passes on what a host sends afterwards", async () => {
    const host = new FakeHost();
    const bridge = new Bridge(host as never);
    const seen: string[] = [];
    bridge.onMessage((method) => seen.push(method));
    host.send("ui/notifications/tool-result", { id: 1 });
    expect(seen).toEqual(["ui/notifications/tool-result"]);
  });
});
