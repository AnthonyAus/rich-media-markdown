/**
 * The marks an edit leaves and the doors they open: the bar's reload control, the swap file taken
 * on entering Edit and released on leaving, and the offer made when the world moves underneath a
 * document being written into.
 */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Shell } from "../src/shell/shell.js";
import type { EditRecordStatus, ShellDeps } from "../src/shell/shell.js";
import { simpleRenderer } from "../src/shell/renderer.js";

const FILES: Record<string, string> = {
  "index.md": "# Root\n",
};

function make(overrides: Partial<ShellDeps> = {}) {
  const dom = new JSDOM(`<!doctype html><body><div id="app"></div></body>`, { url: "https://h.test/" });
  (globalThis as never as { window: unknown }).window = dom.window;
  (globalThis as never as { document: unknown }).document = dom.window.document;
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
    ],
    read: async (relativePath: string) => FILES[relativePath] ?? "",
    render: simpleRenderer,
    configuration: () => ({ servers: {}, mappings: {} }),
    faultsFor: async () => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    ...overrides,
  });
  return { dom, shell, root };
}

const settle = async (times = 30): Promise<void> => {
  for (let i = 0; i < times; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

const control = (root: HTMLElement, role: string): HTMLElement =>
  root.querySelector<HTMLElement>(`[data-role="${role}"]`)!;

const bar = (root: HTMLElement): HTMLElement => root.querySelector(".command-bar")!;

describe("the reload door", () => {
  it("is drawn beside the other ways through, with a name on it", async () => {
    const { shell, root } = make();
    await shell.start();
    const reload = control(root, "reload");
    expect(reload.querySelector("svg")).toBeTruthy();
    expect(reload.getAttribute("aria-label")).toMatch(/disk/i);
    expect(bar(root).contains(reload)).toBe(true);
  });

  it("shows the document as the disk says it is now, without asking twice", async () => {
    let reads = 0;
    const { shell, root } = make({
      read: async (relativePath: string) => {
        reads += 1;
        return relativePath === "index.md" ? `# Root v${reads}\n` : "";
      },
    });
    await shell.start();
    const shown = root.querySelector(".document-view")!;
    expect(shown.innerHTML).toContain("Root v1");
    control(root, "reload").click();
    await settle();
    expect(shown.innerHTML).toContain("Root v2"); // start read one, reload one
  });
});

describe("the mark taken on entering Edit", () => {
  it("keeps a second editor out, saying who holds it", async () => {
    const asks: string[] = [];
    const { shell, root } = make({
      acquireEdit: async (relativePath: string) => {
        asks.push(relativePath);
        return `"${relativePath}" is being edited by another view since a moment ago.`;
      },
      releaseEdit: async () => {},
    });
    await shell.start();
    control(root, "mode").click();
    await settle();
    expect(asks).toEqual(["index.md"]);
    // Refused plainly: the view does not stay half-open in edit mode.
    expect(bar(root).getAttribute("data-mode")).toBe("view");
  });

  it("says so when the mark cannot be released, instead of leaving a silent zombie", async () => {
    const made = make({
      acquireEdit: async () => undefined,
      releaseEdit: async () => { throw new Error("the connection went away"); },
    });
    await made.shell.start();
    control(made.root, "mode").click();
    await settle();
    control(made.root, "mode").click(); // leave the edit
    await settle();
    const notice = made.root.querySelector(".notice");
    expect(notice?.textContent, "a failed release must be heard").toMatch(/could not be released/);
    expect(notice?.textContent).toMatch(/force/);
  });

  it("takes the mark on the way in and releases it on the way out", async () => {
    const took: string[] = [];
    const gave: string[] = [];
    const made = make({
      acquireEdit: async (relativePath: string) => {
        took.push(relativePath);
        return undefined;
      },
      releaseEdit: async (relativePath: string) => {
        gave.push(relativePath);
      },
    });
    await made.shell.start();
    control(made.root, "mode").click();
    await settle();
    expect(took).toEqual(["index.md"]);
    control(made.root, "mode").click(); // named "View" now
    await settle();
    expect(gave).toEqual(["index.md"]);
  });
});

describe("news from the world while typing", () => {
  const statuses = (...answers: EditRecordStatus[]) => {
    let i = -1;
    return async (): Promise<EditRecordStatus | undefined> => {
      i += 1;
      return answers[Math.min(i, answers.length - 1)];
    };
  };

  const inEdit = {
    acquireEdit: async () => undefined,
    releaseEdit: async () => {},
    editPollIntervalMs: 5,
  };

  it("offers a reload when a note arrives in the edit record, and keeps its mouth shut once answered", async () => {
    const { root } = make();
    const editStatus = statuses(
      { notesTotal: 0, size: 10, mtimeMs: 10 },
      { notesTotal: 1, size: 10, mtimeMs: 10 },
    );
    const made = make({ ...inEdit, editStatus });
    await made.shell.start();
    control(made.root, "mode").click();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const banner = made.root.querySelector(".change-banner");
    expect(banner, "a note should have been offered").not.toBeNull();
    expect(banner?.textContent).toMatch(/note/i);
    (banner!.querySelector(".change-banner-dismiss") as HTMLButtonElement).click();
    expect(made.root.querySelector(".change-banner")).toBeNull();
    // Silence stays silence until the world moves again.
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(made.root.querySelector(".change-banner")).toBeNull();
  });

  it("treats the document itself changing as the same news", async () => {
    const editStatus = statuses(
      { notesTotal: 0, size: 10, mtimeMs: 10 },
      { notesTotal: 0, size: 42, mtimeMs: 99 },
    );
    const made = make({ ...inEdit, editStatus });
    await made.shell.start();
    control(made.root, "mode").click();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const banner = made.root.querySelector(".change-banner");
    expect(banner, "a moved document should have been offered").not.toBeNull();
    expect(banner?.textContent).toMatch(/changed/i);
  });

  it("says nothing while the world stands still", async () => {
    const editStatus = statuses({ notesTotal: 0, size: 10, mtimeMs: 10 });
    const made = make({ ...inEdit, editStatus });
    await made.shell.start();
    control(made.root, "mode").click();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(made.root.querySelector(".change-banner")).toBeNull();
  });
});
