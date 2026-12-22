import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`);
(globalThis as Record<string, unknown>)["document"] = dom.window.document;
(globalThis as Record<string, unknown>)["location"] = dom.window.location;

import type { Configuration } from "../src/config/config.js";
import type { ObserverFactory } from "../src/mount/mounter.js";
import type { Card } from "../src/mount/card.js";
import { simpleRenderer } from "../src/shell/renderer.js";
import { Shell } from "../src/shell/shell.js";

const MAPPED: Configuration = {
  servers: {
    "isometric-diagram": {
      kind: "command",
      command: "isometric",
      args: [],
      env: {},
      cwd: undefined,
    },
  },
  mappings: { d2: [{ uri: "ui://d23d/isometric-scene", server: "isometric-diagram" }] },
};

const FILES: Record<string, string> = {
  "index.md": "# Root\n\n```d2 app=isometric-diagram\nA -> B\n```\n",
  "other.md": "# Other\n\n```mermaid app=flow\nX --> Y\n```\n",
};

function fakeObserver() {
  let callback: ((entry: { target: HTMLElement; isIntersecting: boolean }) => void) | undefined;
  const factory: ObserverFactory & { intersect(target: HTMLElement): void } = (onIntersect) => {
    callback = onIntersect;
    return { observe: () => {}, disconnect: () => {} };
  };
  factory.intersect = (target) => callback?.({ target, isIntersecting: true });
  return factory;
}

function make(overrides: Partial<ConstructorParameters<typeof Shell>[0]> = {}) {
  const observer = fakeObserver();
  const asked: string[] = [];
  const torn: string[] = [];
  const app = dom.window.document.getElementById("app")!;
  app.innerHTML = "";
  const shell = new Shell({
    root: app,
    list: async () =>
      Object.keys(FILES).map((name) => ({
        name,
        relativePath: name,
        isDirectory: false,
        isDocument: true,
      })),
    read: async (p) => FILES[p] ?? "",
    render: simpleRenderer,
    configuration: () => MAPPED,
    faultsFor: async (language) =>
      MAPPED.mappings[language] === undefined
        ? [
            {
              code: "no-candidates",
              message: `No app is mapped to ${language}.`,
              fix: "Add a mapping.",
              languages: [language],
            },
          ]
        : [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    consent: async (server) => {
      asked.push(server);
      return true;
    },
    teardownCard: (card: Card) => torn.push(card.spec.language),
    observe: observer,
    ...overrides,
  });
  return { shell, observer, asked, torn };
}

describe("cards in a document", () => {
  it("builds a card per codeblock and shows its source", async () => {
    const { shell } = make();
    await shell.start();
    await shell.open("index.md");
    expect(shell.cards2).toHaveLength(1);
    expect(shell.cards2[0]?.spec.language).toBe("d2");
    expect(shell.cards2[0]?.spec.source).toContain("A -> B");
  });

  it("mounts nothing until the card comes into view", async () => {
    const { shell } = make();
    await shell.start();
    await shell.open("index.md");
    expect(shell.cards2[0]?.state).toBe("source");
  });

  it("asks consent once per server, not once per card", async () => {
    const { shell, observer, asked } = make();
    await shell.start();
    await shell.open("index.md");
    observer.intersect(shell.cards2[0]!.element);
    await new Promise((r) => setTimeout(r, 5));
    expect(asked).toEqual(["isometric-diagram"]);
    expect(shell.timesConsentAsked).toBe(1);
  });

  it("says plainly that nothing can be mounted yet, rather than showing an empty frame", async () => {
    const { shell, observer } = make();
    await shell.start();
    await shell.open("index.md");
    observer.intersect(shell.cards2[0]!.element);
    await new Promise((r) => setTimeout(r, 5));
    expect(shell.cards2[0]?.state).toBe("failed");
    const note = shell.cards2[0]?.element.querySelector(".card-failure")?.textContent ?? "";
    expect(note).toContain("No app can be mounted yet");
    // The source is still there.
    expect(shell.cards2[0]?.sourceIsVisible).toBe(true);
  });

  it("tears a card down when the document goes, and tells it first", async () => {
    // With a mount that works, so the card is really mounted and really has something to tell.
    const { shell, observer, torn } = make({
      mount: async (card: Card) => {
        card.markMounted(dom.window.document.createElement("iframe"));
      },
    });
    await shell.start();
    await shell.open("index.md");
    observer.intersect(shell.cards2[0]!.element);
    await new Promise((r) => setTimeout(r, 5));
    expect(torn).toEqual([]);

    await shell.open("other.md");
    expect(torn).toEqual(["d2"]);
  });

  it("leaves an unmapped block alone and says what to do", async () => {
    const { shell } = make();
    await shell.start();
    await shell.open("other.md");
    expect(shell.cards2).toHaveLength(1);
    expect(shell.cards2[0]?.element.dataset["unmapped"]).toBe("true");
    expect(shell.cards2[0]?.element.querySelector(".unmapped")?.textContent).toContain("Add a mapping");
  });
});
