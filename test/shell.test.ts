import { JSDOM } from "jsdom";
import { beforeEach, describe, expect, it } from "vitest";
import type { Configuration } from "../src/config/config.js";
import type { Fault } from "../src/config/faults.js";
import { Shell, type ShellEntry } from "../src/shell/shell.js";
import { simpleRenderer } from "../src/shell/renderer.js";
import { DocumentHistory } from "../src/shell/history.js";
import { documentPathToHash, hashToDocumentPath } from "../src/shell/url.js";

const dom = new JSDOM("<!doctype html><html><body><div id='app'></div></body></html>", {
  url: "http://localhost/",
});
(globalThis as Record<string, unknown>)["document"] = dom.window.document;
// The editor is a real editor, and a real editor needs the document's own constructors:
// milkdown makes events with them, and an event from another realm is not an event.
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
  "index.md": "# Root\n\nSee [the notes](notes/index.md).\n\n```d2 app=isometric\nA -> B\n```\n",
  "notes/index.md": "# Notes\n\n## Second\n",
  "notes/other.md": "# Other\n",
  "about.md": "# About\n\nOut of [here](../../etc/passwd). See the [paper](https://example.org/paper#sec)"
    + " or write [someone](mailto:someone@example.org).\n",
  "plain.txt": "not a document",
};

const noneMapped: Fault[] = [
  { code: "no-candidates", message: "No app is mapped to d2.", fix: "Map d2 in markdown-mcp.json.", languages: ["d2"] },
];

function makeShell(overrides: Partial<Parameters<typeof make>[0]> = {}) {
  return make({
    list: async (directory: string): Promise<ShellEntry[]> => {
      const prefix = directory === "." ? "" : `${directory}/`;
      // Immediate children only: a file, or a directory synthesised from the paths under it.
      const children = new Map<string, ShellEntry>();
      for (const path of Object.keys(FILES)) {
        if (!path.startsWith(prefix)) continue;
        const rest = path.slice(prefix.length);
        const slash = rest.indexOf("/");
        if (slash === -1) {
          children.set(rest, {
            name: rest,
            relativePath: path,
            isDirectory: false,
            isDocument: /\.(md|markdown)$/.test(rest),
          });
        } else {
          const name = rest.slice(0, slash);
          if (!children.has(name)) {
            children.set(name, {
              name,
              relativePath: `${prefix}${name}`,
              isDirectory: true,
              isDocument: false,
            });
          }
        }
      }
      return [...children.values()].sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
    },
    read: async (path: string) => {
      const text = FILES[path];
      if (text === undefined) throw new Error(`No document at ${path}`);
      return text;
    },
    render: simpleRenderer,
    configuration: (): Configuration => ({ servers: { iso: { kind: "url", url: "http://x", allowSameOrigin: false, allowUnsafeEval: false } }, mappings: {} }),
    faultsFor: async () => noneMapped,
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => undefined,
    ...overrides,
  });
}

function make(deps: any) {
  const root = dom.window.document.getElementById("app")!;
  root.innerHTML = "";
  // A stale hash would open a document the test never asked for.
  dom.window.location.hash = "";
  return new Shell({ root, ...deps });
}

const click = (node: Element | null) => node?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));

describe("the URL and the history", () => {
  it("puts a document's path in the URL and reads it back", () => {
    expect(hashToDocumentPath(documentPathToHash("notes/index.md"))).toBe("notes/index.md");
    expect(hashToDocumentPath("")).toBeUndefined();
  });

  it("goes back and forward through the documents followed", () => {
    const history = new DocumentHistory();
    history.push("index.md");
    history.push("notes/index.md");
    expect(history.current).toBe("notes/index.md");
    expect(history.back()).toBe("index.md");
    expect(history.forward()).toBe("notes/index.md");
  });

  it("replaces what was ahead when a new document is opened", () => {
    const history = new DocumentHistory();
    history.push("a.md");
    history.push("b.md");
    history.push("c.md");
    expect(history.back()).toBe("b.md");
    history.push("d.md");
    expect(history.canGoForward).toBe(false);
  });
});

