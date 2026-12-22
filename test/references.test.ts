import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { INDEX_DOCUMENT, ReferenceNotFound, resolveReference } from "../src/space/references.js";
import { resolveLink } from "../src/space/links.js";
import { Space } from "../src/space/space.js";

let outside: string;
let root: string;
let space: Space;

beforeEach(() => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "refs-test-")));
  root = path.join(outside, "space");
  mkdirSync(path.join(root, "notes"), { recursive: true });
  mkdirSync(path.join(root, "empty"));
  writeFileSync(path.join(root, "index.md"), "root");
  writeFileSync(path.join(root, "notes", "index.md"), "notes");
  writeFileSync(path.join(root, "notes", "other.md"), "other");
  space = new Space({ root });
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

const rel = (p: string) => path.relative(root, p);

describe("resolveReference", () => {
  it("returns a document inside the Space", () => {
    expect(rel(resolveReference(space, "notes/other.md"))).toBe("notes/other.md");
  });

  it("selects index.md when the reference names a directory", () => {
    expect(rel(resolveReference(space, "notes"))).toBe(path.join("notes", INDEX_DOCUMENT));
    expect(rel(resolveReference(space, "."))).toBe("index.md");
  });

  it("refuses a directory with no index, naming what is missing", () => {
    expect(() => resolveReference(space, "empty")).toThrow(/has no index\.md/);
  });

  it("refuses a reference that leaves the Space", () => {
    expect(() => resolveReference(space, "../../etc/passwd")).toThrow(/is outside/);
  });

  it("resolves a reference against the directory of the document it was written in", () => {
    expect(rel(resolveReference(space, "other.md", "notes"))).toBe("notes/other.md");
  });

  it("refuses a URL", () => {
    expect(() => resolveReference(space, "https://example.com/a.md")).toThrow(ReferenceNotFound);
  });

  it("reports a reference that is not there", () => {
    expect(() => resolveReference(space, "nope.md")).toThrow(/No such reference/);
  });
});

describe("resolveLink", () => {
  it("opens a link to a sibling document", () => {
    writeFileSync(path.join(root, "notes", "source.md"), "x");
    // resolveLink already returns a path relative to the Space root.
    expect(resolveLink(space, "other.md", "notes/source.md")).toBe("notes/other.md");
  });

  it("refuses a link escaping the Space", () => {
    writeFileSync(path.join(root, "notes", "source.md"), "x");
    expect(() => resolveLink(space, "../../elsewhere.md", "notes/source.md")).toThrow(/is outside/);
  });

  it("refuses a file:// link wherever it points", () => {
    expect(() => resolveLink(space, "file:///etc/passwd", "notes/source.md")).toThrow(/file:\/\/ URL/);
  });

  it("resolves a link to a directory to its index", () => {
    expect(resolveLink(space, "notes", "index.md")).toBe(path.join("notes", INDEX_DOCUMENT));
  });

  it("refuses a link that climbs out of the Space even by one name", () => {
    expect(() => resolveLink(space, "../notes", "index.md")).toThrow(/is outside/);
  });
});
