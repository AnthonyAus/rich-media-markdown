import { describe, expect, it } from "vitest";
import { EventBus, type Receiver } from "../src/bus/bus.js";
import type { BusEvent } from "../src/bus/event.js";
import { EventIncomplete, REQUIRED_FIELDS, readEvent } from "../src/bus/event.js";

const EVENT = {
  eventId: "e-1",
  action: "changed",
  subject: "node-a",
  sender: "app-one",
  codeblock: "card-2",
};

function recording() {
  const seen: BusEvent[] = [];
  const receiver: Receiver = {
    document: "index.md",
    sender: "app-one",
    tool: "on_event",
    deliver: async (event) => {
      seen.push(event);
    },
  };
  return { seen, receiver };
}

describe("the five fields", () => {
  it("reads an event that has them", () => {
    const event = readEvent(EVENT);
    expect(event.eventId).toBe("e-1");
    expect(event.action).toBe("changed");
  });

  it("reads one nested under a tool's structured content, which is where structure arrives", () => {
    const event = readEvent({ structuredContent: EVENT });
    expect(event.sender).toBe("app-one");
  });

  it("names what is missing rather than refusing silently", () => {
    expect(() => readEvent({ ...EVENT, action: undefined })).toThrow(EventIncomplete);
    try {
      readEvent({ ...EVENT, subject: "", sender: undefined });
    } catch (error) {
      expect([...(error as EventIncomplete).missing].sort()).toEqual(["sender", "subject"]);
    }
  });

  it("requires exactly the five, and nothing else", () => {
    expect([...REQUIRED_FIELDS].sort()).toEqual(
      ["action", "codeblock", "eventId", "sender", "subject"],
    );
    // An event with all five and no payload is still an event.
    expect(readEvent(EVENT).payload).toBeUndefined();
  });

  it("carries a prompt without sending it", () => {
    const event = readEvent({ ...EVENT, prompt: "explain this change" });
    expect(event.prompt).toBe("explain this change");
  });
});

describe("the boundary", () => {
  it("delivers within one document", async () => {
    const { seen, receiver } = recording();
    const bus = new EventBus();
    bus.register(receiver);
    const publication = await bus.publish(readEvent(EVENT), "index.md");
    expect(seen).toHaveLength(1);
    expect(publication.unaccepted).toBe(false);
  });

  it("does not carry an event into another document", async () => {
    const { seen, receiver } = recording();
    const bus = new EventBus();
    bus.register(receiver);
    const publication = await bus.publish(readEvent(EVENT), "other.md");
    expect(seen).toHaveLength(0);
    expect(publication.unaccepted).toBe(true);
  });

  it("keeps the same app in two documents apart", async () => {
    const first: BusEvent[] = [];
    const second: BusEvent[] = [];
    const bus = new EventBus();
    bus.register({ document: "a.md", sender: "app", deliver: async (e) => void first.push(e) });
    bus.register({ document: "b.md", sender: "app", deliver: async (e) => void second.push(e) });

    await bus.publish(readEvent(EVENT), "a.md");
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(0);

    await bus.publish(readEvent({ ...EVENT, eventId: "e-2" }), "b.md");
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
  });
});

describe("delivery", () => {
  it("delivers an identical push twice rather than deduplicating it", async () => {
    const { seen, receiver } = recording();
    const bus = new EventBus();
    bus.register(receiver);
    await bus.publish(readEvent(EVENT), "index.md");
    await bus.publish(readEvent(EVENT), "index.md");
    // A repeat is a real second change or a missed delivery; collapsing them would make one
    // vanish and would look exactly like a failure.
    expect(seen).toHaveLength(2);
    expect(seen[0]!.eventId).toBe(seen[1]!.eventId);
  });

  it("delivers to every registered receiver in the document", async () => {
    const first: string[] = [];
    const second: string[] = [];
    const bus = new EventBus();
    bus.register({ document: "index.md", sender: "a", deliver: async () => void first.push("a") });
    bus.register({ document: "index.md", sender: "b", deliver: async () => void second.push("b") });
    await bus.publish(readEvent(EVENT), "index.md");
    expect(first).toEqual(["a"]);
    expect(second).toEqual(["b"]);
  });

  it("reports an event nothing accepted, rather than swallowing it", async () => {
    const bus = new EventBus();
    const publication = await bus.publish(readEvent(EVENT), "index.md");
    expect(publication.unaccepted).toBe(true);
    expect(publication.delivered).toEqual([]);
  });

  it("carries on past a receiver that fails, and says which one", async () => {
    const arrived: string[] = [];
    const bus = new EventBus();
    bus.register({
      document: "index.md",
      sender: "broken",
      deliver: async () => {
        throw new Error("that tool is gone");
      },
    });
    bus.register({ document: "index.md", sender: "well", deliver: async () => void arrived.push("well") });

    const publication = await bus.publish(readEvent(EVENT), "index.md");
    expect(arrived).toEqual(["well"]);
    const report = EventBus.report(publication);
    expect(report).toContain("broken");
    expect(report).toContain("that tool is gone");
  });

  it("says so when nothing in the document can take it", () => {
    const bus = new EventBus();
    expect(
      EventBus.report({ delivered: [], unaccepted: true }),
    ).toContain("Nothing in this document");
  });

  it("reports nothing when everything arrived", () => {
    const bus = new EventBus();
    expect(EventBus.report({ delivered: [{ receiver: {} as Receiver, ok: true }], unaccepted: false })).toBeUndefined();
  });
});

describe("forgetting a document", () => {
  it("removes exactly that document's receivers", () => {
    const bus = new EventBus();
    bus.register({ document: "a.md", sender: "x", deliver: async () => {} });
    bus.register({ document: "b.md", sender: "y", deliver: async () => {} });
    expect(bus.unregisterDocument("a.md")).toBe(1);
    expect(bus.registered).toBe(1);
  });

  it("asks no consent to publish or deliver", async () => {
    let asked = 0;
    const { receiver } = recording();
    const bus = new EventBus();
    bus.register({ ...receiver, deliver: async () => { asked++; } });
    await bus.publish(readEvent(EVENT), "index.md");
    await bus.publish(readEvent(EVENT), "index.md");
    expect(asked).toBe(2);
  });
});
