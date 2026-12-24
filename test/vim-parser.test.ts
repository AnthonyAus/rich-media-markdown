import { describe, expect, it } from "vitest";
import { VimParser } from "../src/shell/vim/parser.js";

/** Feed a string of keys; return the last intent that was not none, if any. */
const drive = (parser: VimParser, keys: string) => {
  let last = { kind: "none" as const };
  for (const key of keys) last = parser.feed({ key });
  return last;
};

describe("the keystroke table", () => {
  it("walks the simple motions one at a time", () => {
    const p = new VimParser();
    expect(p.feed({ key: "h" })).toEqual({ kind: "motion", motion: "left", count: 1 });
    expect(p.feed({ key: "j" })).toEqual({ kind: "motion", motion: "down", count: 1 });
    expect(p.feed({ key: "k" })).toEqual({ kind: "motion", motion: "up", count: 1 });
    expect(p.feed({ key: "l" })).toEqual({ kind: "motion", motion: "right", count: 1 });
    expect(p.feed({ key: "w" })).toEqual({ kind: "motion", motion: "word-next", count: 1 });
    expect(p.feed({ key: "b" })).toEqual({ kind: "motion", motion: "word-prev", count: 1 });
    expect(p.feed({ key: "e" })).toEqual({ kind: "motion", motion: "word-end", count: 1 });
    expect(p.feed({ key: "$" })).toEqual({ kind: "motion", motion: "line-end", count: 1 });
  });

  it("carries counts into the motion they precede", () => {
    const p = new VimParser();
    expect(drive(p, "2")).toEqual({ kind: "none" });
    expect(p.feed({ key: "l" })).toEqual({ kind: "motion", motion: "right", count: 2 });
    expect(p.feed({ key: "3" })).toEqual({ kind: "none" });
    expect(p.feed({ key: "w" })).toEqual({ kind: "motion", motion: "word-next", count: 3 });
  });

  it("answers gg and G for the ends of the document", () => {
    const p = new VimParser();
    expect(p.feed({ key: "g" })).toEqual({ kind: "none" });
    expect(p.feed({ key: "g" })).toEqual({ kind: "motion", motion: "top", count: 0 });
    expect(p.feed({ key: "G" })).toEqual({ kind: "motion", motion: "end-of-document", count: 1 });
    expect(p.feed({ key: "0" })).toEqual({ kind: "motion", motion: "line-start", count: 0 });
  });

  it("steps headings with doubled brackets and stops nowhere by wrapping", () => {
    const p = new VimParser();
    expect(p.feed({ key: "]" })).toEqual({ kind: "none" });
    expect(p.feed({ key: "]" })).toEqual({ kind: "heading", dir: 1 });
    expect(p.feed({ key: "[" })).toEqual({ kind: "none" });
    expect(p.feed({ key: "[" })).toEqual({ kind: "heading", dir: -1 });
  });

  it("commits a search on Enter, forward or backward", () => {
    const p = new VimParser();
    const forward = drive(p, "/notes");
    expect(forward).toEqual({ kind: "none" });
    expect(p.feed({ key: "Enter" })).toEqual({ kind: "search-commit", pattern: "notes", backward: false });
    const q = new VimParser();
    drive(q, "?notes");
    expect(q.feed({ key: "Enter" })).toEqual({ kind: "search-commit", pattern: "notes", backward: true });
  });

  it("lets a half-typed search be edited before it commits", () => {
    const p = new VimParser();
    drive(p, "/ab");
    expect(p.label()).toContain("ab");
    expect(p.feed({ key: "Backspace" })).toEqual({ kind: "none" });
    expect(p.label()).not.toContain("ab");
  });

  it("collects an ex command until Enter says go", () => {
    const p = new VimParser();
    expect(drive(p, ":toc")).toEqual({ kind: "none" });
    expect(p.feed({ key: "Enter" })).toEqual({ kind: "command", name: "toc" });
  });

  it("travels the results with n and N", () => {
    const p = new VimParser();
    expect(p.feed({ key: "n" })).toEqual({ kind: "travel", dir: 1 });
    expect(p.feed({ key: "N" })).toEqual({ kind: "travel", dir: -1 });
  });

  it("builds surrounds the way tpope writes them", () => {
    const p = new VimParser();
    expect(drive(p, "ysiw`")).toEqual({ kind: "surround-add", target: "iw", wrapper: "`" });
    const q = new VimParser();
    expect(drive(q, "yss*")).toEqual({ kind: "surround-add", target: "line", wrapper: "*" });
    const r = new VimParser();
    expect(drive(r, "ds\"")).toEqual({ kind: "surround-delete", wrapper: "\"" });
    const s = new VimParser();
    expect(s.feed({ key: "c" })).toEqual({ kind: "none" });
    expect(s.feed({ key: "s" })).toEqual({ kind: "none" });
    expect(s.feed({ key: "(" })).toEqual({ kind: "none" });
    expect(s.feed({ key: ")" })).toEqual({ kind: "surround-change", from: "(", to: ")" });
  });

  it("commits each surround once, so bold stacks by wrapping twice", () => {
    const p = new VimParser();
    expect(drive(p, "ysiW*")).toEqual({ kind: "surround-add", target: "iW", wrapper: "*" });
  });

  it("echoes what it is waiting for", () => {
    const p = new VimParser();
    expect(p.label()).toBe("VIM");
    p.feed({ key: "/" });
    expect(p.label()).toContain("/");
    p.reset();
    expect(p.label()).toBe("VIM");
  });
});
