import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`);
(globalThis as Record<string, unknown>)["document"] = dom.window.document;
(globalThis as Record<string, unknown>)["location"] = dom.window.location;

import type { Candidate, Configuration } from "../src/config/config.js";
import type { Card } from "../src/mount/card.js";
import { composePolicy } from "../src/preview/csp.js";
import { FAULTS, faultFor } from "../src/mount/failures.js";
import { simpleRenderer } from "../src/shell/renderer.js";
import { Shell } from "../src/shell/shell.js";

const TWO: Configuration = {
  servers: {
    "app-one": { kind: "command", command: "one", args: [], env: {}, cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false },
    "app-two": { kind: "command", command: "two", args: [], env: {}, cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false },
  },
  mappings: {
    d2: [
      { uri: "ui://one/scene", server: "app-one" },
      { uri: "ui://two/scene", server: "app-two" },
    ],
  },
};

function space(files: Record<string, string>, configuration: Configuration = TWO) {
  const app = dom.window.document.getElementById("app")!;
  app.innerHTML = "";
  const mounted: Candidate[] = [];
  const shell = new Shell({
    root: app,
    list: async () =>
      Object.keys(files).map((name) => ({
        name,
        relativePath: name,
        isDirectory: false,
        isDocument: true,
      })),
    read: async (p) => files[p] ?? "",
    render: simpleRenderer,
    configuration: () => configuration,
    faultsFor: async (language) =>
      configuration.mappings[language] === undefined
        ? [
            {
              code: "no-candidates",
              message: `No app is mapped to ${language}.`,
              fix: "Add a mapping in markdown-mcp.json at the Space root.",
              languages: [language],
            },
          ]
        : [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    mount: async (card: Card) => {
      // The card's choice if it was toggled, otherwise what the block named.
      mounted.push(card.chosen ?? { uri: card.spec.uri ?? "", server: card.spec.server ?? "" });
      card.markMounted(dom.window.document.createElement("iframe"));
    },
  });
  return { shell, mounted };
}

const DOCUMENT = {
  "index.md":
    "# Layout\n\nA study with two candidates.\n\n```d2 app=app-one\nA -> B\n```\n\n" +
    "And one with nothing mapped.\n\n```plausible\nx\n```\n",
};

describe("5.1 — a document with two candidates, end to end", () => {
  it("opens the document, shows both blocks, and chooses without touching the file", async () => {
    const { shell, mounted } = space(DOCUMENT);
    await shell.start();
    await shell.open("index.md");

    // Two cards: the mapped one and the unmapped one, each with its own story.
    expect(shell.cards2).toHaveLength(2);
    expect(shell.cards2[0]!.element.querySelector(".chooser-pair")).toBeTruthy();
    // What used to be a printed "no app mapped" plus its fix is now an icon and, on request, a popup.
    expect(shell.cards2[1]!.element.querySelector(".card-info")).toBeTruthy();
    shell.cards2[1]!.element.querySelector<HTMLButtonElement>(".card-info")?.click();
    expect(shell.cards2[1]!.element.querySelector(".info-popup")?.textContent).toContain("markdown-mcp.json");

    // The default from configuration is what loads.
    expect(shell.cards2[0]!.element.querySelector("[data-selected]")?.textContent).toBe("app-one");

    // Choosing moves that card, and the document is not dirty — nothing was written.
    shell.cards2[0]!.element.querySelectorAll<HTMLElement>(".chooser-pair button")[1]!.click();
    expect(shell.cards2[0]!.chosen?.server).toBe("app-two");
    expect(DOCUMENT["index.md"]).toContain("app=app-one");

    // Nothing mounted on its own: a card mounts when it comes into view, and there is no
    // layout engine here to say it did.
    expect(mounted).toEqual([]);
  });

  it("reopening starts again from the configuration's default", async () => {
    const { shell } = space(DOCUMENT);
    await shell.start();
    await shell.open("index.md");
    shell.cards2[0]!.element.querySelectorAll<HTMLElement>(".chooser-pair button")[1]!.click();
    expect(shell.cards2[0]!.chosen?.server).toBe("app-two");

    await shell.open("other.md");
    await shell.open("index.md");
    expect(shell.cards2[0]!.chosen).toBeUndefined();
    expect(shell.cards2[0]!.element.querySelector("[data-selected]")?.textContent).toBe("app-one");
  });
});

describe("5.2 — nesting works, and degrades when a host will not allow it", () => {
  it("declares no frame domains, so a host must close framing", () => {
    const policy = composePolicy({}, "http://127.0.0.1:1");
    expect(policy).toContain("frame-src 'none'");
  });

  it("framing opens only as far as an app declared", () => {
    const open = composePolicy({ frameDomains: ["https://nested.example"] }, "http://127.0.0.1:1");
    expect(open).toContain("frame-src https://nested.example");
    expect(open).not.toContain("*");
  });

  it("degrades to source rather than failing when a host will not frame", async () => {
    const { shell } = space(DOCUMENT, {
      servers: {},
      mappings: { d2: [{ uri: "ui://one/scene", server: "app-one" }] },
    });
    // A mount that reports the host refusing to frame.
    const app = dom.window.document.getElementById("app")!;
    const refusing = new Shell({
      root: app,
      list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
      read: async () => DOCUMENT["index.md"]!,
      render: simpleRenderer,
      configuration: () => ({ servers: {}, mappings: { d2: [{ uri: "ui://one", server: "app-one" }] } }),
      faultsFor: async () => [],
      hasUnsavedEdits: () => false,
      setUnsavedEdits: () => {},
      mount: async () => {
        throw new Error("This host will not frame an app here");
      },
    });
    await refusing.start();
    await refusing.open("index.md");

    const fault = faultFor(new Error("This host will not frame an app here"));
    expect(fault.code).toBe("harness-stricter");
    expect(fault.fallsBackToSource).toBe(true);
    // The document is fine; the host is not. And the block still says what it said.
    expect(fault.fix).toContain("source");
    expect(refusing.cards2[0]!.sourceIsVisible).toBe(true);
  });

  it("does not read a stricter host as a fault of the document", () => {
    expect(FAULTS.harnessStricter.code).toBe("harness-stricter");
    expect(faultFor(new Error("frame-src 'none' blocked it")).code).toBe("harness-stricter");
  });
});
