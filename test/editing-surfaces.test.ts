/**
 * The two surfaces a document is edited through, and what crossing between them owes.
 *
 * Each `it` names the requirement in `specs/editing-surfaces/spec.md` it proves, so a failure here
 * says which promise broke rather than which line did.
 */

import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Shell } from "../src/shell/shell.js";
import type { ShellDeps } from "../src/shell/shell.js";
import { simpleRenderer } from "../src/shell/renderer.js";

/**
 * Windows endings and no trailing newline: the two things a careless round trip changes without
 * being asked to. Both are held here rather than only in `test/crlf-documents.test.ts`, because
 * these are the crossings that carry them.
 */
const FIDELITY = "# Root\r\n\r\n```d2 app=isometric\r\nA -> B\r\n```\r\nTail with no newline at end";

/**
 * The same document as an editable area holds it. A `<textarea>` folds `\r\n` into `\n` as a
 * matter of course — every browser does, and it is the platform's rule rather than ours — so what
 * the element shows is this, while what the surface *writes* is the file's own bytes. That last
 * part is proved end to end in `test/crlf-documents.test.ts`.
 */
const IN_FIELD = FIDELITY.replaceAll("\r\n", "\n");

/** Front matter, which is not prose and which no rendering of it may quietly consume. */
const FRONT_MATTERED = "---\r\ntitle: A note\r\nokf_version: \"0.3\"\r\n---\r\n\r\n# Body\r\n";

const FILES: Record<string, string> = {
  "index.md": "# Root\n\nSee [One](notes/one.md).\n",
  "notes/one.md": "# One\n\n```d2 app=isometric\nA -> B\n```\n",
  "plain.md": FIDELITY,
};

function make(overrides: Partial<ShellDeps> = {}) {
  const dom = new JSDOM(`<!doctype html><body><div id="app"></div></body>`, { url: "https://h.test/" });
  (globalThis as never as { window: unknown }).window = dom.window;
  (globalThis as never as { document: unknown }).document = dom.window.document;
  // A real editor needs the document's own constructors, and without them it fails to start and
  // falls back to view mode in the middle of a test that was never about modes.
  for (const name of [
    "window", "Event", "CustomEvent", "KeyboardEvent", "MouseEvent", "InputEvent", "FocusEvent",
    "DragEvent", "ClipboardEvent", "Range", "Node", "HTMLElement", "MutationObserver",
    "getComputedStyle", "Selection",
  ] as const) {
    const value = (dom.window as unknown as Record<string, unknown>)[name];
    if (value !== undefined) (globalThis as Record<string, unknown>)[name] = value;
  }
  // Placement reads the selection through this one; without it a click places nothing anywhere.
  (globalThis as unknown as { getSelection?: () => Selection }).getSelection =
    () => dom.window.getSelection() as Selection;
  let unsaved = false;
  const saved: { path: string; text: string; expected?: { size: number; mtimeMs: number } }[] = [];
  const marks: string[] = [];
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
    hasUnsavedEdits: () => unsaved,
    setUnsavedEdits: (dirty: boolean) => {
      unsaved = dirty;
    },
    versionOf: (relativePath: string) => ({ size: FILES[relativePath]?.length ?? 0, mtimeMs: 1 }),
    save: async (relativePath, text, expected) => {
      saved.push({ path: relativePath, text, expected });
      return { written: true };
    },
    acquireEdit: async (relativePath: string) => {
      marks.push(`take:${relativePath}`);
      return undefined;
    },
    releaseEdit: async (relativePath: string) => {
      marks.push(`release:${relativePath}`);
    },
    ...overrides,
  } satisfies ShellDeps);
  return { dom, shell, root, saved, marks, isDirty: () => unsaved };
}

