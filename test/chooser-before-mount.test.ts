import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`);
(globalThis as Record<string, unknown>)["document"] = dom.window.document;
(globalThis as Record<string, unknown>)["location"] = dom.window.location;

import type { Configuration } from "../src/config/config.js";
import { simpleRenderer } from "../src/shell/renderer.js";
import { Shell } from "../src/shell/shell.js";

const CONFIGURATION: Configuration = {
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

async function opened(markdown: string) {
  const app = dom.window.document.getElementById("app")!;
  app.innerHTML = "";
  let mounted = 0;
  const shell = new Shell({
    root: app,
    list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
    read: async () => markdown,
    render: simpleRenderer,
    configuration: () => CONFIGURATION,
    faultsFor: async () => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    mount: async (card) => {
      mounted++;
      card.markMounted(dom.window.document.createElement("iframe"));
    },
  });
  await shell.start();
  await shell.open("index.md");
  return { shell, mountedCount: () => mounted };
}

describe("the choice is visible before anything mounts", () => {
  it("shows the pair for a block with two candidates, and mounts neither", async () => {
    const { shell, mountedCount } = await opened(
      "# Study\n\n```d2 app=app-one\nA -> B\n```\n",
    );
    const card = shell.cards2[0]!;

    // The pair is there...
    const buttons = card.element.querySelectorAll(".chooser-pair button");
    expect(buttons).toHaveLength(2);
    expect(Array.from(buttons).map((b) => b.textContent)).toEqual(["app-one", "app-two"]);
    // ...and nothing was mounted to see it.
    expect(mountedCount()).toBe(0);
    expect(card.state).toBe("source");
    expect(card.element.querySelector("iframe")).toBeNull();
  });

  it("shows which one is chosen, from the block's own word", async () => {
    const { shell } = await opened("# S\n\n```d2 app=app-two\nA -> B\n```\n");
    const chosen = shell.cards2[0]!.element.querySelector("[data-selected]")?.textContent;
    expect(chosen).toBe("app-two");
  });

  it("collapses five candidates to one dropdown rather than a row of five", async () => {
    const wide: Configuration = {
      servers: CONFIGURATION.servers,
      mappings: {
        d2: ["a", "b", "c", "d", "e"].map((n) => ({ uri: `ui://${n}`, server: `app-${n}` })),
      },
    };
    const app = dom.window.document.getElementById("app")!;
    app.innerHTML = "";
    const shell = new Shell({
      root: app,
      list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
      read: async () => "# S\n\n```d2\nA -> B\n```\n",
      render: simpleRenderer,
      configuration: () => wide,
      faultsFor: async () => [],
      hasUnsavedEdits: () => false,
      setUnsavedEdits: () => {},
    });
    await shell.start();
    await shell.open("index.md");
    const card = shell.cards2[0]!.element;
    expect(card.querySelector("select")?.querySelectorAll("option")).toHaveLength(5);
    expect(card.querySelector(".chooser-pair")).toBeNull();
  });

  it("carries no control for one candidate, because that is not a choice", async () => {
    const single: Configuration = {
      servers: CONFIGURATION.servers,
      mappings: { d2: [{ uri: "ui://one", server: "app-one" }] },
    };
    const app = dom.window.document.getElementById("app")!;
    app.innerHTML = "";
    const shell = new Shell({
      root: app,
      list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
      read: async () => "# S\n\n```d2\nA -> B\n```\n",
      render: simpleRenderer,
      configuration: () => single,
      faultsFor: async () => [],
      hasUnsavedEdits: () => false,
      setUnsavedEdits: () => {},
    });
    await shell.start();
    await shell.open("index.md");
    const card = shell.cards2[0]!.element;
    expect(card.querySelector("select")).toBeNull();
    expect(card.querySelector(".chooser-pair")).toBeNull();
    // The count is behind the icon now; what matters here is that no control was made to choose with.
    expect(card.querySelector(".chooser-count")?.tagName).toBe("BUTTON");
    expect(card.querySelector(".chooser-option"), "one app, so nothing to choose between").toBeNull();
  });
});
