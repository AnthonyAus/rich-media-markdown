/**
 * The board inside the shell: what a document holding a dashboard draws, what a person can do with
 * it, and what a save writes.
 *
 * Each `it` names the requirement in `specs/dashboard-canvas/spec.md` it proves.
 */

import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import { Shell, type ShellDeps } from "../src/shell/shell.js";
import { simpleRenderer } from "../src/shell/renderer.js";
import type { Card } from "../src/mount/card.js";
import type { Configuration, ServerCommand } from "../src/config/config.js";
import type { Fault } from "../src/config/faults.js";

const BOARD = `# Board

A board is a fence, and the prose around it is the document's.

\`\`\`rich-media-dashboard
version: 1
grid: 12
height: 960
cells:
  - id: scene
    lang: d2
    app: isometric
    x: 0
    y: 0
    w: 7
    h: 9
  - id: flow
    lang: openflowkit
    x: 7
    y: 0
    w: 5
    h: 4
  - id: brief
    doc: notes/architecture.md#boundaries
    x: 7
    y: 4
    w: 5
    h: 5
\`\`\`

\`\`\`d2
A -> B
\`\`\`

Tail with no newline at end`;

const BROKEN = "# Board\n\n```rich-media-dashboard\nversion: 1\ncells:\n\t- id: a\n  oops\n```\n";

const ARCHITECTURE = "# Architecture\n\n## Boundaries\n\nThe Space is one directory, declared at launch.\n\n## Later\n\nGit.\n";

const FILES: Record<string, string> = {
  "board.md": BOARD,
  "broken.md": BROKEN,
  "notes/architecture.md": ARCHITECTURE,
  "diagrams/scene.d2": "direction: down\nSpace -> Server -> Card\n",
};

/** A server as the configuration spells it: a command, and the two permissions it does not get. */
const SERVER = (command: string): ServerCommand => ({
  kind: "command",
  command,
  args: [],
  env: {},
  cwd: undefined,
  allowSameOrigin: false,
  allowUnsafeEval: false,
});

const CONFIGURATION: Configuration = {
  servers: { iso: SERVER("iso"), flow: SERVER("flow") },
  mappings: {
    // `app=isometric` in a fence names a candidate the way an info string does: against its
    // server, or the resource it names. A name matching nothing mounts nothing.
    d2: [{ uri: "ui://iso/isometric", server: "iso" }],
    openflowkit: [{ uri: "ui://flow/map", server: "flow" }],
  },
};

/**
 * What one test changes about the deps.
 *
 * `writable: false` asks for a Space that cannot be written to, and saying it by passing `save:
 * undefined` is not the same thing: spreading a nothing over a working one leaves the working one.
 * So the key is left out of the deps entirely, which is what the Shell sees the difference as.
 */
type Overrides = {
  /** False says this Space cannot be written to, which is not the same as a `save` that refuses. */
  writable?: boolean;
  save?: ShellDeps["save"];
  mount?: ShellDeps["mount"];
};

function make(options: Overrides = {}) {
  const { writable, save, mount } = options;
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
  (globalThis as unknown as { getSelection?: () => Selection }).getSelection =
    () => dom.window.getSelection() as Selection;
  let unsaved = false;
  const saved: { path: string; text: string }[] = [];
  const mounted: { language: string; uri?: string | undefined; address?: string | undefined }[] = [];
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
    configuration: () => CONFIGURATION,
    faultsFor: async (language: string): Promise<Fault[]> =>
      language === "unmapped"
        ? [{
            code: "no-candidates",
            message: `No app is mapped for ${language}.`,
            fix: "Map one in the Space.",
            languages: [language],
          }]
        : [],
    hasUnsavedEdits: () => unsaved,
    setUnsavedEdits: (dirty: boolean) => {
      unsaved = dirty;
    },
    versionOf: (relativePath: string) => ({ size: FILES[relativePath]?.length ?? 0, mtimeMs: 1 }),
    ...(writable === false
      ? {}
      : {
          save:
            save ??
            (async (relativePath: string, text: string) => {
              saved.push({ path: relativePath, text });
              return { written: true };
            }),
        }),
    consent: async () => true,
    // Everything in view at once: a board's cells mount as they are seen, and a test has no scroll.
    // Everything is in view at once, but noticed afterwards: the mounter watches a card before it
    // can be noticed, and an observer that answers inside `observe` answers before it is watching.
    observe: (onIntersect) => ({
      observe: (target: HTMLElement) => {
        setTimeout(() => onIntersect({ target, isIntersecting: true }), 0);
      },
      disconnect: () => undefined,
    }),
    ...(mount === undefined
      ? {
          mount: async (card: Card) => {
            mounted.push({
              language: card.spec.language,
              uri: (card.chosen ?? card.spec).uri,
              address: card.address,
            });
          },
        }
      : { mount }),
  } satisfies ShellDeps);
  return { dom, shell, root, saved, mounted, isDirty: () => unsaved };
}

