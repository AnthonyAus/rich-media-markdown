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
      cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false,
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

  it("gives every card's slot back when the pane is put under something else", async () => {
    // A card holds a preview slot while its grant lives, and the slot comes back only on teardown.
    // Replacing the pane without tearing down spent a slot per card with no frame left to release
    // it: the diagrams drew in View, and pressing Edit answered with "N cards are already mounted"
    // — the count being the ghost of the scene it had just replaced.
    const { shell, observer, torn } = make({ mount: async () => undefined });
    await shell.start();
    await shell.open("index.md");
    observer.intersect(shell.cards2[0]!.element);
    await new Promise((r) => setTimeout(r, 5));
    expect(torn, "nothing given up while it stands on screen").toEqual([]);

    shell.setMode("edit");
    await new Promise((r) => setTimeout(r, 5));
    expect(torn.length).toBeGreaterThan(0);

    shell.setMode("view");
    await new Promise((r) => setTimeout(r, 5));
    expect(torn, "one release per card, not one per crossing of the pane").toHaveLength(torn.length);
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

  it("leaves an unmapped block alone, saying what to do only when asked", async () => {
    const { shell } = make();
    await shell.start();
    await shell.open("other.md");
    expect(shell.cards2).toHaveLength(1);
    expect(shell.cards2[0]?.element.dataset["unmapped"]).toBe("true");
    // The file's own text gains nothing: what used to be a paragraph here is now behind the icon.
    expect(shell.cards2[0]?.element.querySelector(".src")?.textContent ?? "", "the block keeps its own bytes").toContain("X --> Y");
    expect(shell.cards2[0]?.sourceIsVisible, "and nothing was written into them").toBe(true);
    expect(shell.cards2[0]?.element.querySelector(".info-popup"), "and nothing is offered unasked").toBeNull();
    shell.cards2[0]!.element.querySelector<HTMLButtonElement>(".card-info")?.click();
    expect(shell.cards2[0]!.element.querySelector(".info-popup p")?.textContent).toContain("Add a mapping");
  });
});

describe("the chooser in a document", () => {
  const TWO_CANDIDATES: Configuration = {
    servers: {
      "isometric-diagram": { kind: "command", command: "iso", args: [], env: {}, cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false },
      "other-app": { kind: "command", command: "other", args: [], env: {}, cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false },
    },
    mappings: {
      d2: [
        { uri: "ui://one", server: "isometric-diagram" },
        { uri: "ui://two", server: "other-app" },
      ],
    },
  };

  const FILES_TWO: Record<string, string> = {
    "index.md": "# Root\n\n```d2 app=isometric-diagram\nA -> B\n```\n",
  };

  function twoCandidateShell() {
    const app = dom.window.document.getElementById("app")!;
    app.innerHTML = "";
    let dirty = false;
    const shell = new Shell({
      root: app,
      list: async () =>
        Object.keys(FILES_TWO).map((name) => ({
          name,
          relativePath: name,
          isDirectory: false,
          isDocument: true,
        })),
      read: async (p) => FILES_TWO[p] ?? "",
      render: simpleRenderer,
      configuration: () => TWO_CANDIDATES,
      faultsFor: async () => [],
      hasUnsavedEdits: () => dirty,
      setUnsavedEdits: (value: boolean) => {
        dirty = value;
      },
    });
    return { shell, isDirty: () => dirty };
  }

  it("shows the control before anything mounts", async () => {
    const { shell } = twoCandidateShell();
    await shell.start();
    await shell.open("index.md");
    const element = shell.cards2[0]!.element;
    expect(element.querySelector(".chooser-pair")).toBeTruthy();
    expect(element.querySelector(".chooser-pair button")).toBeTruthy();
    expect(element.querySelector("iframe")).toBeNull();
  });

  it("changes the card without marking the document dirty", async () => {
    const { shell, isDirty } = twoCandidateShell();
    await shell.start();
    await shell.open("index.md");
    expect(isDirty()).toBe(false);

    const buttons = shell.cards2[0]!.element.querySelectorAll<HTMLElement>(".chooser-pair button");
    buttons[1]!.click();

    // A choice is not a change to the document, so the document is not dirty — marking it
    // would be a promise the save cannot keep.
    expect(isDirty()).toBe(false);
    expect(shell.choicesByCard.find((c) => c.chosen)?.chosen?.server).toBe("other-app");
    expect(FILES_TWO["index.md"]).toContain("app=isometric-diagram");
  });

  it("leaves a second block of the same language on its own default", async () => {
    const app = dom.window.document.getElementById("app")!;
    app.innerHTML = "";
    const two = new Shell({
      root: app,
      list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
      read: async () =>
        "# R\n\n```d2 app=isometric-diagram\nA -> B\n```\n\n```d2 app=isometric-diagram\nC -> D\n```\n",
      render: simpleRenderer,
      configuration: () => TWO_CANDIDATES,
      faultsFor: async () => [],
      hasUnsavedEdits: () => false,
      setUnsavedEdits: () => {},
    });
    await two.start();
    await two.open("index.md");
    expect(two.cards2).toHaveLength(2);

    two.cards2[0]!.element.querySelectorAll<HTMLElement>(".chooser-pair button")[1]!.click();

    // The toggle is about one fence: the other is untouched, and nothing else changed.
    expect(two.cards2[0]!.chosen?.server).toBe("other-app");
    expect(two.cards2[1]!.chosen).toBeUndefined();
    expect(two.cards2[1]!.element.querySelector("[data-selected]")?.textContent).toBe(
      "isometric-diagram",
    );
  });

  it("loads the configuration's default, and moves only that card", async () => {
    const { shell } = twoCandidateShell();
    await shell.start();
    await shell.open("index.md");
    // The default is what loads; nothing was written to make it so.
    expect(shell.cards2[0]!.element.querySelector("[data-selected]")?.textContent).toBe(
      "isometric-diagram",
    );
    shell.cards2[0]!.element.querySelectorAll<HTMLElement>(".chooser-pair button")[1]!.click();
    expect(shell.cards2[0]!.element.querySelector("[data-selected]")?.textContent).toBe("other-app");
    // Reopening starts again from the default: a choice does not travel.
    await shell.open("index.md");
    expect(shell.cards2[0]!.element.querySelector("[data-selected]")?.textContent).toBe(
      "isometric-diagram",
    );
  });

  it("holds what to do behind an icon when nothing is mapped, rather than printing it", async () => {
    const app = dom.window.document.getElementById("app")!;
    app.innerHTML = "";
    const shell = new Shell({
      root: app,
      list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
      read: async () => "# R\n\n```plausible\nx\n```\n",
      render: simpleRenderer,
      configuration: () => TWO_CANDIDATES,
      faultsFor: async (language) => [
        {
          code: "no-candidates",
          message: `No app is mapped to ${language}.`,
          fix: "Add a mapping in markdown-mcp.json at the Space root.",
          languages: [language],
        },
      ],
      hasUnsavedEdits: () => false,
      setUnsavedEdits: () => {},
    });
    await shell.start();
    await shell.open("index.md");
    const element = shell.cards2[0]!.element;
    expect(element.querySelector(".card-info"), "one icon rather than two printed sentences").not.toBeNull();
    expect(element.querySelector(".card-chooser")?.textContent ?? "", "with no sentence printed beside it").not.toContain("Add a mapping");
  });
});
