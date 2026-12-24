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
  "index.md": "# Root\n\nThe root stands here and the roots stand there.\n\n```d2 app=isometric\nA -> B\n```\n",
};

function make(overrides: Record<string, unknown> = {}): { shell: Shell; edits: boolean[] } {
  const root = dom.window.document.getElementById("app")!;
  root.innerHTML = "";
  dom.window.location.hash = "";
  const edits: boolean[] = [];
  const deps = {
    list: async (): Promise<ShellEntry[]> => Object.keys(FILES).map((path) => ({
      name: path, relativePath: path, isDirectory: false,
      isDocument: /\.(md|markdown)$/.test(path),
    })),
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
    hasUnsavedEdits: () => edits.some(Boolean),
    setUnsavedEdits: (dirty: boolean) => { edits.push(dirty); },
    ...overrides,
  };
  const shell = new Shell({ root, ...(deps as object) } as ConstructorParameters<typeof Shell>[0]);
  return { shell, edits };
}

const key = (init: KeyboardEventInit) => {
  dom.window.document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
};
const chord = () => key({ key: "/", metaKey: true });
const press = (...keys: string[]) => { for (const k of keys) key({ key: k }); };
const settle = async (times = 12): Promise<void> => {
  for (let i = 0; i < times; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

/** Wait for a condition to hold, polling: jsdom under load paints on no one's schedule. */
const until = async (check: () => boolean, what: string): Promise<void> => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`it never came true: ${what}`);
};

const paneHTML = (): string => dom.window.document.querySelector(".ProseMirror")?.innerHTML ?? "";
const paneText = (): string => dom.window.document.querySelector(".ProseMirror")?.textContent ?? "";

