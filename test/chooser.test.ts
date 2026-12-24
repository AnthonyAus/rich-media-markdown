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

  it("carries no control for a single candidate, whose name waits behind an icon", () => {
    const element = card();
    drawChooser({ card: element, language: "mermaid", candidates: ONE, chosen: ONE[0], onChoose: () => {} });
    expect(element.querySelector(".chooser-pair")).toBeNull();
    expect(element.querySelector("select")).toBeNull();
    // How many apps are mapped is information rather than a choice, so it waits behind an icon.
    const apps = element.querySelector<HTMLButtonElement>(".card-info.chooser-count");
    expect(apps?.getAttribute("aria-label")).toBe("Which apps are mapped to mermaid");
    expect(element.querySelector(".chooser-option"), "and one app offers nothing to choose").toBeNull();
    apps?.click();
    // Which app is in use is marked by the stylesheet rather than written into the name, which said it twice.
    expect(element.querySelector(".chooser-popup li")?.textContent, "named once, not twice").toBe(ONE[0]!.server);
    expect(element.querySelector('.chooser-popup li[data-in-use="true"]')).not.toBeNull();
    element.querySelector<HTMLButtonElement>(".info-close")?.click();
    expect(element.querySelector(".chooser-popup"), "closed by the ✕").toBeNull();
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

  it("shows the default as chosen when nothing has been picked", () => {
    const element = card();
    drawChooser({ card: element, language: "d2", candidates: TWO, chosen: TWO[0], onChoose: () => {} });
    // The configuration's default is what loads; nothing is written to make it so.
    expect(chosenFrom(element)).toEqual(["isometric"]);
  });

  it("says when nothing is mapped, and names the fix", () => {
    const element = card();
    drawChooser({
      card: element,
      language: "d2",
      candidates: [],
      chosen: undefined,
      onChoose: () => {},
      noAppsWhy: "No app is mapped to d2.",
      noAppsFix: "Add a mapping for it in markdown-mcp.json at the Space root.",
    });
    expect(element.dataset["unmapped"]).toBe("true");
    // Nothing is said among the block's own lines any more: the reason waits behind an icon.
    expect(element.textContent, "the bar carries no printed sentence").not.toContain("Add a mapping");
    const icon = element.querySelector<HTMLButtonElement>(".card-info");
    expect(icon?.getAttribute("aria-label"), "and the icon says which language it is about").toBe("Why d2 has no app mapped");
    expect(element.querySelector(".info-popup"), "nothing is open until it is asked for").toBeNull();

    icon?.click();
    const popup = element.querySelector(".info-popup");
    expect(popup?.querySelector("strong")?.textContent).toContain("No app is mapped to d2.");
    expect(popup?.querySelector("p")?.textContent).toContain("markdown-mcp.json");
    expect(icon?.getAttribute("aria-expanded"), "so the control admits the popup belongs to it").toBe("true");

    popup?.querySelector<HTMLButtonElement>(".info-close")?.click();
    expect(element.querySelector(".info-popup"), "and the ✕ takes it away again").toBeNull();
    expect(icon?.getAttribute("aria-expanded")).toBe("false");
  });

  it("marks the chosen one when the block named it", () => {
    const element = card();
    drawChooser({ card: element, language: "d2", candidates: TWO, chosen: TWO[1], onChoose: () => {} });
    expect(chosenFrom(element)).toEqual(["openflowkit"]);
  });
});
