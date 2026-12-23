/**
 * Adding a concept from a highlighted selection.
 *
 * The prompt is the part worth pinning down: it is what the harness is handed, and everything the
 * person gets back depends on what it says.
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { conceptPrompt, conceptStageLabel } from "../src/shell/concept.js";
import { Shell } from "../src/shell/shell.js";
import { createDocumentRenderer } from "../src/shell/renderer.js";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/" });
for (const key of [
  "Event", "CustomEvent", "KeyboardEvent", "MouseEvent", "InputEvent", "FocusEvent",
  "DragEvent", "ClipboardEvent", "Selection", "DOMParser", "Range", "Node", "HTMLElement",
  "Element", "Text", "MutationObserver", "getComputedStyle", "getSelection", "addEventListener", "removeEventListener",
] as const) {
  (globalThis as unknown as Record<string, unknown>)[key] = (dom.window as unknown as Record<string, unknown>)[key];
}
(globalThis as unknown as Record<string, unknown>)["document"] = dom.window.document;
(globalThis as unknown as Record<string, unknown>)["window"] = dom.window;

describe("the prompt", () => {
  it("names the words, the document they came from, and what is to be done", () => {
    const prompt = conceptPrompt({
      selection: "the Domain Map",
      from: "system/TTRPG/Technoir/index.md",
      description: "a map of the factions",
    });
    expect(prompt).toContain("knowledge skill");
    expect(prompt).toContain("the Domain Map");
    expect(prompt).toContain("system/TTRPG/Technoir/index.md");
    expect(prompt).toContain("a map of the factions");
    expect(prompt).toContain("relative path");
  });

  it("says nothing about a description that was not given", () => {
    const prompt = conceptPrompt({ selection: "x", from: "a.md", description: "   " });
    expect(prompt).not.toContain("Description given");
  });
});

describe("the button", () => {
  it("is named for what it sends to", () => {
    expect(conceptStageLabel("ask", "FreeHand")).toBe("send to FreeHand");
    expect(conceptStageLabel("queued", "FreeHand")).toBe("queued for FreeHand");
  });
});

describe("the menu and the form", () => {
  interface Offered { document: string; anchor: string; body: string; prompt: string }
  async function shellOver(source: string, offered: Offered[] = []) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const shell = new Shell({
      root: host,
      list: async () => [{ name: "index.md", relativePath: "index.md", isDirectory: false, isDocument: true }],
      read: async () => source,
      render: await createDocumentRenderer(),
      configuration: () => ({ servers: {}, mappings: {} }),
      faultsFor: async () => [],
      hasUnsavedEdits: () => false,
      setUnsavedEdits: () => {},
      resolveLink: async (target: string) => target,
      onOpen: () => {},
      offerConcept: (offer) => { offered.push(offer); },
      harnessName: () => "FreeHand",
    });
    await shell.start();
    return { shell, host, offered };
  }

  /** What jsdom calls a selection: a range over the words. */
  const highlight = (host: HTMLElement, text: string): void => {
    const paragraph = host.querySelector("p")!;
    // The same words highlighted twice are selected twice, not written twice.
    const node =
      Array.from(paragraph.childNodes).find((child) => child.textContent === text) ??
      paragraph.appendChild(globalThis.document.createTextNode(text));
    const selection = globalThis.getSelection()!;
    const range = globalThis.document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, text.length);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  it("offers Add concept when a right-click lands on words", async () => {
    const { host } = await shellOver("# T\n\nword\n");
    highlight(host, "word");
    const menu = host.querySelector<HTMLElement>(".concept-menu")!;
    expect(menu.hidden).toBe(true);

    // Cancelable because a real contextmenu is: only a cancelable event can be answered by us.
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 90 });
    host.querySelector(".document-view")!.dispatchEvent(event);
    // The proof the OS was not left to answer: a right-click that goes unanswered is Look Up's.
    expect(event.defaultPrevented).toBe(true);
    expect(menu.hidden).toBe(false);
    expect(menu.querySelector(".concept-menu-item")!.textContent).toBe("Add concept");
    // Drawn where the click was, not somewhere near it.
    expect(menu.style.left).toBe("40px");
    expect(menu.style.top).toBe("90px");
  });

  it("answers a right-click anywhere in the frame, not only over the words", async () => {
    const { host } = await shellOver("# T\n\nword\n");
    globalThis.getSelection()!.removeAllRanges();
    // The tree, well away from the document pane: still part of the card, and a right-click on
    // the card is answered by the card or not answered at all.
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    host.querySelector(".tree")!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    const entry = host.querySelector<HTMLButtonElement>(".concept-menu-item")!;
    expect(entry.textContent).toBe("Highlight words first");
    expect(entry.disabled).toBe(true);
  });

  it("opens the same menu from the keyboard when the context-menu key is pressed", async () => {
    const { host } = await shellOver("# T\n\nword\n");
    highlight(host, "word");
    // The context menu's own key, on a selection: the menu arrives where the right-click would
    // have put it, under the words themselves.
    host.querySelector(".document-view")!.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true, cancelable: true }),
    );
    expect(host.querySelector<HTMLElement>(".concept-menu")!.hidden).toBe(false);
    expect(host.querySelector(".concept-menu-item")!.textContent).toBe("Add concept");
  });

  it("takes Cmd+Shift+M as the same gesture on keyboards without the menu key", async () => {
    const { host } = await shellOver("# T\n\nword\n");
    highlight(host, "word");
    host.querySelector(".document-view")!.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "m", metaKey: true, shiftKey: true, bubbles: true }),
    );
    expect(host.querySelector<HTMLElement>(".concept-menu")!.hidden).toBe(false);
    expect(host.querySelector(".concept-menu-item")!.textContent).toBe("Add concept");
  });

  it("says what to do next when the menu key is pressed with nothing highlighted", async () => {
    const { host } = await shellOver("# T\n\nword\n");
    globalThis.getSelection()!.removeAllRanges();
    host.querySelector(".document-view")!.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "F10", shiftKey: true, bubbles: true, cancelable: true }),
    );
    const entry = host.querySelector<HTMLButtonElement>(".concept-menu-item")!;
    expect(entry.textContent).toBe("Highlight words first");
    expect(entry.disabled).toBe(true);
  });

  it("leaves the right-click to the textarea being written into", async () => {
    const { host } = await shellOver("# T\n\nword\n");
    // Words in an edit buffer are not the document's words: offering a concept from them anchors
    // a pin to text the saved file never held. The system's own menu is right over a textarea.
    const box = host.ownerDocument.createElement("textarea");
    host.querySelector(".document-view")!.appendChild(box);
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    box.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(host.querySelector<HTMLElement>(".concept-menu")!.hidden).toBe(true);
  });

  it("leaves the keys to the form that holds the keyboard", async () => {
    const { host } = await shellOver("# T\n\nword\n");
    highlight(host, "word");
    host.querySelector(".document-view")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    host.querySelector<HTMLElement>(".concept-menu-item")!.click();
    expect(host.querySelector(".concept-overlay")).not.toBeNull();
    // The form is open; a second menu torn up over it would answer nothing honest.
    host.querySelector(".document-view")!.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true, cancelable: true }),
    );
    expect(host.querySelectorAll(".concept-menu:not([hidden])")).toHaveLength(0);
    expect(host.querySelector(".concept-overlay")).not.toBeNull();
  });

  it("answers a right-click over nothing highlighted with what to do next", async () => {
    const { host } = await shellOver("# T\n\nword\n");
    globalThis.getSelection()!.removeAllRanges();
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    host.querySelector(".document-view")!.dispatchEvent(event);
    // Answered by us and not by the operating system: Look Up waits for a right-click no one took.
    expect(event.defaultPrevented).toBe(true);
    const menu = host.querySelector<HTMLElement>(".concept-menu")!;
    expect(menu.hidden).toBe(false);
    const entry = host.querySelector<HTMLButtonElement>(".concept-menu-item")!;
    expect(entry.textContent).toBe("Highlight words first");
    expect(entry.disabled).toBe(true);
  });

  it("asks for a description in the words the box is for, and names where it goes", async () => {
    const { host } = await shellOver("# T\n\nword\n");
    highlight(host, "word");
    host.querySelector(".document-view")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    host.querySelector<HTMLElement>(".concept-menu-item")!.click();

    const box = host.querySelector<HTMLTextAreaElement>(".concept-box")!;
    expect(box.placeholder).toBe("Enter a description of the concept to add and place");
    expect(host.querySelector(".concept-send")!.textContent).toBe("send to FreeHand");
    expect(host.querySelector<HTMLElement>(".concept-close")).not.toBeNull();
  });

  it("offers the words and closes, and says what it did rather than pretending", async () => {
    const offered: Offered[] = [];
    const { host } = await shellOver("# T\n\nword\n", offered);
    highlight(host, "word");
    host.querySelector(".document-view")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    host.querySelector<HTMLElement>(".concept-menu-item")!.click();

    host.querySelector<HTMLTextAreaElement>(".concept-box")!.value = "a map of things";
    host.querySelector<HTMLElement>(".concept-send")!.click();
    // The button says what has happened once it has: the record is in, and the words in it are
    // the ones asked for.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.querySelector(".concept-send")!.textContent).toBe("queued for FreeHand");
    expect(offered.length).toBe(1);
    const first = offered[0]!;
    expect(first.prompt).toContain("knowledge skill");
    expect(first.prompt).toContain("a map of things");
    expect(first.anchor).toBe("word");
    expect(first.body).toBe("a map of things");

    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(host.querySelector(".concept-overlay")).toBeNull();
  });

  it("closes on Escape, and by its own close mark", async () => {
    const { host } = await shellOver("# T\n\nword\n");
    highlight(host, "word");
    const opened = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    host.querySelector(".document-view")!.dispatchEvent(opened);
    expect(opened.defaultPrevented).toBe(true);
    host.querySelector<HTMLElement>(".concept-menu-item")!.click();
    expect(host.querySelector(".concept-overlay")).not.toBeNull();

    // The window, which is what the form is listening on: a key pressed in the card goes to it.
    dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape" }));
    expect(host.querySelector(".concept-overlay")).toBeNull();

    // Selected again: asking for a concept gave the form focus, and focus leaves the words
    // unselected — in a real card exactly as here.
    highlight(host, "word");
    const reopened = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    host.querySelector(".document-view")!.dispatchEvent(reopened);
    expect(reopened.defaultPrevented).toBe(true);
    host.querySelector<HTMLElement>(".concept-menu-item")!.click();
    host.querySelector<HTMLElement>(".concept-close")!.click();
    expect(host.querySelector(".concept-overlay")).toBeNull();
  });
});
