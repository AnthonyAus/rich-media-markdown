import { describe, expect, it } from "vitest";
import { Harness, initialiseWith } from "../src/bus/harness.js";
import { readEvent } from "../src/bus/event.js";

const base = { eventId: "e-1", action: "changed", subject: "node-a", sender: "app", codeblock: "c2" };

describe("an event's prompt in the harness", () => {
  it("goes into the composer and stops there", () => {
    const offered: string[] = [];
    const harness = new Harness({ offer: (text) => offered.push(text) });
    const event = readEvent({ ...base, prompt: "explain why node-a moved" });

    expect(harness.offer(event)).toBe(true);
    expect(harness.inComposer).toBe("explain why node-a moved");
    expect(offered).toEqual(["explain why node-a moved"]);
  });

  it("never sends a turn", () => {
    const harness = new Harness({ offer: () => {} });
    harness.offer(readEvent({ ...base, prompt: "do something" }));
    // The claim this makes is about behaviour over time, so it is counted rather than asserted.
    expect(harness.turnsSentCount).toBe(0);
  });

  it("leaves the harness alone when an app offered no prompt", () => {
    let offered = 0;
    const harness = new Harness({ offer: () => { offered++; } });
    expect(harness.offer(readEvent(base))).toBe(false);
    expect(harness.inComposer).toBeUndefined();
    expect(offered).toBe(0);
  });

  it("holds nothing when there was nothing to offer", () => {
    const harness = new Harness();
    harness.clear();
    expect(harness.inComposer).toBeUndefined();
  });
});

describe("handing a mounted app its arguments", () => {
  it("gives it the complete arguments after initialising", async () => {
    const seen: Record<string, unknown>[] = [];
    const result = await initialiseWith(
      { deliver: async (args) => { seen.push(args); return "ready"; } },
      { subject: "node-a", action: "changed" },
    );
    expect(seen).toEqual([{ subject: "node-a", action: "changed" }]);
    expect(result).toEqual({ ok: true, result: "ready" });
  });

  it("reports a receiver that cannot be reached, rather than a silence", async () => {
    const result = await initialiseWith(
      { deliver: async () => { throw new Error("that tool is gone"); } },
      { subject: "node-a" },
    );
    expect(result).toEqual({ ok: false, error: "that tool is gone" });
  });

  it("reports the result rather than dropping it", async () => {
    const result = await initialiseWith(
      { deliver: async () => ({ applied: true }) },
      { subject: "x" },
    );
    expect(result.ok && result.result).toEqual({ applied: true });
  });
});
