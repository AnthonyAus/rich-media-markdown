/**
 * The two ways out of a Space, and the shape of the bar they sit in.
 *
 * A document reached by clicking a link is a document with nowhere to go: without a way back the
 * only route to the document you came from is the file tree, which is a different question from
 * the one a person asking to go back is asking.
 */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Shell } from "../src/shell/shell.js";
import type { ShellDeps } from "../src/shell/shell.js";
import { simpleRenderer } from "../src/shell/renderer.js";

const FILES: Record<string, string> = {
  "index.md": "# Root\n\nSee [One](notes/one.md).\n",
  "notes/one.md": "# One\n\nSee [Two](two.md).\n",
  "notes/two.md": "# Two\n",
};

function make(overrides: Partial<ShellDeps> = {}) {
  const dom = new JSDOM(`<!doctype html><body><div id="app"></div></body>`, { url: "https://h.test/" });
  (globalThis as never as { window: unknown }).window = dom.window;
  (globalThis as never as { document: unknown }).document = dom.window.document;
  // The editor is a real editor, and a real editor needs the document's own constructors: without
  // them it fails to start and falls back to view mode, which is a mode change in the middle of a
  // test that was never about modes.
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
    list: async () =>
      Object.keys(FILES).map((relativePath) => ({
        name: relativePath.split("/").pop()!,
        relativePath,
        isDirectory: false,
        isDocument: true,
      })),
    read: async (relativePath: string) => FILES[relativePath] ?? "",
    render: simpleRenderer,
    configuration: () => ({ servers: {}, mappings: {} }),
    faultsFor: async () => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    // A link is written relative to the document it is in, which is the rule the Space applies.
    resolveLink: async (target: string, from: string) =>
      from.includes("/") ? `notes/${target.split("/").pop()}` : target,
    ...overrides,
  });
  return { dom, shell, root };
}

