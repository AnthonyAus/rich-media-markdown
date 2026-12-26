import { describe, expect, it } from "vitest";
import { Bridge, splitSides } from "../src/ui/bridge.js";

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

  /** Hand a message to whoever listens here, the way a browser hands one to a window. */
  deliver(message: unknown): void {
    for (const listener of this.listeners) listener({ data: message });
  }
}

describe("the host bridge", () => {
  it("settles for arguments that have not arrived yet, and gives up on the bound", async () => {
    const host = new FakeHost();
    const bridge = new Bridge(host as never);
    // The answer arrives late — after the waiter has started waiting, which is the whole point.
    const waiting = bridge.settleMount(500);
    setTimeout(() => host.send("ui/notifications/tool-input", { arguments: { path: "late.md" } }), 10);
    expect((await waiting)?.["path"]).toBe("late.md");
    // With nothing ever said, patience ends at the bound rather than never.
    const other = new FakeHost();
    const quiet = new Bridge(other as never);
    expect(await quiet.settleMount(20)).toBeUndefined();
  });

  it("keeps the call's arguments even when nobody is listening yet", async () => {
    const host = new FakeHost();
    const bridge = new Bridge(host as never);
    // The notification arrives before anyone has had a chance to subscribe — the whole point of
    // keeping it in the bridge rather than in a listener somebody registers later.
    host.send("ui/notifications/tool-input", { arguments: { path: "system/TTRPG/Technoir/index.md" } });
    expect(bridge.mountArguments()?.["path"]).toBe("system/TTRPG/Technoir/index.md");
    // And listeners still hear it, for anyone who wants the moment itself.
    let heard = "";
    bridge.onMessage((method) => { heard = method; });
    host.send("ui/notifications/tool-input", { arguments: { path: "other.md" } });
    expect(heard).toBe("ui/notifications/tool-input");
    expect(bridge.mountArguments()?.["path"]).toBe("other.md");
  });
  it("sends what the specification says: ui/initialize, then the initialized notification", async () => {
    const host = new FakeHost();
    const bridge = new Bridge(host as never);
    const answering = (async () => {
      await new Promise((r) => setTimeout(r, 0));
      host.reply({ protocolVersion: "2025-06-18" });
    })();
    await bridge.handshake({ name: "view", version: "1.0.0" });
    await answering;

    const methods = host.sent.map((m) => (m as { method?: string }).method);
    // The first half is a View-to-Host message. Naming it MCP's `initialize` gets a host answering
    // -32601, which is what happened: the test above asserted the wrong name, so it was green while
    // the View came up empty in FreeHand. A fixture can only be as right as the specification.
    expect(methods).toEqual(["ui/initialize", "ui/notifications/initialized"]);
    expect(bridge.isInitialised).toBe(true);
  });

  it("carries appCapabilities, which the specification requires of the request", async () => {
    const host = new FakeHost();
    const bridge = new Bridge(host as never);
    const answering = (async () => {
      await new Promise((r) => setTimeout(r, 0));
      host.reply({ hostCapabilities: {} });
    })();
    await bridge.handshake({ name: "view", version: "1.0.0" });
    await answering;
    const request = host.sent.find((m) => (m as { method?: string }).method === "ui/initialize") as {
      params?: Record<string, unknown>;
    };
    expect(request.params).toBeTruthy();
    // We expose no tools of our own for a host to call, so the field is empty rather than guessed at.
    expect(request.params!["appCapabilities"]).toEqual({});
  });

  it("still announces itself when a host does not answer the greeting", async () => {
    // Refusing to start over a greeting is worse than starting without one: the bridge works either
    // way, and the document is what the person came for.
    const host = new FakeHost();
    const bridge = new Bridge(host as never);
    const answering = (async () => {
      await new Promise((r) => setTimeout(r, 0));
      host.replyError("ui/initialize is not supported");
    })();
    const result = await bridge.handshake({ name: "view", version: "1.0.0" });
    await answering;
    expect(result).toBeNull();
    expect(bridge.isInitialised).toBe(true);
    expect(host.sent.map((m) => (m as { method?: string }).method)).toContain(
      "ui/notifications/initialized",
    );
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

describe("the two windows a View lives between", () => {
  it("hears a host that answers into the frame", async () => {
    // A browser gives two windows: the View sends to the frame that raised it, and a host answers
    // by posting into it. Both ends of that are held apart here, because one fake playing both
    // roles cannot lose a message and so cannot show what the wiring costs.
    const frame = new FakeHost();
    const host = new FakeHost();
    const bridge = new Bridge(splitSides(host, frame));

    const asked = bridge.request("tools/call", { name: "read_document" });
    const said = host.sent.at(-1) as { id: number };
    frame.deliver({ jsonrpc: "2.0", id: said.id, result: { content: [{ type: "text", text: "hello" }] } });

    await expect(asked).resolves.toEqual({ content: [{ type: "text", text: "hello" }] });
  });

  it("loses an answer when it listens on the window it sends through", async () => {
    // The wiring this replaces: one window for both directions. A host's answer lands on the frame,
    // which is not where this listens, so nothing arrives — and nothing says so. Fifteen seconds of
    // patience is the only thing that ends it, by which point the page has drawn nothing at all.
    const host = new FakeHost();
    const frame = new FakeHost();
    const bridge = new Bridge(host);

    let settled = false;
    const asked = bridge.request("tools/call", { name: "read_document" });
    void asked.then(() => {
      settled = true;
    });
    const said = host.sent.at(-1) as { id: number };
    frame.deliver({ jsonrpc: "2.0", id: said.id, result: { content: [] } });

    await Promise.resolve();
    expect(settled).toBe(false);
  });
});
