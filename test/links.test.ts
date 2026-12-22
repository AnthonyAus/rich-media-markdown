import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Shell } from "../src/shell/shell.js";
import type { ShellDeps } from "../src/shell/shell.js";
import { simpleRenderer } from "../src/shell/renderer.js";

function make(overrides: Partial<ShellDeps> = {}) {
  const dom = new JSDOM(`<!doctype html><body><div id="app"></div></body>`, { url: "https://h.test/" });
  (globalThis as never as { window: unknown }).window = dom.window;
  (globalThis as never as { document: unknown }).document = dom.window.document;
  const root = dom.window.document.getElementById("app")!;
  const files: Record<string, string> = {
    "index.md": "# Root\n\nSee [the note](notes/one.md).\n",
    "notes/one.md": "# One\n",
  };
  const opened: string[] = [];
  const shell = new Shell({
    root,
    list: async () => Object.keys(files).map((path) => ({
      name: path, relativePath: path, isDirectory: false, isDocument: true,
    })),
    read: async (path: string) => files[path] ?? "",
    render: simpleRenderer,
    configuration: () => ({ servers: {}, mappings: {} }),
    faultsFor: async () => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    resolveLink: async (target: string) => (target.startsWith("notes/") ? target : undefined),
    ...overrides,
  });
  return { dom, shell, opened };
}

const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

describe("following a link", () => {
  it("opens the document the link names", async () => {
    const { dom, shell } = make();
    await shell.start();
    const anchor = dom.window.document.querySelector<HTMLElement>("a[data-link]");
    expect(anchor?.getAttribute("data-link")).toBe("notes/one.md");
    anchor!.click();
    await settle();
    expect(shell.currentDocument).toBe("notes/one.md");
  });

  it("says so when the link leaves the Space rather than failing quietly", async () => {
    const { dom, shell } = make({ read: async () => "# Root\n\nSee [elsewhere](https://example.test/).\n" });
    await shell.start();
    const anchor = dom.window.document.querySelector<HTMLElement>("a[data-link]");
    expect(anchor?.getAttribute("data-link")).toBe("https://example.test/");
    anchor!.click();
    await settle();
    // A link out of the Space is the person's to open, and saying nothing would look like a broken
    // link rather than a boundary.
    expect(dom.window.document.querySelector(".notice")?.textContent).toContain("outside this Space");
    // We stayed where we were: nothing was opened for a link that leaves the Space.
    expect(shell.currentDocument).toBe("index.md");
  });

  it("says so when a link is refused rather than doing nothing", async () => {
    const { dom, shell } = make({ resolveLink: async () => undefined });
    await shell.start();
    dom.window.document.querySelector<HTMLElement>("a[data-link]")!.click();
    await settle();
    expect(dom.window.document.querySelector(".notice")?.textContent).toContain("refused");
  });
});
