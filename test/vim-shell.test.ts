import { JSDOM } from "jsdom";
import { beforeEach, describe, expect, it } from "vitest";
import type { Configuration } from "../src/config/config.js";
import type { Fault } from "../src/config/faults.js";
import { Shell, type ShellEntry } from "../src/shell/shell.js";
import { simpleRenderer } from "../src/shell/renderer.js";

const dom = new JSDOM("<!doctype html><html><body><div id='app'></div></body></html>", {
  url: "http://localhost/",
});
(globalThis as Record<string, unknown>)["document"] = dom.window.document;
for (const name of [
  "window", "Event", "CustomEvent", "KeyboardEvent", "MouseEvent", "InputEvent",
  "FocusEvent", "DragEvent", "ClipboardEvent", "Range", "Node", "HTMLElement",
  "MutationObserver", "getComputedStyle", "Selection",
] as const) {
  const value = (dom.window as unknown as Record<string, unknown>)[name];
  if (value !== undefined) (globalThis as Record<string, unknown>)[name] = value;
}
(globalThis as Record<string, unknown>)["location"] = dom.window.location;
(globalThis as Record<string, unknown>)["history"] = dom.window.history;

const FILES: Record<string, string> = {
  "index.md": "# Root\n\nSee the notes and the root of it all.\n",
  "about.md": "# About\n\nNothing else here.\n",
};

