/**
 * Pins on a document.
 *
 * The shape is borrowed from how open-artifacts places comments and nothing of theirs is used, so
 * what is worth pinning down is that ours stands alone: a pin is anchored to words, drawn over
 * them, and hidden until someone asks to see it.
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { PinStore, drawPins } from "../src/shell/pins.js";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/" });
for (const key of ["Event","CustomEvent","KeyboardEvent","MouseEvent","Node","HTMLElement","Text","DOMParser","TreeWalker"] as const) {
  (globalThis as unknown as Record<string, unknown>)[key] = (dom.window as unknown as Record<string, unknown>)[key];
}
(globalThis as unknown as Record<string, unknown>)["document"] = dom.window.document;

describe("the store", () => {
  it("places a pin on the words it was given", () => {
    const store = new PinStore();
    const pin = store.add({ document: "index.md", anchor: "  the Domain Map  ", body: " a map " });
    expect(pin.anchor).toBe("the Domain Map");
    expect(pin.body).toBe("a map");
    expect(store.on("index.md").length).toBe(1);
    expect(store.on("other.md").length).toBe(0);
  });

  it("lists them oldest first, which is the order they were made in", () => {
    const store = new PinStore();
    store.add({ document: "a.md", anchor: "one", body: "" });
    store.add({ document: "a.md", anchor: "two", body: "" });
    expect(store.on("a.md").map((pin) => pin.anchor)).toEqual(["one", "two"]);
  });

  it("starts hidden, because a document covered in marks nobody asked for has been changed", () => {
    const store = new PinStore();
    expect(store.visible).toBe(false);
    expect(store.toggle()).toBe(true);
    expect(store.toggle()).toBe(false);
  });
});

describe("drawing", () => {
  const pane = (html: string): HTMLElement => {
    const root = globalThis.document.createElement("div");
    root.innerHTML = html;
    return root;
  };

  it("wraps the words rather than marking beside them", () => {
    const store = new PinStore();
    store.add({ document: "a.md", anchor: "Domain Map", body: "factions" });
    const root = pane("<p>See the Domain Map below.</p>");
    drawPins(root, store.on("a.md"), true);
    const mark = root.querySelector<HTMLElement>("mark.pin");
    expect(mark?.textContent).toBe("Domain Map");
    // Not "pin-1": the store numbers pins from one counter for the whole process, and a test that
    // asserted the number would be asserting the order the tests ran in.
    expect(mark?.getAttribute("data-pin")).toMatch(/^pin-\d+$/);
    expect(root.textContent).toBe("See the Domain Map below.");
  });

  it("draws nothing while they are hidden, and takes the marks away again", () => {
    const store = new PinStore();
    store.add({ document: "a.md", anchor: "Domain Map", body: "" });
    const root = pane("<p>the Domain Map</p>");
    drawPins(root, store.on("a.md"), true);
    expect(root.querySelectorAll("mark.pin").length).toBe(1);
    drawPins(root, store.on("a.md"), false);
    expect(root.querySelectorAll("mark.pin").length).toBe(0);
    // The words are the document's and come back whole.
    expect(root.textContent).toBe("the Domain Map");
  });

  it("marks the first of the words and leaves the rest alone", () => {
    const store = new PinStore();
    store.add({ document: "a.md", anchor: "word", body: "" });
    const root = pane("<p>word word</p>");
    drawPins(root, store.on("a.md"), true);
    expect(root.querySelectorAll("mark.pin").length).toBe(1);
  });

  it("leaves words that are not there alone", () => {
    const store = new PinStore();
    store.add({ document: "a.md", anchor: "absent", body: "" });
    const root = pane("<p>present</p>");
    drawPins(root, store.on("a.md"), true);
    expect(root.querySelectorAll("mark.pin").length).toBe(0);
    expect(root.textContent).toBe("present");
  });
});