const settle = async (times = 12): Promise<void> => {
  for (let i = 0; i < times; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

const control = (root: HTMLElement, role: string): HTMLElement =>
  root.querySelector<HTMLElement>(`.command-bar button[data-role="${role}"]`)!;

const field = (root: HTMLElement): HTMLTextAreaElement =>
  root.querySelector<HTMLTextAreaElement>("textarea.text-surface")!;

const switchTo = async (shell: Shell, surface: "rich" | "verbatim"): Promise<void> => {
  shell.setSurface(surface);
  await settle();
};

const root_cards = (kit: ReturnType<typeof make>): number =>
  kit.root.querySelectorAll(".document-view .card").length;

/** The same opening walk on whichever document the case is about. */
const openPlainFrom = async (kit: ReturnType<typeof make>, path: string): Promise<Shell> => {
  const { shell } = kit;
  await shell.start();
  await shell.open(path);
  await settle();
  shell.setMode("edit");
  await settle();
  return shell;
};

const openPlain = async (kit: ReturnType<typeof make>): Promise<Shell> => openPlainFrom(kit, "plain.md");

describe("Edit Mode has two surfaces", () => {
  it("shows rendered meaning first, and the document's own text when the other is chosen", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    expect(shell.currentSurface).toBe("rich");
    expect(field(kit.root), "the rich surface is not a text field").toBeFalsy();

    await switchTo(shell, "verbatim");
    expect(shell.currentSurface).toBe("verbatim");
    expect(field(kit.root).value).toBe(IN_FIELD);
    expect(control(kit.root, "surface").dataset["surface"]).toBe("verbatim");
    expect(
      control(kit.root, "surface").getAttribute("aria-label"),
      "named for what a click will do",
    ).toBe("Show the document rendered");
  });

  it("offers nothing outside edit mode", async () => {
    const kit = make();
    await kit.shell.start();
    expect(kit.shell.currentMode).toBe("view");
    kit.shell.setMode("view");
    expect(control(kit.root, "surface").hidden).toBe(true);
  });
});

describe("A document opens on the surface used last", () => {
  it("comes back on the surface it was last edited through", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    shell.setMode("view");
    await settle();
    shell.setMode("edit");
    await settle();
    expect(shell.currentSurface).toBe("verbatim");
    expect(field(kit.root).value).toBe(IN_FIELD);
  });

  it("opens a document nobody edited yet on the rich surface", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    await shell.open("index.md");
    await settle();
    shell.setMode("edit");
    await settle();
    expect(shell.currentSurface).toBe("rich");
  });
});

describe("Crossing between surfaces keeps every word", () => {
  it("hands an unedited document over byte for byte, whatever the file's endings", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    // The splice joins blocks with a blank line and ends a document with a newline. Handing this
    // file over through it would rewrite bytes nobody touched, so nothing is spliced when nothing
    // was edited.
    expect(field(kit.root).value).toBe(IN_FIELD);
    await switchTo(shell, "rich");
    await switchTo(shell, "verbatim");
    expect(field(kit.root).value).toBe(IN_FIELD);
  });

  it("carries words typed on one surface through the other and back", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    box.value = `${FIDELITY}\n\nA paragraph typed verbatim.\n`;
    box.dispatchEvent(new kit.dom.window.Event("input", { bubbles: true }));
    await settle();

    await switchTo(shell, "rich");
    await switchTo(shell, "verbatim");
    expect(field(kit.root).value).toContain("A paragraph typed verbatim.");
  });
});

describe("Choosing a surface is not an edit", () => {
  it("leaves Save unavailable after a crossing", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    await switchTo(shell, "rich");
    expect(kit.isDirty()).toBe(false);
    expect(control(kit.root, "save").getAttribute("aria-disabled")).toBe("true");
  });

  it("marks the document changed when typing happens on either surface", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    box.value = `${box.value}changed`;
    box.dispatchEvent(new kit.dom.window.Event("input", { bubbles: true }));
    await settle();
    expect(kit.isDirty()).toBe(true);
    expect(control(kit.root, "save").getAttribute("aria-disabled")).toBe("false");
    expect(control(kit.root, "save").getAttribute("aria-label")).toBe("Save (unsaved)");
  });
});

describe("A save from the verbatim surface writes what it shows", () => {
  it("writes the bytes on screen, unchanged", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    const edited = box.value.replace("A -> B", "A -> C");
    box.value = edited;
    box.dispatchEvent(new kit.dom.window.Event("input", { bubbles: true }));
    await settle();

    control(kit.root, "save").click();
    await settle();
    expect(kit.saved.length).toBe(1);
    // What left is the document's own bytes with the edit in them: the endings put back the way the
    // file wrote them, no trailing newline invented, and nothing else touched.
    expect(kit.saved[0]!.text).toBe(edited.replaceAll("\n", "\r\n"));
    expect(kit.saved[0]!.text.endsWith("\n"), "no newline was added").toBe(false);
    expect(kit.saved[0]!.text).toContain("A -> C");
  });
});