describe("the shell", () => {
  let shell: InstanceType<typeof Shell>;

  beforeEach(async () => {
    // The URL persists between tests in jsdom, and a stale hash would open a document
    // the test never asked for.
    dom.window.location.hash = "";
    shell = makeShell();
    await shell.start();
  });

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("shows a file tree beside the document", () => {
    const tree = dom.window.document.querySelector(".tree");
    expect(tree?.querySelectorAll(".tree-doc").length).toBeGreaterThan(0);
    expect(tree?.querySelector(".tree-dir")).toBeTruthy();
  });

  it("opens a document chosen in the tree and names it in the URL", async () => {
    const item = dom.window.document.querySelector<HTMLElement>('[data-path="about.md"]');
    click(item);
    await settle();
    expect(shell.currentDocument).toBe("about.md");
    expect(dom.window.location.hash).toBe("#/about.md");
    expect(dom.window.document.querySelector(".document-view")?.textContent).toContain("About");
  });

  it("follows a link inside the Space and goes back", async () => {
    const linking = makeShell({
      resolveLink: (target: string) => (target.startsWith("..") ? undefined : target),
    });
    await linking.start();
    await linking.open("index.md");
    const link = dom.window.document.querySelector<HTMLAnchorElement>('a[data-link="notes/index.md"]');
    expect(link).toBeTruthy();
    click(link);
    await settle();
    expect(linking.currentDocument).toBe("notes/index.md");
    linking.back();
    await settle();
    expect(linking.currentDocument).toBe("index.md");
  });

  it("refuses a link that leaves the Space", async () => {
    const guarded = makeShell({ resolveLink: () => undefined });
    await guarded.start();
    await guarded.open("about.md");
    click(dom.window.document.querySelector('a[data-link="../../etc/passwd"]'));
    await settle();
    expect(guarded.currentDocument).toBe("about.md");
    expect(dom.window.document.querySelector(".notice")?.textContent).toContain("refused");
  });

  it("keeps the Space's own words about a link it cannot read", async () => {
    const told = makeShell({
      resolveLink: () => ({ message: "No such reference: docs/wasm-guide.md" }),
    });
    await told.start();
    await told.open("index.md");
    click(dom.window.document.querySelector('a[data-link="notes/index.md"]'));
    await settle();
    expect(told.currentDocument).toBe("index.md");                 // nowhere moved, and nothing was hidden
    expect(dom.window.document.querySelector(".notice")?.textContent)
      .toContain("No such reference: docs/wasm-guide.md");
  });
  it("asks the host to open a link that leaves the Space", async () => {
    const asked: string[] = [];
    const outbound = makeShell({
      resolveLink: () => undefined,
      openOutside: async (url: string) => { asked.push(url); return { opened: true }; },
    });
    await outbound.start();
    await outbound.open("about.md");
    click(dom.window.document.querySelector('a[data-link="https://example.org/paper#sec"]'));
    await settle();
    expect(asked).toEqual(["https://example.org/paper"]);           // the section is not the address
    expect(dom.window.document.querySelector(".notice")?.textContent).toContain("outside this window");
  });

  it("keeps the host's refusal, and the address, where they can be read", async () => {
    const refused = makeShell({
      resolveLink: () => undefined,
      openOutside: async () => ({ opened: false, message: "The host would not. The address is copied to the clipboard." }),
    });
    await refused.start();
    await refused.open("about.md");
    click(dom.window.document.querySelector('a[data-link="mailto:someone@example.org"]'));
    await settle();
    expect(refused.currentDocument).toBe("about.md");               // the page stayed where it was
    expect(dom.window.document.querySelector(".notice")?.textContent).toContain("copied to the clipboard");
  });
  it("draws the configuration form when the bar asks for it", async () => {
    let drawn = 0;
    const withPanel = makeShell({ drawConfiguration: () => { drawn++; } });
    await withPanel.start();
    click(dom.window.document.querySelector('[data-role="config"]'));
    await settle();
    expect(drawn).toBe(1);
    expect((dom.window.document.querySelector(".config-panel") as HTMLElement).hidden).toBe(false);
  });

  it("holds the things it settled on, and no search", () => {
    // T10 settled five: mode, save, config, toc, comment. Full screen is a sixth, asked for later,
    // and it amends that rather than quietly widening it — the count is the point of the test.
    // Back and home are two more, asked for after a Space was explored through links: they are the
    // ways out of a document you reached by clicking, and they sit in front of the other eight.
    expect(shell.commandBarContents()).toHaveLength(8);
    expect(shell.commandBarContents().slice(0, 2)).toEqual(["bar-back", "bar-home"]);
    expect(shell.hasSearch()).toBe(false);
    // The amended contract: no permanent search on the bar. The one input it may ever hold is
    // vim's own transient entry field, and even that stands only while the mode is up.
    const fields = [...dom.window.document.querySelectorAll<HTMLInputElement>(".command-bar input")];
    expect(fields.filter((field) => !field.closest(".vim-bar"))).toHaveLength(0);
    for (const field of fields) {
      expect(field.closest<HTMLElement>(".vim-bar")?.hidden ?? true).toBe(true);
    }
  });

  it("asks the host for full screen when the host has said it can", async () => {
    const asked: string[] = [];
    const askedShell = makeShell({
      displayModes: () => ({ available: ["inline", "fullscreen"], current: "inline" }),
      setDisplayMode: async (mode: string) => { asked.push(mode); },
    });
    click(dom.window.document.querySelector('[data-role="fullscreen"]'));
    await settle();
    expect(asked).toEqual(["fullscreen"]);
    expect(askedShell.isFullScreen).toBe(true);
  });

  it("does not ask for a mode the host has not said it has", async () => {
    // A View MUST check the mode is available before requesting it; asking anyway would leave the
    // View waiting on a size that never comes.
    let requested = 0;
    makeShell({
      displayModes: () => ({ available: ["inline"], current: "inline" }),
      setDisplayMode: async () => { requested += 1; },
    });
    click(dom.window.document.querySelector('[data-role="fullscreen"]'));
    await settle();
    expect(requested).toBe(0);
  });

  it("says which way the control goes, so full screen is a state and not a moment", () => {
    // The control is a mark now, so the way it goes is carried by its name: an icon cannot say
    // whether pressing it fills the screen or empties it.
    shell.setFullScreen(true);
    const button = dom.window.document.querySelector('[data-role="fullscreen"]');
    expect(button?.getAttribute("aria-label")).toBe("Close");
    expect(button?.getAttribute("aria-pressed")).toBe("true");
    shell.setFullScreen(false);
    expect(button?.getAttribute("aria-label")).toBe("Full screen");
  });

  it("switches modes over the same document", async () => {
    click(dom.window.document.querySelector('[data-role="config"]'));
    await settle();
    const before = shell.currentDocument;
    click(dom.window.document.querySelector('[data-role="mode"]'));
    expect(shell.currentMode).toBe("edit");
    expect(shell.currentDocument).toBe(before);
    click(dom.window.document.querySelector('[data-role="mode"]'));
    expect(shell.currentMode).toBe("view");
  });

  it("shows the save control, and says when there is something unsaved", async () => {
    const state = dom.window.document.querySelector('[data-role="save"]');
    expect(state?.getAttribute("aria-label")).toBe("Save");
    expect(state?.getAttribute("aria-disabled")).toBe("true");   // nothing to save yet
    shell.setMode("edit");
    // The editor is built rather than drawn, so there is a moment where it is not there yet.
    await settle();
    const editor = dom.window.document.querySelector(".ProseMirror");
    if (!editor) throw new Error("no editor appeared");
    // Typing makes something worth saving, and the control says so. An event that bubbles
    // from where the caret is, which is what typing produces.
    editor.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    expect(state?.getAttribute("aria-label")).toBe("Save (unsaved)");
    expect(state?.getAttribute("aria-disabled")).toBe("false");
  });

  it("writes through the version it read, not through whatever is on disk", async () => {
    // A save checked against anything other than what the person was shown cannot refuse anything.
    const asked: { path?: string; expected?: unknown; text?: string }[] = [];
    const saving = makeShell({
      versionOf: () => ({ size: 12, mtimeMs: 3 }),
      save: async (path: string, text: string, expected: { size: number; mtimeMs: number }) => {
        asked.push({ path, expected, text });
        return { written: true };
      },
    });
    await saving.open("index.md");
    saving.setMode("edit");
    // The editor is built, not drawn, so it arrives a moment later.
    await settle();
    const editor = dom.window.document.querySelector<HTMLElement>(".ProseMirror");
    if (!editor) throw new Error("no editor appeared");
    editor.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    click(dom.window.document.querySelector('[data-role="save"]'));
    await settle();
    expect(asked.map(({ path, expected }) => ({ path, expected }))).toEqual([
      { path: "index.md", expected: { size: 12, mtimeMs: 3 } },
    ]);
    // Nothing was edited, so what was written is the document as it was read.
    expect(asked[0]?.text).toContain("# Root");
  });

  it("shows a codeblock's source, and holds what to do behind an icon", async () => {
    // The first document alphabetically is not the one with a diagram in it.
    await shell.open("index.md");
    const card = dom.window.document.querySelector<HTMLElement>(".card");
    expect(card?.querySelector(".src")?.textContent).toContain("A -> B");
    expect(card?.dataset["unmapped"]).toBe("true");
    expect(card?.querySelector(".card-info"), "the reason is reachable but not printed").not.toBeNull();
    expect(card?.querySelector(".unmapped"), "and the old paragraph is gone").toBeNull();
  });

  it("says what an empty Space is and how to configure it", async () => {
    const empty = makeShell({
      list: async () => [],
      configuration: (): Configuration => ({
        servers: { iso: { kind: "url", url: "http://x", allowSameOrigin: false, allowUnsafeEval: false } },
        mappings: { d2: [{ uri: "ui://a", server: "iso" }] },
      }),
    });
    await empty.start();
    const view = dom.window.document.querySelector(".document-view");
    expect(view?.textContent).toContain("holds no documents");
    expect(view?.textContent).toContain("languages with apps: d2");
    expect(view?.textContent).toContain("servers: iso");
  });

  it("refuses to move on from a document holding unsaved edits", async () => {
    const guarded = makeShell({ hasUnsavedEdits: () => true });
    await guarded.start();
    const before = guarded.currentDocument;
    await guarded.open("notes/index.md");
    expect(guarded.currentDocument).toBe(before);
    expect(dom.window.document.querySelector(".notice")?.textContent).toContain("unsaved edits");
  });

  it("arms comment placement with the comment control, and says so while armed", async () => {
    // The control grew out of pin toggling into the thread door: what a click does now is arm
    // placement, and the pressed state is carried from birth like any two-state control.
    const comment = dom.window.document.querySelector<HTMLElement>('[data-role="comment"]');
    expect(comment?.getAttribute("aria-disabled")).not.toBe("true");
    expect(comment?.getAttribute("aria-pressed")).toBe("false");
    click(comment);
    await settle();
    expect(comment?.getAttribute("aria-pressed")).toBe("true");
    expect(comment?.getAttribute("aria-label")).toBe("Stop adding comments");
    click(comment);
    await settle();
    expect(comment?.getAttribute("aria-pressed")).toBe("false");
    expect(comment?.getAttribute("aria-label")).toBe("Add a comment");
  });
});
describe("the contents panel", () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const panel = () => dom.window.document.querySelector<HTMLElement>(".toc-panel");
  const entries = () => [...(panel()?.querySelectorAll<HTMLElement>(".toc-entry") ?? [])];

  beforeEach(() => {
    // A shell left standing still hears the bar: retire it before the next is built.
    dom.window.location.hash = "";
  });

  it("draws the document's headings when the bar asks for the contents", async () => {
    const opened = makeShell();
    await opened.start();
    expect(panel()!.hidden).toBe(true);
    click(dom.window.document.querySelector('[data-role="toc"]'));
    await settle();
    expect(panel()!.hidden).toBe(false);
    // The point of the test: the panel is not merely unhidden, it holds something to look at.
    expect(entries().map((entry) => entry.textContent)).toEqual(["Root"]);
    expect(entries()[0]?.dataset["target"]).toBe("h-0");
    // And the id it names is an id the document really carries.
    expect(dom.window.document.getElementById("h-0")?.textContent).toBe("Root");
    expect(panel()!.querySelector(".toc-heading")?.textContent).toBe("Contents");
  });

  it("follows the document that was opened next, shut or open", async () => {
    const walked = makeShell();
    await walked.start();
    await walked.open("index.md");
    click(dom.window.document.querySelector('[data-role="toc"]'));
    await settle();
    expect(entries().map((entry) => entry.textContent)).toEqual(["Root"]);
    await walked.open("notes/other.md");
    await settle();
    // Still open, and no longer naming a heading from the document that went away.
    expect(panel()!.hidden).toBe(false);
    expect(entries().map((entry) => entry.textContent)).toEqual(["Other"]);
    expect(dom.window.document.getElementById("h-1")).toBeNull();
  });

  it("says so when the document holds no headings", async () => {
    const plain = makeShell({ render: () => ({ html: "<p>No headings here.</p>", codeBlocks: [], headings: [] }) });
    await plain.start();
    await plain.open("index.md");
    click(dom.window.document.querySelector('[data-role="toc"]'));
    await settle();
    expect(entries()).toHaveLength(0);
    expect(panel()!.querySelector(".toc-empty")?.textContent).toContain("no headings");
  });

  it("says no document is open rather than that it holds no headings", async () => {
    // An empty Space, because start() otherwise opens the first document there is and the panel is
    // then answering a question about a document that stands.
    const idle = makeShell({ list: async (): Promise<ShellEntry[]> => [] });
    await idle.start();
    click(dom.window.document.querySelector('[data-role="toc"]'));
    await settle();
    expect(panel()!.querySelector(".toc-empty")?.textContent).toBe("No document is open.");
  });

  it("scrolls to the heading a press names, without moving the address", async () => {
    const jumped = makeShell();
    await jumped.start();
    await jumped.open("index.md");
    const scrolled: Element[] = [];
    const stand = dom.window.Element.prototype as unknown as Record<string, unknown>;
    const had = Object.hasOwn(dom.window.Element.prototype, "scrollIntoView");
    stand["scrollIntoView"] = function (this: Element) { scrolled.push(this); };
    try {
      click(dom.window.document.querySelector('[data-role="toc"]'));
      await settle();
      const address = dom.window.location.hash;
      click(entries()[0] ?? null);
      await settle();
      expect(scrolled.map((node) => node.id)).toEqual(["h-0"]);
      // The hash still says which document is open — an anchor reading `#h-0` would have said
      // otherwise, and handed the shell a document path called "h-0".
      expect(dom.window.location.hash).toBe(address);
      expect(hashToDocumentPath(dom.window.location.hash)).toBe("index.md");
    } finally {
      if (had) { /* leave whatever stood there */ } else { delete stand["scrollIntoView"]; }
    }
  });

  it("refuses to travel to a heading the rendered document does not hold", async () => {
    const verbatim = makeShell();
    await verbatim.start();
    await verbatim.open("index.md");
    click(dom.window.document.querySelector('[data-role="toc"]'));
    await settle();
    // Under the file's own text the ids are not on screen: pressing says so rather than doing nothing.
    await verbatim.setMode("edit");
    await verbatim.setSurface("verbatim");
    await settle();
    click(entries()[0] ?? null);
    await settle();
    expect(dom.window.document.querySelector(".notice")?.textContent).toMatch(/rich surface/);
  });
});
