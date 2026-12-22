import { describe, expect, it } from "vitest";
import { argumentsFor, feedabilityFor } from "../src/bus/feeding.js";
import { readEvent } from "../src/bus/event.js";

const CANDIDATE = { uri: "ui://x", server: "app" };
const EVENT = readEvent({
  eventId: "e-1",
  action: "changed",
  subject: "node-a",
  sender: "app",
  codeblock: "card-2",
});

describe("mountable is not the same as feedable", () => {
  it("calls an app with no tools mountable but not feedable, and says why", () => {
    const result = feedabilityFor(CANDIDATE, []);
    expect(result.tool).toBeUndefined();
    expect(result.reason).toContain("shown but not told");
  });

  it("does not tell the person to fix a mapping that is not the problem", () => {
    const result = feedabilityFor(CANDIDATE, []);
    expect(result.reason).not.toContain("markdown-mcp.json");
    expect(result.reason).not.toContain("mapping");
  });

  it("names the tool it registered when there is one", () => {
    const result = feedabilityFor(CANDIDATE, [{ name: "on_event" }]);
    expect(result.tool).toBe("on_event");
    expect(result.reason).toBeUndefined();
  });

  it("says so when the named tool is not there", () => {
    const result = feedabilityFor(CANDIDATE, [{ name: "other" }], "on_event");
    expect(result.tool).toBeUndefined();
    expect(result.reason).toContain("on_event");
  });
});

describe("filling a receiver's arguments", () => {
  it("sends the event's own fields by name", () => {
    const filled = argumentsFor(EVENT);
    expect(filled).toMatchObject({ eventId: "e-1", action: "changed", subject: "node-a" });
  });

  it("renames them where a mapping was declared", () => {
    const filled = argumentsFor(EVENT, { node: "subject", what: "action" });
    expect(filled).toEqual({ node: "node-a", what: "changed" });
  });

  it("sends nothing the mapping did not ask for", () => {
    const filled = argumentsFor(EVENT, { node: "subject" });
    expect(Object.keys(filled)).toEqual(["node"]);
  });

  it("drops a mapping that names a field the event does not carry", () => {
    expect(argumentsFor(EVENT, { mystery: "nowhere" })).toEqual({});
  });
});