describe("Undo belongs to one surface", () => {
  it("steps back over its own changes and stops saying so", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    const before = box.value;

    box.value = `${box.value} second`;
    box.dispatchEvent(new kit.dom.window.Event("input", { bubbles: true }));
    box.dispatchEvent(
      new kit.dom.window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
    );
    await settle();
    expect(box.value, "undo steps back over the typing").toBe(before);

    // Nothing behind it now: it says so rather than doing nothing quietly.
    box.dispatchEvent(
      new kit.dom.window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
    );
    await settle();
    expect(kit.root.querySelector(".notice")?.textContent).toBe(
      "There is nothing left to undo on this surface.",
    );
  });
});

describe("The keystrokes that mean something here stay here", () => {
  it("keeps the chrome's handlers off what is typed in the field", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    const before = box.value;

    // Escape is the chrome's key — it stops comment placement — and a right-click opens the concept
    // menu. Neither may reach past a field the person is writing into.
    box.dispatchEvent(new kit.dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    box.dispatchEvent(
      new kit.dom.window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
    );
    await settle();
    expect(box.value, "the document is untouched").toBe(before);
    expect(
      kit.root.querySelector(".concept-menu:not([hidden])"),
      "no menu opened over the field",
    ).toBeFalsy();
  });
});

describe("The edit mark belongs to edit mode, not to a surface", () => {
  it("is taken once for the edit and kept across crossings", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    await switchTo(shell, "rich");
    expect(kit.marks.filter((m) => m.startsWith("take:"))).toEqual(["take:plain.md"]);
    expect(kit.marks.filter((m) => m.startsWith("release:"))).toEqual([]);
  });
});

describe("A switch hands over the keyboard", () => {
  it("puts focus in the surface just chosen", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    expect(kit.dom.window.document.activeElement).toBe(field(kit.root));
  });
});

describe("A switch keeps the person where they were", () => {
  it("puts the caret back where this surface left it in this document", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    box.setSelectionRange(5, 5);
    box.dispatchEvent(new kit.dom.window.Event("select", { bubbles: true }));

    // Away and back: the field is a new one, so what brings the caret back is the memory of where
    // this surface left it rather than anything the element kept for itself.
    await switchTo(shell, "rich");
    await switchTo(shell, "verbatim");
    expect(field(kit.root).selectionStart).toBe(5);
  });
});

describe("A save refuses over a file that moved, from either surface", () => {
  it("offers the choice rather than writing over it", async () => {
    const kit = make({
      save: async () => ({ written: false, bothVersions: true, message: "The file moved; choose." }),
    });
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    box.value = `${box.value}edited`;
    box.dispatchEvent(new kit.dom.window.Event("input", { bubbles: true }));
    await settle();

    control(kit.root, "save").click();
    await settle();
    expect(kit.saved.length).toBe(0);
    expect(kit.root.querySelector(".notice")?.textContent).toBe("The file moved; choose.");
  });
});

describe("Undo belongs to one surface", () => {
  it("is gone when edit mode is left, as it never survived a reload", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    box.value = `${box.value} typed`;
    box.dispatchEvent(new kit.dom.window.Event("input", { bubbles: true }));
    await settle();

    shell.setMode("view");
    await settle();
    shell.setMode("edit");
    await settle();
    // A fresh surface, and with it a fresh history: leaving edit mode takes the words back with it,
    // exactly as a reload does.
    expect(field(kit.root), "reopened on the surface it was last used on").toBeTruthy();
    field(kit.root).dispatchEvent(
      new kit.dom.window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
    );
    await settle();
    expect(kit.root.querySelector(".notice")?.textContent).toBe(
      "There is nothing left to undo on this surface.",
    );
  });
});