const settle = async (times = 16): Promise<void> => {
  for (let i = 0; i < times; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

const open = async (kit: ReturnType<typeof make>, path: string): Promise<Shell> => {
  await kit.shell.start();
  await kit.shell.open(path);
  await settle();
  return kit.shell;
};

const cells = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("[data-cell-id]")];

function gesture(root: HTMLElement, type: string, init: Record<string, number>): Event {
  const window = new JSDOM("<!doctype html><body></body>").window;
  return new window.MouseEvent(type, { bubbles: true, ...init });
}

describe("A dashboard is a codeblock with a layout in it", () => {
  it("draws a canvas from the fence, keeping the fence's text behind a control", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    const canvas = kit.root.querySelector<HTMLElement>(".dashboard-canvas");
    expect(canvas).not.toBeNull();
    expect(cells(kit.root)).toHaveLength(3);
    expect(cells(kit.root)[0]!.dataset["address"]).toBe("board.md#cell:scene");
    const src = kit.root.querySelector<HTMLElement>(".card .src");
    expect(src?.hidden).toBe(true);
    expect(kit.root.querySelector(".dashboard-source-toggle")?.textContent).toContain("Show the fence's text");
    // The document around the board is the document's, not the board's.
    expect(kit.root.textContent).toContain("A board is a fence");
    expect(kit.root.textContent).toContain("Tail with no newline at end");
    expect(shell).toBeTruthy();
  });

  it("shows a fence that will not parse as its source, with the fault named", async () => {
    const kit = make();
    await open(kit, "broken.md");
    const card = kit.root.querySelector<HTMLElement>('.card[data-dashboard="true"]');
    expect(card?.dataset["state"]).toBe("broken");
    expect(card?.querySelector(".dashboard-fault")?.textContent).toContain("not readable YAML");
    expect(kit.root.querySelector(".dashboard-canvas")).toBeNull();
  });

  it("mounts each app cell through the configuration, at its own address", async () => {
    const kit = make();
    await open(kit, "board.md");
    // The cells mount at their own addresses. The document's own `d2` block below the board is a
    // card like any other, and has no address because a document is the whole of where it sits.
    expect(kit.mounted.filter((each) => each.address !== undefined)).toEqual([
      { language: "d2", uri: "ui://iso/isometric", address: "board.md#cell:scene" },
      { language: "openflowkit", uri: "ui://flow/map", address: "board.md#cell:flow" },
    ]);
    expect(kit.mounted.filter((each) => each.address === undefined)).toEqual([
      { language: "d2", uri: "ui://iso/isometric", address: undefined },
    ]);
  });

  it("says at the cell when a language has no app mapped, and draws the rest", async () => {
    const unmapped = BOARD.replace("lang: openflowkit", "lang: unmapped");
    const kit = make();
    FILES["board.md"] = unmapped;
    await open(kit, "board.md");
    const flow = kit.root.querySelector<HTMLElement>('[data-cell-id="flow"]');
    expect(flow?.dataset["state"]).toBe("failed");
    expect(flow?.querySelector(".dashboard-cell-fault")?.textContent).toContain("No app is mapped");
    expect(kit.root.querySelector<HTMLElement>('[data-cell-id="scene"]')?.dataset["state"]).toBeUndefined();
    FILES["board.md"] = BOARD;
  });

  it("reads a paragraph cell from the Space, down to the section it names", async () => {
    const kit = make();
    await open(kit, "board.md");
    const brief = kit.root.querySelector<HTMLElement>('[data-cell-id="brief"]');
    expect(brief?.querySelector(".dashboard-paragraph")?.textContent).toBe(
      "The Space is one directory, declared at launch.",
    );
  });
});

