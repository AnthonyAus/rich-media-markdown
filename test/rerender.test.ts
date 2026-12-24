import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`);
(globalThis as Record<string, unknown>)["document"] = dom.window.document;
(globalThis as Record<string, unknown>)["location"] = dom.window.location;

import type { Configuration } from "../src/config/config.js";
import { simpleRenderer } from "../src/shell/renderer.js";
import { Shell } from "../src/shell/shell.js";

const CONFIGURATION: Configuration = {
  servers: { app: { kind: "command", command: "a", args: [], env: {}, cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false } },
  mappings: { d2: [{ uri: "ui://x", server: "app" }] },
};

async function opened(initial: string) {
  const app = dom.window.document.getElementById("app")!;
  app.innerHTML = "";
  let renders = 0;
  const shell = new Shell({
    root: app,
    list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
    read: async () => initial,
    render: (markdown: string) => {
      renders++;
      return simpleRenderer(markdown);
    },
    configuration: () => CONFIGURATION,
    faultsFor: async () => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
  });
  await shell.start();
  await shell.open("index.md");
  return { shell, renders: () => renders };
}

describe("cards re-render when the source changes", () => {
  it("in view mode, so a diagram does not outlive its block", async () => {
    const { shell, renders } = await opened("# Title\n\n```d2\nA -> B\n```\n");
    const before = renders();

    const reRendered = shell.sourceChanged("# Title\n\n```d2\nA -> C\n```\n");
    // The cards are rebuilt asynchronously; the re-render itself is not.
    await new Promise((r) => setTimeout(r, 5));

    expect(reRendered).toBe(true);
    expect(renders()).toBe(before + 1);
    expect(shell.cards2[0]!.spec.source).toContain("A -> C");
  });

  it("not on every keystroke in edit mode", async () => {
    const { shell, renders } = await opened("# Title\n\n```d2\nA -> B\n```\n");
    shell.setMode("edit");
    const before = renders();

    for (const text of [
      "# Titl\n\n```d2\nA -> B\n```\n",
      "# Tit\n\n```d2\nA -> B\n```\n",
      "# Ti\n\n```d2\nA -> B\n```\n",
    ]) {
      expect(shell.sourceChanged(text)).toBe(false);
    }
    // Three keystrokes, no re-renders: an app torn down mid-word reads as the document
    // fighting back.
    expect(renders()).toBe(before);
    expect(shell.currentMode).toBe("edit");
  });

  it("renders again once the person goes back to viewing", async () => {
    const { shell, renders } = await opened("# Title\n\n```d2\nA -> B\n```\n");
    shell.setMode("edit");
    const before = renders();
    shell.sourceChanged("# Title\n\n```d2\nA -> C\n```\n");
    expect(renders()).toBe(before);

    shell.setMode("view");
    shell.sourceChanged("# Title\n\n```d2\nA -> C\n```\n");
    await new Promise((r) => setTimeout(r, 5));
    expect(renders()).toBe(before + 1);
    expect(shell.cards2[0]!.spec.source).toContain("A -> C");
  });
});