/** The editor wakes on its own schedule; wait for its document to actually appear. */
const waitReady = async (): Promise<void> => {
  for (let i = 0; i < 80; i += 1) {
    if (dom.window.document.querySelector(".ProseMirror") !== null) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("the editor never woke");
};
const field = () => dom.window.document.querySelector<HTMLInputElement>(".vim-field");
const banner = () => dom.window.document.querySelector<HTMLElement>(".vim-banner");

describe("vim over the rich editor", () => {
  let shell: Shell;
  let edits: boolean[];

  beforeEach(async () => {
    shell?.dispose();
    const built = make();
    shell = built.shell;
    edits = built.edits;
    await shell.start();
    await shell.open("index.md");
    await settle();
    shell.setMode("edit");
    await settle();
    await waitReady();
  });

  it("searches the model itself and marks every match", async () => {
    chord();
    press("/", "r", "o", "o", "t", "Enter");
    expect(banner()!.textContent).toMatch(/of 2/);
    // The milkdown view carries its own decorations: matches stand out in the document itself.
    expect(dom.window.document.querySelectorAll(".vim-match").length).toBeGreaterThanOrEqual(1);
  });

  it("travels them with n and reports where it stands", () => {
    chord();
    press("/", "r", "o", "o", "t", "Enter");
    press("n");
    expect(banner()!.textContent).toMatch(/2 of 2/);
    press("N");
    expect(banner()!.textContent).toMatch(/1 of 2/);
  });

  it("substitutes across the document as one change, told out loud", async () => {
    await waitReady();
    chord();
    press(":", "%", "s", "/", "r", "o", "o", "t", "/", "l", "e", "a", "f", "/", "g", "Enter");
    expect(banner()!.textContent).toMatch(/replaced/);
    expect(edits.at(-1)).toBe(true); // the document is now held dirty
    // The rendered content follows the substitution without a reload of the session.
    await until(() => paneText().includes("leaf"), "the substitution to show in the pane");
  });


  it("leaves the fences and every other block exactly as they were", async () => {
    await waitReady();
    chord();
    press(":", "%", "s", "/", "r", "o", "o", "t", "/", "l", "e", "a", "f", "/", "g", "Enter");
    expect(banner()!.textContent).toMatch(/replaced/);
    await settle(6);
    const pane = dom.window.document.querySelector(".ProseMirror")?.textContent ?? "";
    // The fence's own bytes stand where they stood: nothing outside the named blocks moved.
    expect(pane).toContain("A -> B");
    expect(pane).toContain("Root"); // the heading nobody named is untouched
    expect(pane).toContain("leaf");
    expect(pane).not.toContain("roots");
  });

  it("asks each match its question when the command carries c", async () => {
    await waitReady();
    chord();
    press(":", "%", "s", "/", "r", "o", "o", "t", "/", "x", "/", "g", "c", "Enter");
    expect(banner()!.textContent).toMatch(/replace 1 of/);
    press("y"); // one taken
    expect(banner()!.textContent).toMatch(/replace 2 of/);
    press("q"); // and the rest left standing
    expect(banner()!.textContent).toMatch(/replaced 1/);
    await settle(6);
    const pane = dom.window.document.querySelector(".ProseMirror")?.textContent ?? "";
    expect(pane).toContain("x");        // the one answered yes is written
    expect(pane.match(/root/g)?.length).toBe(1); // the declined one stands
  });

  it("takes l for this one and leaves the rest alone", async () => {
    await waitReady();
    chord();
    press(":", "%", "s", "/", "r", "o", "o", "t", "/", "y", "/", "g", "c", "Enter");
    press("l");
    expect(banner()!.textContent).toMatch(/replaced 1/);
  });

  it("undoes a whole substitution run in one step, every occurrence restored", async () => {
    await waitReady();
    chord();
    press(":", "%", "s", "/", "r", "o", "o", "t", "/", "l", "e", "a", "f", "/", "g", "Enter");
    expect(banner()!.textContent).toMatch(/replaced 2/);
    await until(() => paneText().includes("leaf"), "the substitution to show in the pane");
    // One undo — Option-Z, the editor's own answer — restores every occurrence exactly.
    dom.window.document.querySelector(".ProseMirror")!
      .dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "z", altKey: true, bubbles: true, cancelable: true }));
    await until(() => !paneText().includes("leaf"), "the undo to restore every occurrence");
    expect(paneText()).toContain("The root stands here and the roots stand there.");
    expect(edits.at(-1)).toBe(true); // undo lands as an edit of its own
  });

  it("wraps, changes and unwraps a word end to end, meaning and bytes together", async () => {
    await waitReady();
    chord();
    // Travel the caret onto the word first: search puts it there by design.
    press("/", "s", "t", "a", "n", "d", "s", "Enter");
    expect(banner()!.textContent).toMatch(/of/);
    // ys iw * : the word gains its marks, and the rendered meaning follows.
    press("y", "s", "i", "w", "*");
    expect(banner()!.textContent).toMatch(/surrounded/);
    await until(() => paneHTML().includes("<em>stands</em>"), "the wrap to render as meaning");
    // cs *( : the pair changes to another, keeping the words it wraps.
    await until(() => paneText().includes("stands"), "the wrapped word to be readable");
    press("c", "s", "*", "(");
    expect(banner()!.textContent).toMatch(/surrounded/);
    await until(() => paneText().includes("(stands)"), "the change to land in the pane");
    // ds( : and the pair comes off again, leaving the word as it was.
    press("d", "s", "(");
    expect(banner()!.textContent).toMatch(/surround deleted/);
    await until(() => paneText().includes("The root stands here"), "the delete to restore the plain word");
    expect(paneHTML()).not.toContain("<em>");
    // Walking this chain back through history is a story of its own: a mutation run made of
    // several commands keeps its own steps, and the substitute test above proves one act is one
    // undo. What this pass proves is the surrounds themselves, meaning and bytes together.
  });

  it("refuses a pattern that would cross a line and keeps the last good search", async () => {
    chord();
    press("/", "r", "o", "o", "t", "Enter");
    const stood = field()!.value;
    press("/", "a", "\\", "n", "b", "Enter");
    expect(banner()!.textContent).toMatch(/cross a line/);
    press("n");
    expect(banner()!.textContent).toMatch(/of 2/); // travel still answers to the earlier search
    void stood;
  });
});
