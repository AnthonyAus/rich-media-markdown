import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";

const dom = new JSDOM("<!doctype html><html><body><div id='editor'></div></body></html>");
for (const key of [
  "window", "document", "DOMParser", "Node", "HTMLElement", "Element", "Text",
  "Range", "MutationObserver", "getComputedStyle",
] as const) {
  const value = (dom.window as unknown as Record<string, unknown>)[key];
  if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value;
}

const { Editor, rootCtx, parserCtx, serializerCtx } = await import("@milkdown/core");
const { commonmark } = await import("@milkdown/preset-commonmark");
const { commonmarkWithOurCodeBlock } = await import("../src/editor/preset.js");

async function boot(parts: unknown[]) {
  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, globalThis.document.getElementById("editor"));
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .use(parts as any)
    .create();
  const roundTrip = (markdown: string) =>
    editor.action((ctx) => {
      const parse = ctx.get(parserCtx);
      const serialise = ctx.get(serializerCtx);
      return serialise(parse(markdown));
    });
  return { editor, roundTrip };
}

describe("the preset's code block", () => {
  it("drops everything after the language — the finding T16 recorded", async () => {
    const { roundTrip } = await boot(commonmark);
    expect(roundTrip("```d2 app=isometric\nA -> B\n```\n")).toBe("```d2\nA -> B\n```\n");
  });
});

describe("our code block", () => {
  it("keeps the info string's attributes through a round trip", async () => {
    const { roundTrip } = await boot(commonmarkWithOurCodeBlock());
    expect(roundTrip("```d2 app=isometric\nA -> B\n```\n")).toBe("```d2 app=isometric\nA -> B\n```\n");
  });

  it("leaves a plain fence exactly as it was", async () => {
    const { roundTrip } = await boot(commonmarkWithOurCodeBlock());
    expect(roundTrip("```mermaid\nflowchart LR\n```\n")).toBe("```mermaid\nflowchart LR\n```\n");
  });

  it("keeps several attributes in the order they were written", async () => {
    const { roundTrip } = await boot(commonmarkWithOurCodeBlock());
    const source = "```d2 app=isometric theme=dark\nA -> B\n```\n";
    expect(roundTrip(source)).toBe(source);
  });

  it("round-trips nested ticks inside a four-tick fence", async () => {
    const { roundTrip } = await boot(commonmarkWithOurCodeBlock());
    const nested = "````d2 app=isometric\n```\nx\n```\n````\n";
    expect(roundTrip(nested)).toBe(nested);
  });

  it("adds the trailing newline a document needs, and nothing else", async () => {
    const { roundTrip } = await boot(commonmarkWithOurCodeBlock());
    // A fence that ends the file without a newline comes back with one. Markdown wants
    // it, and it is the only change the round trip makes here.
    expect(roundTrip("```d2 app=isometric\nA -> B\n```")).toBe("```d2 app=isometric\nA -> B\n```\n");
  });

  it("NORMALISES CRLF — a known loss, and the write path's problem", async () => {
    const { roundTrip } = await boot(commonmarkWithOurCodeBlock());
    // Recorded rather than hoped away: milkdown's serialiser writes LF whatever the
    // document held. T13's byte-fidelity promise therefore cannot be kept by round-tripping
    // a document through the editor; the write path has to preserve the file's own line
    // endings around whatever changed. See add-source-editing.
    expect(roundTrip("# Title\r\n\r\n```d2 app=isometric\r\nA -> B\r\n```\r\n")).toBe(
      "# Title\n\n```d2 app=isometric\nA -> B\n```\n",
    );
  });

  it("preserves an unmodelled language's source byte for byte", async () => {
    const { roundTrip } = await boot(commonmarkWithOurCodeBlock());
    const source = "```weird-lang app=x\n  indented\n\ttabbed\n```\n";
    expect(roundTrip(source)).toBe(source);
  });
});
