import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OutsideRoot, checkWithin } from "../src/space/containment.js";

let outside: string;
let root: string;

beforeEach(() => {
  // macOS hands back /var as a link to /private/var. The root is resolved once, by
  // design, so the fixture resolves its own temp directory up front and every
  // expectation is then written against real paths.
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "space-outside-")));
  root = path.join(outside, "space");
  mkdirSync(root);
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

describe("checkWithin", () => {
  it("returns a path under the root", () => {
    const target = path.join(root, "notes", "index.md");
    expect(checkWithin(root, target)).toBe(target);
  });

  it("allows a path that does not exist yet below real directories", () => {
    mkdirSync(path.join(root, "notes"));
    expect(checkWithin(root, path.join(root, "notes", "new.md"))).toBe(
      path.join(root, "notes", "new.md"),
    );
  });

  it("refuses the root itself unless asked", () => {
    expect(() => checkWithin(root, root)).toThrow(OutsideRoot);
    expect(() => checkWithin(root, root, { allowRoot: true })).not.toThrow();
  });

  it("refuses a relative escape above the root", () => {
    expect(() => checkWithin(root, path.join(root, "..", "secret.md"))).toThrow(/is outside/);
  });

  it("refuses an absolute path outside the root", () => {
    expect(() => checkWithin(root, path.join(outside, "elsewhere.md"))).toThrow(/is outside/);
  });

  it("refuses a directory link pointing outside rather than following it", () => {
    const elsewhere = path.join(outside, "elsewhere");
    mkdirSync(elsewhere);
    symlinkSync(elsewhere, path.join(root, "through-link"), "dir");
    expect(() => checkWithin(root, path.join(root, "through-link", "file.md"))).toThrow(
      /is a link or not a directory/,
    );
  });

  it("refuses a link that stays inside the Space too", () => {
    // No link is followed, whichever way it points. Following one that stayed inside
    // would mean the answer depends on where the link points today rather than on what
    // the Space is, which is the thing this check exists to avoid.
    mkdirSync(path.join(root, "real"));
    symlinkSync(path.join(root, "real"), path.join(root, "alias"), "dir");
    expect(() => checkWithin(root, path.join(root, "alias", "note.md"))).toThrow(
      /is a link or not a directory/,
    );
  });

  it("refuses a file used as a directory on the way down", () => {
    const file = path.join(root, "a-file.md");
    writeFileSync(file, "x");
    expect(() => checkWithin(root, path.join(file, "child.md"))).toThrow(
      /is a link or not a directory/,
    );
  });

  it("follows no link in the root's own place beyond resolving it once", () => {
    // The root is the person's choice: a Space opened through a link is fine.
    const realRoot = path.join(outside, "real-root");
    mkdirSync(realRoot);
    const linkedRoot = path.join(outside, "linked-root");
    symlinkSync(realRoot, linkedRoot, "dir");
    expect(checkWithin(linkedRoot, path.join(linkedRoot, "note.md"))).toBe(
      path.join(realRoot, "note.md"),
    );
  });

  it("does not follow a link in the last name", () => {
    // The last name is the caller's business: it may be a link, and we do not read it.
    writeFileSync(path.join(outside, "target.md"), "x");
    symlinkSync(path.join(outside, "target.md"), path.join(root, "last.md"));
    expect(checkWithin(root, path.join(root, "last.md"))).toBe(path.join(root, "last.md"));
  });
});