describe("A cell may be expanded to fill the canvas", () => {
  it("fills the canvas and comes back, writing nothing", async () => {
    const kit = make();
    await open(kit, "board.md");
    kit.root.querySelector<HTMLElement>('[data-cell-id="flow"] .dashboard-cell-expand')!.dispatchEvent(
      gesture(kit.root, "mousedown", {}),
    );
    // The expand control answers a click, which a mouse gesture in a test does not raise by itself.
    kit.root
      .querySelector<HTMLElement>('[data-cell-id="flow"] .dashboard-cell-expand')!
      .dispatchEvent(new (kit.dom.window as unknown as { Event: typeof Event }).Event("click", { bubbles: true }));
    expect(kit.root.querySelector<HTMLElement>(".dashboard-canvas")?.dataset["expanded"]).toBe("flow");
    expect(kit.isDirty()).toBe(false);
    expect(kit.saved).toHaveLength(0);
  });
});

describe("A board is read-only as to content and writable as to placement", () => {
  it("does not move a cell in view mode, because nothing could be written", async () => {
    const kit = make();
    await open(kit, "board.md");
    const scene = cells(kit.root)[0]!;
    const before = scene.style.gridColumn;
    scene.dispatchEvent(gesture(kit.root, "mousedown", { clientX: 0, clientY: 0 }));
    kit.root.dispatchEvent(gesture(kit.root, "mousemove", { clientX: 200, clientY: 96 }));
    kit.root.dispatchEvent(gesture(kit.root, "mouseup", {}));
    expect(scene.style.gridColumn).toBe(before);
    expect(kit.isDirty()).toBe(false);
  });

  it("moves a cell, marks the document changed, and writes nothing until save", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    expect(kit.isDirty()).toBe(false);
    const outcome = shell.arrange("scene", { x: 0, y: 9 });
    expect(outcome.ok).toBe(true);
    expect(kit.isDirty()).toBe(true);
    expect(kit.saved).toHaveLength(0);
    await shell.saveCurrent();
    await settle();
    expect(kit.saved).toHaveLength(1);
    expect(kit.saved[0]!.text).toContain("  - id: scene\n    lang: d2\n    app: isometric\n    x: 0\n    y: 9\n");
  });

  it("splices the move into the fence and leaves every other byte alone", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    shell.arrange("flow", { x: 0, y: 9 });
    await shell.saveCurrent();
    await settle();
    const written = kit.saved[0]!.text;
    expect(written).toContain("# Board");
    expect(written).toContain("A board is a fence");
    expect(written).toContain("```d2\nA -> B\n```");
    expect(written.endsWith("Tail with no newline at end")).toBe(true);
    expect(written).not.toBe(BOARD);
  });

  it("refuses a place another cell is in, and names who was in it", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    const outcome = shell.arrange("scene", { x: 7, y: 0 });
    expect(outcome.ok).toBe(false);
    expect(outcome.blocked).toEqual(["flow", "brief"]);
    expect(kit.isDirty()).toBe(false);
    expect(kit.saved).toHaveLength(0);
  });

  it("draws the board where it was moved to, before anything is saved", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    shell.arrange("scene", { x: 0, y: 9 });
    const scene = kit.root.querySelector<HTMLElement>('[data-cell-id="scene"]');
    // The canvas is what the person is looking at, so it moves with the hand rather than waiting
    // for the file to catch up.
    expect(scene?.dataset["placedAt"]).toBe("0,9");
  });

  it("keeps an arrangement in a document that cannot be written, and says so", async () => {
    const kit = make({
      save: async () => ({ written: false, message: "The document is read-only." }),
    });
    const shell = await open(kit, "board.md");
    shell.arrange("scene", { x: 0, y: 9 });
    await shell.saveCurrent();
    await settle();
    expect(kit.root.querySelector<HTMLElement>('[data-cell-id="scene"]')?.dataset["placedAt"]).toBe("0,9");
    expect(kit.root.querySelector(".notice")?.textContent).toContain("read-only");
  });

  it("holds the arrangement for the session when nothing here can write", async () => {
    const kit = make({ writable: false });
    const shell = await open(kit, "board.md");
    const outcome = shell.arrange("scene", { x: 0, y: 9 });
    expect(outcome.ok).toBe(true);
    expect(kit.root.querySelector(".notice")?.textContent).toContain("kept for this session only");
  });
});