describe("Crossing between surfaces keeps every word", () => {
  it("leaves the rich surface editing the words the last surface handed over", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    box.value = `${box.value}\nA paragraph written verbatim.\n`;
    box.dispatchEvent(new kit.dom.window.Event("input", { bubbles: true }));
    await settle();

    // Back to the rich surface, where the document is parsed again — and a save from there has to
    // splice against *that* text. A layout still pointing at the file as it was read would write
    // the old bytes and lose the paragraph nobody can see any more.
    await switchTo(shell, "rich");
    control(kit.root, "save").click();
    await settle();
    expect(kit.saved[0]!.text).toContain("A paragraph written verbatim.");
    expect(kit.saved.length).toBe(1);
  });

  it("does not let one surface undo into the other", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    box.value = `${box.value} typed`;
    box.dispatchEvent(new kit.dom.window.Event("input", { bubbles: true }));
    await settle();

    await switchTo(shell, "rich");
    await switchTo(shell, "verbatim");
    // The words are still here — a crossing carries them — but no undo reaches back over them:
    // this surface started clean, and says so rather than silently doing nothing.
    field(kit.root).dispatchEvent(
      new kit.dom.window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
    );
    await settle();
    expect(field(kit.root).value).toContain("typed");
    expect(kit.root.querySelector(".notice")?.textContent).toBe(
      "There is nothing left to undo on this surface.",
    );
  });
});

describe("No app mounts while a document is being edited", () => {
  it("keeps fences as source on both surfaces and releases nothing by crossing", async () => {
    let mounted = 0;
    let tornDown = 0;
    const kit = make({
      mount: async () => {
        mounted += 1;
      },
      teardownCard: () => {
        tornDown += 1;
      },
    });
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    await switchTo(shell, "rich");
    await switchTo(shell, "verbatim");
    expect(mounted, "nothing mounted while editing").toBe(0);
    expect(tornDown, "no grant given up by a crossing").toBe(0);
    expect(root_cards(kit), "no card wrapper built on the verbatim surface").toBe(0);
    // Leaving edit mode is where mounting belongs, and the document comes back rendered.
    shell.setMode("view");
    await settle();
    expect(kit.root.querySelectorAll(".document-view .card").length).toBeGreaterThan(0);
  });

  it("leaves a codeblock's preference editable as ordinary text, and writes it back", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    const box = field(kit.root);
    box.value = box.value.replace("```d2", "```d2 extra=token");
    box.dispatchEvent(new kit.dom.window.Event("input", { bubbles: true }));
    await settle();
    control(kit.root, "save").click();
    await settle();
    // The token arrived beside the preference already there rather than replacing it: an info
    // string is edited as text, and every word in it is the document's own.
    expect(kit.saved[0]!.text).toContain("```d2 extra=token app=isometric\r\n");
  });
});

describe("Crossing between surfaces keeps every word", () => {
  it("carries a block the rich surface cannot represent through untouched", async () => {
    const kit = make({ read: async () => FRONT_MATTERED });
    const shell = await openPlainFrom(kit, "plain.md");
    await switchTo(shell, "verbatim");
    expect(field(kit.root).value).toContain("---");
    control(kit.root, "save").click();
    await settle();
    expect(kit.saved[0]!.text).toBe(FRONT_MATTERED);
  });
});

describe("Comments belong to the rendered surface", () => {
  it("says why, arms nothing, and leaves the threads alone", async () => {
    const kit = make();
    const shell = await openPlain(kit);
    await switchTo(shell, "verbatim");
    control(kit.root, "comment").click();
    await settle();
    expect(kit.root.querySelector(".notice")?.textContent).toBe(
      "A comment is placed on the rendered document; switch to the rich surface first.",
    );
    expect(control(kit.root, "comment").getAttribute("aria-pressed")).toBe("false");
  });
});

