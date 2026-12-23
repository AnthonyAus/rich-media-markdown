/**
 * Where a View opens: what the person asked for comes before what the Space happens to order.
 */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Shell } from "../src/shell/shell.js";
import type { ShellDeps } from "../src/shell/shell.js";
import { simpleRenderer } from "../src/shell/renderer.js";

function make(url: string, overrides: Partial<ShellDeps> = {}) {
  const dom = new JSDOM(`<!doctype html><body><div id="app"></div></body>`, { url });
  (globalThis as never as { window: unknown }).window = dom.window;
  (globalThis as never as { document: unknown }).document = dom.window.document;
  // The hash lives on the location, and a View reading where it is must find the fake one too.
  (globalThis as never as { location: unknown }).location = dom.window.location;
  for (const name of [
    "window", "Event", "CustomEvent", "KeyboardEvent", "MouseEvent", "InputEvent", "FocusEvent",
    "DragEvent", "ClipboardEvent", "Range", "Node", "HTMLElement", "MutationObserver",
    "getComputedStyle", "Selection",
  ] as const) {
    const value = (dom.window as unknown as Record<string, unknown>)[name];
    if (value !== undefined) (globalThis as Record<string, unknown>)[name] = value;
  }
  const root = dom.window.document.getElementById("app")!;
  const shell = new Shell({
    root,
    list: async () => [
      { name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true },
      { name: "about.md", relativePath: "about.md", isDirectory: false, isDocument: true },
    ],
    read: async (relativePath: string) => `# ${relativePath}\n`,
    render: simpleRenderer,
    configuration: () => ({ servers: {}, mappings: {} }),
    faultsFor: async () => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    ...overrides,
  });
  return { shell, root };
}

describe("where the View opens", () => {
  it("opens the document the Space orders first when nothing else was asked for", async () => {
    const { shell } = make("https://h.test/");
    await shell.start();
    expect(shell.currentDocument).toBe("index.md");
  });

  it("opens the document the mount named when the host carried the call's arguments", async () => {
    const { shell } = make("https://h.test/", {
      initialDocument: async () => "system/TTRPG/Technoir/index.md",
    });
    await shell.start();
    expect(shell.currentDocument).toBe("system/TTRPG/Technoir/index.md");
  });

  it("yields to the hash when the person navigated somewhere deeper already", async () => {
    const { shell } = make("https://h.test/#/system/TTRPG/Technoir/about.md", {
      initialDocument: async () => "system/TTRPG/Technoir/index.md",
    });
    await shell.start();
    expect(shell.currentDocument).toBe("system/TTRPG/Technoir/about.md");
  });
});