describe("A cell hands its app what it is to draw", () => {
  it("reads the document the cell names and passes its text on", async () => {
    const drawn = BOARD.replace("    app: isometric\n", "    app: isometric\n    source: diagrams/scene.d2\n");
    FILES["board.md"] = drawn;
    const handed: { language: string; source: string }[] = [];
    const kit = make({
      mount: async (card: Card) => {
        handed.push({ language: card.spec.language, source: card.spec.source });
      },
    });
    await open(kit, "board.md");
    expect(handed).toContainEqual({ language: "d2", source: "direction: down\nSpace -> Server -> Card\n" });
    FILES["board.md"] = BOARD;
  });

  it("hands nothing when the document cannot be read, rather than the fence's own text", async () => {
    const drawn = BOARD.replace("    app: isometric\n", "    app: isometric\n    source: diagrams/missing.d2\n");
    FILES["board.md"] = drawn;
    const handed: string[] = [];
    const kit = make({
      mount: async (card: Card) => {
        handed.push(card.spec.source);
      },
    });
    await open(kit, "board.md");
    expect(handed).toContain("");
    expect(handed.join("")).not.toContain("version: 1");
    FILES["board.md"] = BOARD;
  });
});

describe("A board is arranged in Edit Mode, on the canvas", () => {
  it("shows the canvas rather than an editor, because the editor owns its own DOM", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    shell.setMode("edit");
    await settle();
    expect(kit.root.querySelectorAll(".dashboard-canvas")).toHaveLength(1);
    expect(cells(kit.root)).toHaveLength(3);
    expect(kit.root.querySelectorAll(".ProseMirror")).toHaveLength(0);
  });

  it("moves a cell with the hand, and the fence says where it went", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    shell.setMode("edit");
    await settle();
    const flow = kit.root.querySelector<HTMLElement>('[data-cell-id="flow"]')!;
    flow.dispatchEvent(gesture(kit.root, "mousedown", { clientX: 0, clientY: 0 }));
    kit.root.querySelector<HTMLElement>(".dashboard-canvas")!.dispatchEvent(
      gesture(kit.root, "mousemove", { clientX: 0, clientY: 288 }),
    );
    kit.root.querySelector<HTMLElement>(".dashboard-canvas")!.dispatchEvent(gesture(kit.root, "mouseup", {}));
    expect(flow.dataset["placedAt"]).toBe("7,9");
    expect(kit.isDirty()).toBe(true);
    await shell.saveCurrent();
    await settle();
    expect(kit.saved[0]!.text).toContain("  - id: flow\n    lang: openflowkit\n    x: 7\n    y: 9\n");
  });

  it("refuses a drop onto another cell and puts the cell back", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    shell.setMode("edit");
    await settle();
    const scene = kit.root.querySelector<HTMLElement>('[data-cell-id="scene"]')!;
    const canvas = kit.root.querySelector<HTMLElement>(".dashboard-canvas")!;
    scene.dispatchEvent(gesture(kit.root, "mousedown", { clientX: 0, clientY: 0 }));
    canvas.dispatchEvent(gesture(kit.root, "mousemove", { clientX: 80, clientY: 0 }));
    canvas.dispatchEvent(gesture(kit.root, "mouseup", {}));
    expect(scene.style.gridColumn).toBe("1 / span 7");
    expect(kit.root.querySelector(".notice")?.textContent).toContain("is already in that place");
    expect(kit.isDirty()).toBe(false);
  });

  it("takes a move back, and says when there is nothing to take back", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    shell.setMode("edit");
    await settle();
    expect(shell.canUndoArrangement).toBe(false);
    shell.arrange("flow", { x: 7, y: 9 });
    expect(shell.canUndoArrangement).toBe(true);
    expect(shell.undoArrangement()).toBe(true);
    const flow = kit.root.querySelector<HTMLElement>('[data-cell-id="flow"]')!;
    expect(flow.style.gridColumn).toBe("8 / span 5");
    expect(flow.dataset["placedAt"]).toBeUndefined();
    expect(kit.isDirty()).toBe(false);
    expect(shell.undoArrangement()).toBe(false);
  });

  it("is read-only in view mode, with no save to press", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    const scene = kit.root.querySelector<HTMLElement>('[data-cell-id="scene"]')!;
    const canvas = kit.root.querySelector<HTMLElement>(".dashboard-canvas")!;
    scene.dispatchEvent(gesture(kit.root, "mousedown", { clientX: 0, clientY: 0 }));
    canvas.dispatchEvent(gesture(kit.root, "mousemove", { clientX: 0, clientY: 288 }));
    canvas.dispatchEvent(gesture(kit.root, "mouseup", {}));
    expect(scene.dataset["placedAt"]).toBeUndefined();
    expect(kit.isDirty()).toBe(false);
    expect(kit.saved).toHaveLength(0);
    expect(shell.currentMode).toBe("view");
  });

  it("grows a cell from its corner, and the fence says how big it is now", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    shell.setMode("edit");
    await settle();
    const canvas = kit.root.querySelector<HTMLElement>(".dashboard-canvas")!;
    expect(kit.root.querySelectorAll("[data-resize]").length).toBe(3);
    const grip = kit.root.querySelector<HTMLElement>('[data-resize="scene"]')!;
    grip.dispatchEvent(gesture(kit.root, "mousedown", { clientX: 0, clientY: 0 }));
    // jsdom measures nothing, so the canvas falls back to forty pixels a column and thirty-two to a
    // row. Downwards, because scene holds columns 0 to 6 and flow sits at column 7: growing across
    // would be a refusal, and this document has somewhere for it to grow into. One row further is
    // scene from 7 by 9 to 7 by 10.
    canvas.dispatchEvent(gesture(kit.root, "mousemove", { clientX: 0, clientY: 32 }));
    canvas.dispatchEvent(gesture(kit.root, "mouseup", {}));
    expect(cells(kit.root)[0]!.style.gridColumn).toBe("1 / span 7");
    expect(cells(kit.root)[0]!.style.gridRow).toBe("1 / span 10");
    expect(kit.isDirty()).toBe(true);

    await shell.saveCurrent();
    await settle();
    const saved = kit.saved.at(-1)?.text ?? "";
    expect(saved).toContain("h: 10");
  });

  it("refuses a size that lands on another cell, and the document is no more changed than before", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    shell.setMode("edit");
    await settle();
    const canvas = kit.root.querySelector<HTMLElement>(".dashboard-canvas")!;
    const grip = kit.root.querySelector<HTMLElement>('[data-resize="scene"]')!;
    grip.dispatchEvent(gesture(kit.root, "mousedown", { clientX: 0, clientY: 0 }));
    canvas.dispatchEvent(gesture(kit.root, "mousemove", { clientX: 40, clientY: 0 }));
    canvas.dispatchEvent(gesture(kit.root, "mouseup", {}));
    // Back the way it was, and flow named as the reason rather than a place nobody can see.
    expect(cells(kit.root)[0]!.style.gridColumn).toBe("1 / span 7");
    expect(kit.root.querySelector(".notice")?.textContent).toContain("flow");
    expect(kit.isDirty()).toBe(false);
  });

  it("holds the formatting palette away, because a board has no caret to act on", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    shell.setMode("edit");
    await settle();
    expect(kit.root.querySelector<HTMLElement>(".format-bar")?.hidden).toBe(true);

    // The same bar over prose is a way of changing meaning, and stays.
    const prose = make();
    FILES["prose.md"] = "# Prose\n\nA paragraph with something in it.\n";
    const other = await open(prose, "prose.md");
    other.setMode("edit");
    await settle();
    expect(prose.root.querySelector<HTMLElement>(".format-bar")?.hidden).toBe(false);
    delete FILES["prose.md"];
  });

  it("shows the file's own text on the verbatim surface, and the board again on the way back", async () => {
    const kit = make();
    const shell = await open(kit, "board.md");
    shell.setMode("edit");
    await settle();
    shell.setSurface("verbatim");
    await settle();
    expect(kit.root.querySelectorAll("textarea").length).toBeGreaterThan(0);
    expect(kit.root.querySelectorAll(".dashboard-canvas")).toHaveLength(0);
    shell.setSurface("rich");
    await settle();
    expect(kit.root.querySelectorAll(".dashboard-canvas")).toHaveLength(1);
  });
});

describe("A broken layout warns at save and does not block it", () => {
  it("names the fault and writes anyway", async () => {
    const kit = make();
    const shell = await open(kit, "broken.md");
    shell.setMode("edit");
    await settle();
    await shell.saveCurrent();
    await settle();
    expect(kit.saved).toHaveLength(1);
    expect(kit.root.querySelector(".notice")?.textContent).toContain("not readable");
  });
});