const settle = async (times = 8): Promise<void> => {
  for (let i = 0; i < times; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

const control = (root: HTMLElement, role: string): HTMLElement =>
  root.querySelector<HTMLElement>(`[data-role="${role}"]`)!;

describe("the ways out of a document", () => {
  it("goes back to the document a link was followed from", async () => {
    const { dom, shell, root } = make();
    await shell.start();
    expect(shell.currentDocument).toBe("index.md");

    root.querySelector<HTMLElement>('a[data-link="notes/one.md"]')!.click();
    await settle();
    expect(shell.currentDocument).toBe("notes/one.md");

    control(root, "back").click();
    await settle();
    expect(shell.currentDocument).toBe("index.md");
  });

  it("returns to the document it was opened at, however far the links went", async () => {
    const { dom, shell, root } = make();
    await shell.start();

    root.querySelector<HTMLElement>('a[data-link="notes/one.md"]')!.click();
    await settle();
    root.querySelector<HTMLElement>('a[data-link="two.md"]')!.click();
    await settle();
    expect(shell.currentDocument).toBe("notes/two.md");

    control(root, "home").click();
    await settle();
    expect(shell.currentDocument).toBe("index.md");
  });

  it("offers back only where there is somewhere to go back to", async () => {
    const { dom, shell, root } = make();
    await shell.start();
    expect(control(root, "back").getAttribute("aria-disabled")).toBe("true");

    root.querySelector<HTMLElement>('a[data-link="notes/one.md"]')!.click();
    await settle();
    expect(control(root, "back").getAttribute("aria-disabled")).toBe("false");

    control(root, "back").click();
    await settle();
    expect(control(root, "back").getAttribute("aria-disabled")).toBe("true");
  });

  it("offers home only where home is not where it already is", async () => {
    const { dom, shell, root } = make();
    await shell.start();
    expect(control(root, "home").getAttribute("aria-disabled")).toBe("true");

    root.querySelector<HTMLElement>('a[data-link="notes/one.md"]')!.click();
    await settle();
    expect(control(root, "home").getAttribute("aria-disabled")).toBe("false");
  });

  it("holds home across a back, which is not the same as the head of the history", async () => {
    // Going back does not make the document you returned to the one you were opened on: home is
    // the document the View started on, and it does not move because someone walked.
    const { dom, shell, root } = make();
    await shell.start();
    root.querySelector<HTMLElement>('a[data-link="notes/one.md"]')!.click();
    await settle();
    root.querySelector<HTMLElement>('a[data-link="two.md"]')!.click();
    await settle();
    expect(shell.currentDocument).toBe("notes/two.md");

    control(root, "back").click();
    await settle();
    expect(shell.currentDocument).toBe("notes/one.md");
    expect(control(root, "home").getAttribute("aria-disabled")).toBe("false");

    control(root, "home").click();
    await settle();
    expect(shell.currentDocument).toBe("index.md");
  });
});

describe("the shape of the bar", () => {
  it("draws every control as a mark with a name on it", async () => {
    const { dom, shell, root } = make();
    await shell.start();
    // The bar's own controls, not everything nested in it: the formatting palette is the bar's
    // second line, and its letters are not marks with a name on them.
    const controls = Array.from(root.querySelectorAll<HTMLButtonElement>(".command-bar > button"));
    // Eleven, and nine in the list: Abort and the surface control are drawn and hidden outside edit
    // mode, because a control that appears when it is needed is a control nobody has learned to
    // find. The reload door came later by decision — what is on screen was read at one moment, and
    // documents keep being written by everyone but this view. The surface control is the newest of
    // the two: Edit Mode holds two surfaces over one document, and in View there is nothing to
    // choose between.
    // Twelve now: the file list joined them, and unlike the two before it starts shut — a column of every
    // name in the Space in front of a document somebody opened to read it is a decision made for them.
    expect(controls.length).toBe(12);
    expect(control(root, "files").dataset["role"], "the door to the file list").toBe("files");
    expect(control(root, "abort").hidden).toBe(true);
    expect(control(root, "surface").hidden, "no choice between surfaces while reading").toBe(true);
    for (const control of controls) {
      const role = control.dataset["role"];
      expect(control.querySelector("svg"), `${role} is drawn`).toBeTruthy();
      expect(control.getAttribute("aria-label"), `${role} says what it is`).toBeTruthy();
      // The tooltip is not required to repeat the name — the comment control's says *why* it does
      // nothing, which is more than the name could carry.
      expect(control.title, `${role} has something to say on hover`).toBeTruthy();
      // Words beside the mark would make the bar a sentence rather than a strip of controls.
      expect(control.textContent, `${role} carries no words`).toBe("");
    }
  });

  it("carries the surface control only while a document is being edited", async () => {
    const { dom, shell, root } = make();
    await shell.start();
    expect(control(root, "surface").hidden).toBe(true);
    shell.setMode("edit");
    await settle();
    expect(control(root, "surface").hidden, "two surfaces to choose between while editing").toBe(false);
    expect(control(root, "surface").dataset["surface"]).toBe("rich");
    shell.setMode("view");
    await settle();
    expect(control(root, "surface").hidden).toBe(true);
  });

  it("names the comment control for what a click will do, not for what it is", async () => {
    const { dom, shell, root } = make();
    await shell.start();
    // What a click will do now is arm comment placement — the thread machinery that grew out of
    // the pin toggling it replaced.
    expect(control(root, "comment").getAttribute("aria-label")).toBe("Add a comment");
    expect(control(root, "comment").getAttribute("aria-pressed")).toBe("false");
  });

  it("names the mode control for what a click will do", async () => {
    const { dom, shell, root } = make();
    await shell.start();
    expect(control(root, "mode").getAttribute("aria-label")).toBe("Edit");
    shell.setMode("edit");
    await settle();
    expect(control(root, "mode").getAttribute("aria-label")).toBe("View");
  });
});


describe("Escape walks back through what the bar did", () => {
  it("takes full screen back to inline, which is what the key means to somebody reading", async () => {
    const asked: string[] = [];
    const { dom, shell, root } = make({
      displayModes: () => ({ available: ["inline", "fullscreen"], current: "inline" }),
      setDisplayMode: async (mode: string) => {
        asked.push(mode);
      },
    });
    await shell.start();
    await settle();
    const press = (): void => {
      dom.window.document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    };
    // Nothing has been done yet, so there is nothing to take back rather than something to undo wrongly.
    press();
    expect(asked).toEqual([]);
    control(root, "fullscreen").click();
    await settle();
    press();
    await settle();
    expect(asked, "one Escape gives back the way it came").toEqual(["fullscreen", "inline"]);
  });

  it("leaves a field alone, because Escape there means leaving the field", async () => {
    const asked: string[] = [];
    const { dom, shell, root } = make({
      displayModes: () => ({ available: ["inline", "fullscreen"], current: "inline" }),
      setDisplayMode: async (mode: string) => {
        asked.push(mode);
      },
    });
    await shell.start();
    await settle();
    control(root, "files").click();
    const writing = dom.window.document.createElement("textarea");
    root.appendChild(writing);
    writing.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle();
    expect(asked, "typing was never touched, so nothing of the document's moved").toEqual([]);
    const tree = root.querySelector(".tree") as HTMLElement | null;
    expect(tree?.hidden, "the column opened by the button stayed open").toBe(false);
  });
});
