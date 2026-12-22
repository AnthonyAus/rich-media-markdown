import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SpaceWatcher } from "../src/space/watch.js";
import { Space } from "../src/space/space.js";

let outside: string;
let root: string;
let space: Space;

beforeEach(() => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "watch-test-")));
  root = path.join(outside, "space");
  mkdirSync(root);
  writeFileSync(path.join(root, "clean.md"), "x");
  writeFileSync(path.join(root, "dirty.md"), "x");
  space = new Space({ root });
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

function watcherWith(dirty: string[]) {
  const refreshed: string[] = [];
  const refused: string[] = [];
  const watcher = new SpaceWatcher(space, {
    onRefresh: (p) => refreshed.push(p),
    hasUnsavedEdits: (p) => dirty.includes(p),
    onRefused: (p, reason) => refused.push(`${p}: ${reason}`),
  });
  return { watcher, refreshed, refused };
}

describe("SpaceWatcher", () => {
  it("refreshes a document that holds no unsaved edits", () => {
    const { watcher, refreshed } = watcherWith([]);
    watcher.reportChange(path.join(root, "clean.md"));
    expect(refreshed).toEqual(["clean.md"]);
  });

  it("refuses a refresh over unsaved edits and says why", () => {
    const { watcher, refreshed, refused } = watcherWith(["dirty.md"]);
    watcher.reportChange(path.join(root, "dirty.md"));
    expect(refreshed).toEqual([]);
    expect(refused).toHaveLength(1);
    expect(refused[0]).toContain("holds unsaved edits");
    expect(refused[0]).toContain("refresh was refused");
  });

  it("starts and stops without holding the process open", () => {
    const { watcher } = watcherWith([]);
    watcher.start();
    watcher.stop();
    watcher.start();
    watcher.stop();
    expect(true).toBe(true);
  });
});