describe("threads outlive the crossings between surfaces", () => {
  it("keeps a thread where its words were, and will not be armed from the field", async () => {
    const made = make({
      read: async () => "# Root\n\nThe city never sleeps.\n",
      sendComment: async () => "c1",
      fetchReplies: async () => [],
      // Not polled: a thread that refreshes itself mid-assertion would prove nothing either way.
      commentPollIntervalMs: 600_000,
    });
    await made.shell.start();
    // Placed while reading, before Edit Mode is entered at all — the ordinary order of events.
    control(made.root, "comment").click();
    const para = made.root.querySelector<HTMLElement>(".document-view p");
    expect(para).not.toBeNull();
    const win = made.root.ownerDocument.defaultView!;
    win.getSelection()?.setBaseAndExtent(para!.firstChild!, 0, para!.firstChild!, 4);
    para!.dispatchEvent(new win.MouseEvent("mouseup", { bubbles: true }));
    await settle();
    const thread = made.root.querySelector<HTMLElement>(".comment-thread");
    expect(thread, "the words were asked about").not.toBeNull();
    expect(thread?.querySelector(".comment-anchor")?.textContent).toBe("The");

    // Two crossings, both directions: a thread lives beside the pane, not inside it.
    await made.shell.setMode("edit");
    await settle();
    made.shell.setSurface("verbatim");
    await settle();
    made.shell.setSurface("rich");
    await settle();
    expect(made.root.querySelectorAll(".comment-thread"), "still standing").toHaveLength(1);
    expect(made.root.querySelector(".comment-thread .comment-anchor")?.textContent).toBe("The");

    // And arming from the field asks for the rendered surface instead of silently doing nothing.
    // Putting the words back as they were found: the mode was armed to place the thread, and an
    // armed mode would be answered by a toggle rather than by the refusal under test.
    if (control(made.root, "comment").getAttribute("aria-pressed") === "true") {
      control(made.root, "comment").click();
      await settle();
    }
    made.shell.setSurface("verbatim");
    await settle();
    expect(made.root.querySelector("textarea.text-surface"), "the field holds the keyboard").toBeTruthy();
    control(made.root, "comment").click();
    await settle();
    expect(control(made.root, "comment").getAttribute("aria-pressed"), "nothing was armed").toBe("false");
    expect(made.root.querySelector(".notice")?.textContent).toBe(
      "A comment is placed on the rendered document; switch to the rich surface first.",
    );
  });
});

describe("the rich surface keeps its own place too", () => {
  /** How far into the pane the caret sits, counted the way the shell counts it. */
  function caretOffset(root: HTMLElement): number | undefined {
    const pane = root.querySelector<HTMLElement>(".document-view");
    const selection = globalThis.getSelection?.();
    // Null and absent both mean there is no caret to measure: a frame that has not been focused
    // answers with neither, and guessing would put the assertion in league with a coin toss.
    if (pane == null || selection == null || selection.rangeCount === 0) return undefined;
    // Declared as it behaves rather than as the typings claim: an unfocused frame answers here
    // with a null it does not advertise.
    const anchor: Node | null = selection.anchorNode;
    if (anchor === null || !pane.contains(anchor)) return undefined;
    const range = root.ownerDocument.defaultView!.document.createRange();
    range.selectNodeContents(pane);
    range.setEnd(anchor, selection.anchorOffset);
    return range.toString().length;
  }

  it("puts the caret back in the same words on the rendered side", async () => {
    const kit = make({ read: async () => "# Root\n\nThe city never sleeps.\n" });
    const shell = await openPlain(kit);
    shell.setMode("edit");
    await settle();
    const para = kit.root.querySelector<HTMLElement>(".ProseMirror p");
    expect(para, "a paragraph to sit the caret in").not.toBeNull();
    const win = kit.root.ownerDocument.defaultView!;
    // Seven characters in: "The ci|ty never sleeps." — a place mid-word, where an off-by-one would
    // be visible as a caret that has wandered into the word before or after.
    win.getSelection()?.setBaseAndExtent(para!.firstChild!, 7, para!.firstChild!, 7);
    const put = caretOffset(kit.root);
    expect(put, "the caret was measured where it was put").toBeGreaterThan(0);

    // Away and back. The pane is rebuilt from the document's own bytes on the way, so what returns
    // the caret is the count the shell kept, not anything the new nodes remember.
    await switchTo(shell, "verbatim");
    await settle();
    expect(field(kit.root), "the field holds the keyboard while away").toBeTruthy();
    await switchTo(shell, "rich");
    await settle();
    expect(caretOffset(kit.root), "in the same words as before").toBe(put);
  });
});

describe("a document somebody else holds", () => {
  it("says so afterwards, because saying it before would be erased by the render", async () => {
    const held = '"editing-surfaces.md" is being edited by 3ea18f08 since now.';
    const kit = make({ acquireEdit: async () => held });
    await openPlain(kit);
    control(kit.root, "mode").click();
    await settle();

    expect(kit.shell.currentMode, "back out of edit mode").toBe("view");
    expect(kit.root.querySelector(".notice")?.textContent, "and told about it").toBe(held);
    expect(control(kit.root, "abort").hidden, "nothing to abandon").toBe(true);
    expect(control(kit.root, "surface").hidden, "nothing to choose between").toBe(true);
  });
});
