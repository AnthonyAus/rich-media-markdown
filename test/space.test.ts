import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveReference } from "../src/space/references.js";
import { DEFAULT_DOCUMENT_EXTENSIONS, LeftTheSpace, Space, SpaceError } from "../src/space/space.js";

let outside: string;
let root: string;

beforeEach(() => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "space-test-")));
  root = path.join(outside, "space");
  mkdirSync(root);
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

describe("Space", () => {
  it("records the directory it was started at", () => {
    expect(new Space({ root }).root).toBe(root);
  });

  it("fails with the reason when the directory does not exist", () => {
    expect(() => new Space({ root: path.join(outside, "nowhere") })).toThrow(
      /The Space does not exist/,
    );
  });

  it("fails when the path is not a directory", () => {
    const file = path.join(outside, "a-file.md");
    writeFileSync(file, "x");
    expect(() => new Space({ root: file })).toThrow(/The Space is not a directory/);
  });

  it("lists Documents by extension, with the defaults", () => {
    writeFileSync(path.join(root, "one.md"), "x");
    writeFileSync(path.join(root, "two.markdown"), "x");
    writeFileSync(path.join(root, "three.txt"), "x");
    mkdirSync(path.join(root, "nested"));
    const names = new Space({ root }).list().map((entry) => [entry.name, entry.isDocument, entry.isDirectory]);
    expect(names).toEqual([
      ["nested", false, true],
      ["one.md", true, false],
      ["three.txt", false, false],
      ["two.markdown", true, false],
    ]);
    expect(DEFAULT_DOCUMENT_EXTENSIONS).toEqual([".md", ".markdown"]);
  });

  it("takes the document extensions as input", () => {
    writeFileSync(path.join(root, "one.md"), "x");
    writeFileSync(path.join(root, "two.txt"), "x");
    const space = new Space({ root, documentExtensions: [".txt"] });
    expect(space.list().map((entry) => [entry.name, entry.isDocument])).toEqual([
      ["one.md", false],
      ["two.txt", true],
    ]);
  });

  it("lists one directory of the Space", () => {
    mkdirSync(path.join(root, "notes"));
    writeFileSync(path.join(root, "notes", "index.md"), "x");
    expect(new Space({ root }).list("notes").map((entry) => entry.name)).toEqual(["index.md"]);
  });

  it("refuses a path outside the Space as leaving, never as missing", () => {
    const space = new Space({ root });
    expect(() => space.contain(path.join(outside, "elsewhere.md"))).toThrow(LeftTheSpace);
    expect(() => space.contain(path.join(outside, "elsewhere.md"))).toThrow(/is outside/);
  });

  it("refuses a traversal above the root", () => {
    const space = new Space({ root });
    expect(() => space.contain(path.join(root, "..", "elsewhere.md"))).toThrow(/is outside/);
  });

  it("wraps anything else as a SpaceError", () => {
    expect(new SpaceError("x")).toBeInstanceOf(Error);
  });
});

describe("a Space reached by a link", () => {
  it("is the same Space, and its references resolve", () => {
    // On macOS `/var` is a link to `/private/var`. A Space named through the link while
    // its paths come out through the target would refuse every reference as outside itself.
    mkdirSync(path.join(root, "notes"));
    writeFileSync(path.join(root, "notes", "index.md"), "# Notes\n");
    const link = path.join(outside, "by-link");
    symlinkSync(root, link);
    const throughLink = new Space({ root: link });
    expect(throughLink.root).toBe(realpathSync(link));
    expect(resolveReference(throughLink, "notes")).toBe(path.join(root, "notes", "index.md"));
  });

  it("still refuses a reference that leaves it", () => {
    const link = path.join(outside, "by-link-2");
    symlinkSync(root, link);
    const throughLink = new Space({ root: link });
    expect(() => resolveReference(throughLink, "../../../etc/passwd")).toThrow();
  });
});
