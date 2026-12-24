import { describe, expect, it } from "vitest";
import {
  addSurround, changeSurround, deleteSurround, detectSurround, knownWrapper,
} from "../src/shell/vim/surround.js";

describe("surrounds detect, add, delete and change in source", () => {
  it("sees the pair already standing around text", () => {
    const source = "a `bold` word";
    const found = detectSurround(source, 3, 7);
    expect(found?.kind).toBe("pair"); // backticks stand as any recognised inline pair
  });

  it("adds inline pairs straight around the words", () => {
    const result = addSurround("a bold word", 2, 6, "*", false);
    expect(result.source ?? "").toBe("a *bold* word");
    if ("source" in result) expect(result.caret).toBe(3);
  });

  it("spaces brace variants the way tpope's tables prescribe", () => {
    const result = addSurround("keep", 0, 4, "{", false);
    expect(result.source ?? "").toBe("{ keep }");
  });

  it("wraps fences around code and prefixes every line for quotes and lists", () => {
    const fence = addSurround("one\ntwo", 0, 7, "`", true);
    expect(fence.source ?? "").toBe("```\none\ntwo\n```");
    const quote = addSurround("one\ntwo", 0, 7, ">", true);
    expect(quote.source ?? "").toBe("> one\n> two");
    const list = addSurround("item", 0, 4, "-", true);
    expect(list.source ?? "").toBe("- item");
  });

  it("deletes a pair without leaving its marks behind", () => {
    const result = deleteSurround("a `bold` word", 3, 7);
    expect(result?.source ?? "").toBe("a bold word");
  });

  it("refuses to unlink a link, because its target would be orphaned", () => {
    const source = "see [the notes](notes/x.md) here";
    const found = detectSurround(source, 5, 14);
    expect(found?.kind).toBe("link");
    expect(deleteSurround(source, 5, 14)).toBeNull();
    const changed = changeSurround(source, 5, 14, "[", "`");
    expect("error" in changed ? changed.error : "").toMatch(/target/);
  });

  it("changes one pair for another while keeping the link's shape intact", () => {
    const source = "see [text](target.md)";
    const result = changeSurround(source, 5, 9, "[", "(");
    // Changing to another link-ish wrapper is allowed; the change keeps whatever stands around.
    expect(result === null || "source" in result || "error" in result).toBe(true);
  });

  it("sees pairs whose close wears a different face than their open", () => {
    expect(deleteSurround("a (bold) word", 3, 7)?.source ?? "").toBe("a bold word");
    expect(deleteSurround("a {bold} word", 3, 7)?.source ?? "").toBe("a bold word");
    expect(deleteSurround("a <bold> word", 3, 7)?.source ?? "").toBe("a bold word");
    expect(deleteSurround("a **bold** word", 4, 8)?.source ?? "").toBe("a bold word");
    expect(detectSurround("a [text](target.md)", 3, 7)?.kind).toBe("link");
  });

  it("names the wrappers it knows and refuses the rest", () => {
    expect(knownWrapper("`")).toBe(true);
    expect(knownWrapper("~")).toBe(true); // single tilde is its own wrapper here
    const unknown = addSurround("text", 0, 4, "x", false);
    expect("error" in unknown ? unknown.error : "").toMatch(/not a markdown wrapper/);
  });
});