function make(overrides: Record<string, unknown> = {}): Shell {
  const root = dom.window.document.getElementById("app")!;
  root.innerHTML = "";
  dom.window.location.hash = "";
  const deps = {
    list: async (directory: string): Promise<ShellEntry[]> => {
      const prefix = directory === "." ? "" : `${directory}/`;
      return Object.keys(FILES)
        .filter((path) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
        .map((path) => ({
          name: path.slice(prefix.length),
          relativePath: path,
          isDirectory: false,
          isDocument: /\.(md|markdown)$/.test(path),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    read: async (path: string) => {
      const text = FILES[path];
      if (text === undefined) throw new Error(`No document at ${path}`);
      return text;
    },
    render: simpleRenderer,
    configuration: (): Configuration => ({
      servers: { iso: { kind: "url", url: "http://x", allowSameOrigin: false, allowUnsafeEval: false } },
      mappings: {},
    }),
    faultsFor: async (): Promise<Fault[]> => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => undefined,
    ...overrides,
  };
  return new Shell({ root, ...(deps as object) } as ConstructorParameters<typeof Shell>[0]);
}

const key = (init: KeyboardEventInit) => {
  const event = new dom.window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  dom.window.document.dispatchEvent(event);
};

const chord = () => key({ key: "/", metaKey: true });
const press = (...keys: string[]) => {
  for (const k of keys) key({ key: k });
};
const settle = async (times = 8): Promise<void> => {
  for (let i = 0; i < times; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

const bar = () => dom.window.document.querySelector<HTMLElement>(".vim-bar");
const field = () => dom.window.document.querySelector<HTMLInputElement>(".vim-field");
const banner = () => dom.window.document.querySelector<HTMLElement>(".vim-banner");

describe("the vim-entry bar", () => {
  let shell: Shell;

  beforeEach(async () => {
    // A shell left standing would still hear chords: retire it before the next is built.
    shell?.dispose();
    shell = make();
    await shell.start();
    await shell.open("index.md");
    await settle();
  });

  it("rises on the chord, labelled, holding the keyboard", () => {
    chord();
    expect(bar()).not.toBeNull();
    expect(bar()!.hidden).toBe(false);
    expect(field()!.value).toBe("VIM");
    expect(dom.window.document.activeElement).toBe(field());
  });

  it("comes down on Escape and returns focus to where it stood", () => {
    const held = dom.window.document.querySelector<HTMLElement>('[data-role="config"]')!;
    held.focus();
    chord();
    expect(bar()!.hidden).toBe(false);
    key({ key: "Escape" });
    expect(bar()!.hidden).toBe(true);
    expect(dom.window.document.activeElement).toBe(held);
  });

  it("joins the bar's inventory only while it stands", () => {
    expect(shell.commandBarContents()).toHaveLength(8);
    chord();
    const contents = shell.commandBarContents();
    expect(contents).toHaveLength(10);
    expect(contents.slice(-2)).toEqual(["vim-prev", "vim-next"]);
    key({ key: "Escape" });
    expect(shell.commandBarContents()).toHaveLength(8);
  });

  it("starts each fresh entry from VIM, not from half a thought", () => {
    chord();
    press("/");
    expect(field()!.value).toContain("/");
    key({ key: "Escape" });
    chord();
    expect(field()!.value).toBe("VIM");
  });

  it("searches the document being read and counts the matches", async () => {
    chord();
    press("/", "R", "o", "o", "t", "Enter");
    expect(banner()!.textContent).toMatch(/1 of 1|of 1/);
    // The bar keeps the command it answered; the count stands below it, never over the field.
    expect(field()!.value).toBe("/Root");
    expect(banner()!.hidden).toBe(false);
    expect(dom.window.document.querySelectorAll("mark.vim-match").length).toBeGreaterThanOrEqual(1);
  });

  it("takes every mark down when the mode comes down", () => {
    chord();
    press("/", "o", "Enter");
    const stood = dom.window.document.querySelectorAll("mark.vim-match").length;
    expect(stood).toBeGreaterThan(0);
    key({ key: "Escape" });
    expect(dom.window.document.querySelectorAll("mark.vim-match")).toHaveLength(0);
  });

  it("travels the matches by key and by the bar's own icons", async () => {
    chord();
    press("/", "o", "Enter");
    expect(banner()!.textContent).toMatch(/1 of/);
    press("n");
    expect(banner()!.textContent).toMatch(/2 of/);
    const next = dom.window.document.querySelector<HTMLElement>(".vim-next")!;
    next.click();
    expect(banner()!.textContent).toMatch(/3 of/);
  });

  it("keeps the command it answered in the bar while travel comes and goes", () => {
    chord();
    press("/", "o", "Enter");
    expect(field()!.value).toBe("/o");
    // Travel speaks over the command without evicting it…
    press("n");
    expect(field()!.value).toBe("/o");
    expect(banner()!.textContent).toMatch(/of/);
    // …while any other key begins a new thought and the old one steps aside.
    press("j");
    expect(field()!.value).toBe("VIM");
  });

  it("walks the bright mark with the count as matches are travelled", () => {
    chord();
    press("/", "o", "Enter");
    const marks = dom.window.document.querySelectorAll("mark.vim-match");
    const bright = () => dom.window.document.querySelectorAll("mark.vim-match-active").length;
    expect(marks.length).toBeGreaterThanOrEqual(2);
    expect(bright()).toBe(1);
    const first = dom.window.document.querySelector("mark.vim-match")!;
    press("n");
    expect(bright()).toBe(1);
    // The brightness stands on another mark now: one move, one different spot.
    expect(dom.window.document.querySelector("mark.vim-match-active")).not.toBe(first);
  });

  it("says so when a match does not stand there", () => {
    chord();
    press("/", "z", "z", "z", "Enter");
    expect(banner()!.textContent).toMatch(/no such match/);
  });

  it("toggles the contents with :toc and refuses what it does not know", () => {
    chord();
    press(":", "t", "o", "c", "Enter");
    const panel = dom.window.document.querySelector<HTMLElement>(".toc-panel")!;
    expect(panel.hidden).toBe(false);
    // Toggling was never the whole act: the panel has to hold the document's headings, or it opens
    // on nothing and the chord looks like it did nothing at all.
    expect([...panel.querySelectorAll(".toc-entry")].map((entry) => entry.textContent)).toEqual(["Root"]);
    press(":", "b", "o", "g", "u", "s", "Enter");
    expect(banner()!.textContent).toMatch(/not known/);
  });

  it("refuses to change a document while it is only being read", () => {
    chord();
    press("y", "s", "i", "w", "x");
    expect(banner()!.textContent).toMatch(/Edit/);
    // Substitutions refuse the same way, carrying the same reason.
    press(":", "%", "s", "/", "a", "/", "b", "/", "g", "Enter");
    expect(banner()!.textContent).toMatch(/Edit/);
  });

  it("leaves the mode when another document is opened", async () => {
    chord();
    expect(bar()!.hidden).toBe(false);
    await shell.open("about.md");
    await settle();
    expect(bar()!.hidden).toBe(true);
  });
});
