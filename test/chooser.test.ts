import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`);
(globalThis as Record<string, unknown>)["document"] = dom.window.document;

import { drawChooser } from "../src/shell/chooser.js";
import type { Candidate } from "../src/config/config.js";

function card() {
  const element = dom.window.document.createElement("div");
  element.className = "card";
  const source = dom.window.document.createElement("pre");
  source.className = "src";
  source.textContent = "A -> B";
  element.appendChild(source);
  dom.window.document.getElementById("app")!.appendChild(element);
  return element;
}

const TWO: Candidate[] = [
  { uri: "ui://one", server: "isometric" },
  { uri: "ui://two", server: "openflowkit" },
];
const THREE: Candidate[] = [...TWO, { uri: "ui://three", server: "third" }];
const ONE: Candidate[] = [{ uri: "ui://only", server: "only" }];

const chosenFrom = (element: HTMLElement) =>
  Array.from(element.querySelectorAll<HTMLElement>("[data-selected]")).map((n) => n.dataset["server"]);

describe("the chooser", () => {
  it("sits in the card's bar, beside the language, before anything mounts", () => {
    const element = card();
    const chooser = drawChooser({ card: element, language: "d2", candidates: TWO, chosen: TWO[0], onChoose: () => {} });
    expect(element.querySelector(".card-bar")).toBeTruthy();
    expect(chooser.element.parentElement).toBe(element.querySelector(".card-bar"));
    // Present before mounting: the card has no frame in it.
    expect(element.querySelector("iframe")).toBeNull();
  });

  it("shows two candidates as a pair", () => {
    const element = card();
    drawChooser({ card: element, language: "d2", candidates: TWO, chosen: TWO[0], onChoose: () => {} });
    const buttons = element.querySelectorAll(".chooser-pair button");
    expect(buttons).toHaveLength(2);
    expect(Array.from(buttons).map((b) => b.textContent)).toEqual(["isometric", "openflowkit"]);
  });

  it("collapses more than two into one dropdown", () => {
    const element = card();
    drawChooser({ card: element, language: "d2", candidates: THREE, chosen: TWO[0], onChoose: () => {} });
    const select = element.querySelector("select");
    expect(select).toBeTruthy();
    expect(element.querySelectorAll(".chooser-pair button")).toHaveLength(0);
    expect(select!.querySelectorAll("option")).toHaveLength(3);
    expect((select as unknown as HTMLSelectElement).selectedOptions[0]?.textContent).toBe("isometric");
  });

  it("carries no control for a single candidate, and says how many there are", () => {
    const element = card();
    drawChooser({ card: element, language: "mermaid", candidates: ONE, chosen: ONE[0], onChoose: () => {} });
    expect(element.querySelector(".chooser-pair")).toBeNull();
    expect(element.querySelector("select")).toBeNull();
    expect(element.querySelector(".chooser-count")?.textContent).toBe("1 candidate");
  });

  it("marks the one chosen, and moves the mark when another is picked", () => {
    const element = card();
    const picked: Candidate[] = [];
    drawChooser({
      card: element,
      language: "d2",
      candidates: TWO,
      chosen: TWO[0],
      onChoose: (c) => picked.push(c),
    });
    expect(chosenFrom(element)).toEqual(["isometric"]);
    element.querySelectorAll<HTMLElement>(".chooser-pair button")[1]!.click();
    expect(chosenFrom(element)).toEqual(["openflowkit"]);
    expect(picked.map((c) => c.server)).toEqual(["openflowkit"]);
  });

  it("writes the choice as a bare key=value token, which the parser keeps", () => {
    const element = card();
    const chooser = drawChooser({
      card: element,
      language: "d2",
      candidates: TWO,
      chosen: TWO[1],
      onChoose: () => {},
    });
    // T13's finding: the info string after the language survives, so this is where it goes.
    expect(chooser.token).toBe("app=openflowkit");
    // One `key=value`, no whitespace: a token the info string can carry and our parser keeps.
    expect(chooser.token.match(/=/)).toHaveLength(1);
    expect(chooser.token).not.toMatch(/\s/);
  });

  it("says when nothing is mapped, and names the fix", () => {
    const element = card();
    const chooser = drawChooser({
      card: element,
      language: "d2",
      candidates: [],
      chosen: undefined,
      onChoose: () => {},
    });
    expect(element.dataset["unmapped"]).toBe("true");
    expect(element.querySelector(".chooser-none")?.textContent).toBe("no app mapped");
    expect(element.querySelector(".chooser-fix")?.textContent).toContain("markdown-mcp.json");
    expect(chooser.token).toBe("");
  });

  it("writes nothing when there is nothing to choose between", () => {
    const element = card();
    expect(
      drawChooser({ card: element, language: "d2", candidates: ONE, chosen: ONE[0], onChoose: () => {} }).token,
    ).toBe("");
  });
});
