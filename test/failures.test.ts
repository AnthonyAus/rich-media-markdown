import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const dom = new JSDOM(`<!doctype html><html><body></body></html>`);
(globalThis as Record<string, unknown>)["document"] = dom.window.document;

import { Card } from "../src/mount/card.js";
import { FAULTS, HEIGHT_CAP_PX, HeightBudget, faultFor } from "../src/mount/failures.js";

function card() {
  const element = dom.window.document.createElement("div");
  element.className = "card";
  const source = dom.window.document.createElement("pre");
  source.className = "src";
  source.textContent = "A -> B";
  element.appendChild(source);
  return new Card({ language: "d2", meta: "", source: "A -> B" }, element);
}

describe("naming a fault", () => {
  it("says what is wrong and what to do, for each kind", () => {
    for (const fault of Object.values(FAULTS)) {
      expect(fault.message.length, `${fault.code} says nothing`).toBeGreaterThan(10);
      expect(fault.fix.length, `${fault.code} offers nothing to do`).toBeGreaterThan(10);
      // Every fault leaves the person with the source rather than a blank.
      expect(fault.fallsBackToSource, `${fault.code} takes the source away`).toBe(true);
    }
  });

  it("classifies the errors this codebase actually raises", () => {
    expect(faultFor(new Error("That app is 9 MiB, above the 5 MiB a card will mount")).code).toBe(
      "resource-too-large",
    );
    expect(faultFor(new Error("connect ECONNREFUSED 127.0.0.1:1")).code).toBe("server-unreachable");
    expect(faultFor(new Error("That server served nothing at ui://x")).code).toBe("resource-missing");
    expect(faultFor(new Error("not permitted to run")).code).toBe("consent-refused");
    expect(faultFor(new Error("No app named \"x\" is mapped to d2.")).code).toBe("app-not-mapped");
  });

  it("names an unexpected error rather than swallowing it", () => {
    const fault = faultFor(new Error("something nobody anticipated"));
    expect(fault.code).toBe("mount-failed");
    expect(fault.message).toContain("something nobody anticipated");
  });

  it("treats a harness that will not frame as not a fault of the document", () => {
    expect(FAULTS.harnessStricter.message).toContain("host");
    expect(FAULTS.harnessStricter.fix).toContain("source");
    expect(FAULTS.harnessStricter.fallsBackToSource).toBe(true);
  });
});

describe("a card reporting a fault", () => {
  it("keeps the source on screen", () => {
    const c = card();
    c.fail(FAULTS.unreachable.message, FAULTS.unreachable.fix);
    expect(c.state).toBe("failed");
    expect(c.sourceIsVisible).toBe(true);
    expect(c.element.querySelector(".card-failure")?.textContent).toContain("could not be reached");
  });

  it("leaves a block naming a vanished app as written, and says so", () => {
    const c = card();
    c.fail(FAULTS.vanishedApp.message, FAULTS.vanishedApp.fix);
    expect(c.element.textContent).toContain("no longer mapped");
    // Not quietly remapped: the block is left alone.
    expect(c.spec.meta).toBe("");
  });
});

describe("how tall a card may get", () => {
  it("takes what an app asks for, up to the cap", () => {
    const budget = new HeightBudget();
    expect(budget.take(200)).toBe(200);
    expect(budget.take(HEIGHT_CAP_PX)).toBe(HEIGHT_CAP_PX);
  });

  it("caps a card that asks for more, and scrolls inside it instead", () => {
    const budget = new HeightBudget(400);
    expect(budget.take(5000)).toBe(400);
    expect(budget.scrollsInside(5000)).toBe(true);
    expect(budget.scrollsInside(200)).toBe(false);
  });

  it("ignores a height that is not a number", () => {
    const budget = new HeightBudget();
    expect(budget.take(Number.NaN)).toBe(0);
    expect(budget.take(-5)).toBe(0);
    expect(budget.take(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it("defaults to a cap that keeps a document navigable", () => {
    expect(HEIGHT_CAP_PX).toBeGreaterThan(0);
    expect(new HeightBudget().cap).toBe(HEIGHT_CAP_PX);
  });
});
