/**
 * The comment threads: armed by the bar, placed by a selection or a click, answered under their
 * question and taken down whole.
 */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Shell } from "../src/shell/shell.js";
import type { CommentReplyView, ShellDeps } from "../src/shell/shell.js";
import { simpleRenderer } from "../src/shell/renderer.js";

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
  // And the selection itself — the whole placement reads through this one.
  (globalThis as unknown as { getSelection?: () => Selection }).getSelection =
    () => dom.window.getSelection() as Selection;
  const root = dom.window.document.getElementById("app")!;
  const shell = new Shell({
    root,
    list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
    read: async () => "# Root\n\nThe city never sleeps.\n",
    render: simpleRenderer,
    configuration: () => ({ servers: {}, mappings: {} }),
    faultsFor: async () => [],
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
    ...overrides,
  });
  return { dom, shell, root };
}

const settle = async (times = 20): Promise<void> => {
  for (let i = 0; i < times; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

const control = (root: HTMLElement, role: string): HTMLElement =>
  root.querySelector<HTMLElement>(`[data-role="${role}"]`)!;

/** Arm, select the rendered words, and release the button over them. */
async function place(root: HTMLElement): Promise<Selection> {
  control(root, "comment").click(); // armed
  const para = root.querySelector(".document-view p");
  expect(para, "the fixture should have rendered prose").not.toBeNull();
  const text = para!.firstChild;
  const selection = root.ownerDocument.defaultView!.getSelection()!;
  selection.setBaseAndExtent(text!, 0, text!, 4);
  // Released over the words themselves: a placement listens for presses that began somewhere.
  para!.dispatchEvent(new root.ownerDocument.defaultView!.MouseEvent("mouseup", { bubbles: true }));
  return selection;
}

describe("arming the door", () => {
  it("the control says what arming means, and the pointer knows it", async () => {
    const armed = make();
    await armed.shell.start();
    control(armed.root, "comment").click();
    expect(control(armed.root, "comment").getAttribute("aria-label")).toBe("Stop adding comments");
    expect(armed.root.querySelector('[data-comment-mode="on"]')).not.toBeNull();
    control(armed.root, "comment").click();
    expect(control(armed.root, "comment").getAttribute("aria-label")).toBe("Add a comment");
    expect(armed.root.querySelector('[data-comment-mode="on"]')).toBeNull();
  });

  it("rides the pointer with a mark while armed, and leaves no trace when put down", async () => {
    const made = make();
    await made.shell.start();
    control(made.root, "comment").click();
    const badge = made.dom.window.document.querySelector<HTMLElement>(".comment-cursor-badge");
    expect(badge, "an armed mode should announce itself beside the pointer").not.toBeNull();
    made.root.ownerDocument.defaultView!.dispatchEvent(
      new made.dom.window.MouseEvent("mousemove", { clientX: 120, clientY: 60, bubbles: true }));
    expect(badge?.style.left).toBe("134px");
    expect(badge?.style.top).toBe("78px");
    control(made.root, "comment").click();
    expect(made.dom.window.document.querySelector(".comment-cursor-badge")).toBeNull();
    // A stray move after the door is closed must not resurrect anything.
    made.root.ownerDocument.defaultView!.dispatchEvent(
      new made.dom.window.MouseEvent("mousemove", { clientX: 1, clientY: 2, bubbles: true }));
    expect(made.dom.window.document.querySelector(".comment-cursor-badge")).toBeNull();
  });

  it("stays shut while disarmed: a release places nothing", async () => {
    const made = make();
    await made.shell.start();
    const para = made.root.querySelector(".document-view p");
    const win = made.root.ownerDocument.defaultView!;
    const selection = win.getSelection()!;
    selection.setBaseAndExtent(para!.firstChild!, 0, para!.firstChild!, 4);
    para!.dispatchEvent(new win.MouseEvent("mouseup", { bubbles: true }));
    expect(made.root.querySelector(".comment-thread")).toBeNull();
  });
});

describe("a thread asked for", () => {
  it("opens where the words were, quoting them, and sends what is written to the harness", async () => {
    const asked: { document: string; anchor: string; body: string }[] = [];
    let nextId = 0;
    const replies: CommentReplyView[][] = [[]];
    const made = make({
      sendComment: async (ask) => { asked.push(ask); nextId += 1; return `c${nextId}`; },
      fetchReplies: async () => replies.shift() ?? [],
      commentPollIntervalMs: 5,
    });
    await made.shell.start();
    await place(made.root);
    const thread = made.root.querySelector<HTMLElement>(".comment-thread");
    expect(thread, "a dragged selection should open a thread").not.toBeNull();
    expect(thread?.querySelector(".comment-anchor")?.textContent).toBe("The");
    const input = thread?.querySelector<HTMLTextAreaElement>(".comment-input")!;
    input.value = "why does it never sleep?";
    (thread?.querySelector(".comment-send") as HTMLButtonElement).click();
    await settle();
    expect(asked).toHaveLength(1);
    expect(asked[0]?.document).toBe("index.md");
    expect(asked[0]?.anchor).toBe("The");
    expect(asked[0]?.body).toBe("why does it never sleep?");
    expect(thread?.querySelector(".comment-me")?.textContent).toBe("why does it never sleep?");
    expect(thread?.querySelector(".comment-status")?.textContent).toMatch(/waiting/i);
  });

  it("gathers the answer under the question as it arrives", async () => {
    // A scripted board: silence for a moment, then an answer under c7.
    let calls = 0;
    const scripted = make({
      sendComment: async () => "c7",
      commentPollIntervalMs: 5,
      fetchReplies: async () => {
        calls += 1;
        return calls >= 3 ? [{ commentId: "c7", text: "because the merge never ended." }] : [];
      },
    });
    await scripted.shell.start();
    await place(scripted.root);
    const thread = scripted.root.querySelector<HTMLElement>(".comment-thread")!;
    thread.querySelector<HTMLTextAreaElement>(".comment-input")!.value = "why?";
    (thread.querySelector(".comment-send") as HTMLButtonElement).click();
    for (let i = 0; i < 40 && !scripted.root.querySelector(".comment-harness"); i++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const bubble = scripted.root.querySelector(".comment-harness");
    expect(bubble?.textContent).toBe("because the merge never ended.");
  });

  it("close takes the thread off the screen and its records off the board", async () => {
    const dropped: string[] = [];
    const made = make({
      sendComment: async () => "c9",
      fetchReplies: async () => [],
      dropComment: async (id) => { dropped.push(id); },
      commentPollIntervalMs: 5,
    });
    await made.shell.start();
    await place(made.root);
    const thread = made.root.querySelector<HTMLElement>(".comment-thread")!;
    thread.querySelector<HTMLTextAreaElement>(".comment-input")!.value = "gone soon";
    (thread.querySelector(".comment-send") as HTMLButtonElement).click();
    await settle();
    (thread.querySelector(".comment-close") as HTMLButtonElement).click();
    await settle();
    expect(made.root.querySelector(".comment-thread")).toBeNull();
    expect(dropped).toEqual(["c9"]);
  });
});
