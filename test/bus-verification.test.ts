import { describe, expect, it } from "vitest";
import { EventBus, type Receiver } from "../src/bus/bus.js";
import { readEvent } from "../src/bus/event.js";
import { argumentsFor, feedabilityFor } from "../src/bus/feeding.js";
import { Harness, initialiseWith } from "../src/bus/harness.js";

const PUSH = {
  eventId: "e-42",
  action: "changed",
  subject: "node-a",
  sender: "form-app",
  codeblock: "card-1",
};

/** Two apps mounted in one document, both registered to receive. */
function twoAppsInOneDocument() {
  const received: { app: string; event: ReturnType<typeof readEvent> }[] = [];
  const bus = new EventBus();
  for (const app of ["form-app", "diagram-app"]) {
    bus.register({
      document: "index.md",
      sender: app,
      tool: "on_event",
      deliver: async (event) => {
        received.push({ app, event });
      },
    } satisfies Receiver);
  }
  return { bus, received };
}

describe("4.1 — one publication reaches both apps", () => {
  it("updates both from a single publish", async () => {
    const { bus, received } = twoAppsInOneDocument();
    const event = readEvent(PUSH);

    const publication = await bus.publish(event, "index.md");

    expect(received).toHaveLength(2);
    expect(received.map((r) => r.app).sort()).toEqual(["diagram-app", "form-app"]);
    expect(publication.unaccepted).toBe(false);
    expect(publication.delivered.every((d) => d.ok)).toBe(true);
    // Both saw the same event, not two similar ones.
    expect(received[0]!.event.eventId).toBe(received[1]!.event.eventId);
  });

  it("fills each receiver's arguments from what it declared", async () => {
    const seen: Record<string, unknown>[] = [];
    const bus = new EventBus();
    bus.register({
      document: "index.md",
      sender: "diagram-app",
      tool: "on_event",
      deliver: async () => {},
    });
    const event = readEvent(PUSH);
    await bus.publish(event, "index.md");

    // A mapping renames; the event's fields fill in; nothing else is sent.
    expect(argumentsFor(event, { node: "subject", what: "action" })).toEqual({
      node: "node-a",
      what: "changed",
    });
    seen.length = 0;
  });

  it("gives a receiver its arguments once it has initialised, and reports the answer", async () => {
    const first = await initialiseWith(
      { deliver: async (args) => ({ applied: Object.keys(args).length }) },
      argumentsFor(readEvent(PUSH), { node: "subject" }),
    );
    expect(first.ok).toBe(true);
    expect(first.ok && first.result).toEqual({ applied: 1 });
  });

  it("puts an event's prompt in the composer and sends nothing", async () => {
    const harness = new Harness({ offer: () => {} });
    const event = readEvent({ ...PUSH, prompt: "explain this change" });
    await new EventBus().publish(event, "index.md");
    harness.offer(event);
    expect(harness.inComposer).toBe("explain this change");
    expect(harness.turnsSentCount).toBe(0);
  });
});

describe("4.2 — the boundary holds, and silence is reported", () => {
  it("keeps an event inside the document that published it", async () => {
    const first: string[] = [];
    const second: string[] = [];
    const bus = new EventBus();
    bus.register({ document: "a.md", sender: "app", deliver: async () => void first.push("a") });
    bus.register({ document: "b.md", sender: "app", deliver: async () => void second.push("b") });

    await bus.publish(readEvent(PUSH), "a.md");

    expect(first).toEqual(["a"]);
    expect(second).toEqual([]);
  });

  it("reports a publication nothing accepted, rather than letting it vanish", async () => {
    const bus = new EventBus();
    const publication = await bus.publish(readEvent(PUSH), "empty.md");
    expect(publication.unaccepted).toBe(true);
    const report = EventBus.report(publication);
    expect(report).toBeTruthy();
    expect(report).toContain("Nothing");
  });

  it("reports a receiver that failed, on the sender's card", async () => {
    const bus = new EventBus();
    bus.register({
      document: "index.md",
      sender: "broken-app",
      deliver: async () => {
        throw new Error("its tool was unregistered");
      },
    });
    const report = EventBus.report(await bus.publish(readEvent(PUSH), "index.md"));
    expect(report).toContain("broken-app");
    expect(report).toContain("unregistered");
  });

  it("treats an app with no tools as mountable but not feedable", () => {
    const result = feedabilityFor({ uri: "ui://x", server: "s" }, []);
    expect(result.reason).toContain("shown but not told");
    // It is still mountable — a different absence, and said differently.
    expect(result.candidate).toEqual({ uri: "ui://x", server: "s" });
  });

  it("delivers an identical push twice, so a real repeat is not lost", async () => {
    const { bus, received } = twoAppsInOneDocument();
    await bus.publish(readEvent(PUSH), "index.md");
    await bus.publish(readEvent(PUSH), "index.md");
    expect(received).toHaveLength(4);
  });
});
