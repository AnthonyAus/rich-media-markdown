import { describe, expect, it } from "vitest";
import {
  compilePattern, expandReplacement, findMatches, parseSubstitute,
} from "../src/shell/vim/search.js";
import { applyEditsToString, caretAfterEdits, shiftEdits } from "../src/shell/vim/flatedits.js";
import { walkWord, wordAt } from "../src/shell/vim/words.js";

describe("patterns compiled the way / commits them", () => {
  it("finds every non-overlapping match in order", () => {
    const compiled = compilePattern("oo");
    const hits = findMatches("book moon room", compiled);
    expect(hits.map((h) => h.start)).toEqual([1, 6, 11]);
  });

  it("refuses a pattern that would cross a line", () => {
    expect(compilePattern("a\\nb").error).toMatch(/cross a line/);
    expect(compilePattern("(").error).toMatch(/not valid/);
  });

  it("never spins on an empty match", () => {
    const hits = findMatches("aaa", compilePattern("")) || [];
    expect(hits.length).toBeGreaterThanOrEqual(1);
  });

  it("walks words by their runs against whitespace", () => {
    const text = "see the notes index";
    expect(walkWord(text, 0, { motion: "word-next", count: 1 })).toBe(4);
    expect(walkWord(text, 18, { motion: "word-prev", count: 1 })).toBe(14);
    expect(wordAt(text, 5)?.from).toBe(4);
    expect(wordAt("plain text", 999)).toBeNull();
  });
});

describe("substitutions read like :%s/from/to/flags", () => {
  it("takes the delimiters, the pattern and the replacement whole", () => {
    const parsed = parseSubstitute("%s/from/to/g");
    expect(parsed.command?.pattern).toBe("from");
    expect(parsed.command?.replacement).toBe("to");
    expect(parsed.command?.global).toBe(true);
  });

  it("honours escapes so a slash can stand in a pattern", () => {
    const parsed = parseSubstitute("%s/a\\/b/c");
    expect(parsed.command?.pattern).toBe("a/b");
  });

  it("knows only the flags vim knows here: g, c and i", () => {
    const parsed = parseSubstitute("%s/a/b/gz");
    expect(parsed.error).toBeDefined(); // z is not one of them
    const good = parseSubstitute("%s/a/b/g");
    expect(good.command?.global).toBe(true);
  });

  it("expands & to the match and lets \\& stand for itself", () => {
    expect(expandReplacement("<&>", "foo")).toBe("<foo>");
    expect(expandReplacement("\\&", "foo")).toBe("&");
  });
});

describe("edits applied to the flat text", () => {
  const edits = [
    { start: 0, end: 3, text: "XY" },
    { start: 7, end: 8, text: "ZZZ" },
  ];

  it("applies highest offset first so earlier ones stay true", () => {
    expect(applyEditsToString("abcdefg hi", edits)).toBe("XYdefgZZZhi");
  });

  it("reads offsets against one block's own beginning", () => {
    expect(shiftEdits(edits, 4)).toEqual([{ start: -4, end: -1, text: "XY" }, { start: 3, end: 4, text: "ZZZ" }]);
  });

  it("drags a caret by what stands before it", () => {
    expect(caretAfterEdits("abcdefg hi", edits, 8)).toBe(9);
    expect(caretAfterEdits("abcdefg hi", edits, 5)).toBe(4);
  });
});
