/**
 * The edit records: vim-style swap files that mark a document as being edited, and answer for it.
 */
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LockStore, swapFileFor } from "../src/server/locks.js";

let dir: string | undefined;

afterEach(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

async function space(): Promise<{ locks: LockStore; write: (rel: string, text: string) => Promise<void> }> {
  dir = await mkdtemp(path.join(tmpdir(), "locks-"));
  const root = dir;
  return {
    locks: new LockStore(root),
    write: async (rel: string, text: string) => {
      const target = path.join(root, rel);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, text, "utf8");
    },
  };
}

describe("the swap file", () => {
  it("sits beside the document, hidden, in vim's own shape", () => {
    expect(swapFileFor("/space/index.md")).toBe(path.join("/space", ".index.md.swp"));
    expect(swapFileFor("/space/a/b/page.md")).toBe(path.join("/space/a/b", ".page.md.swp"));
  });

  it("refuses paths that try to leave the Space", async () => {
    const { locks } = await space();
    await expect(locks.begin("../outside.md", "me")).rejects.toThrow(/not a path inside the Space/);
  });
});

describe("taking an edit", () => {
  it("places the record beside the document, naming the holder and the version opened from", async () => {
    const { locks, write } = await space();
    await write("doc.md", "# words\n");
    const result = await locks.begin("doc.md", "the view");
    expect(result.taken).toBe(true);
    if (!result.taken) return;
    expect(result.lock.holder).toBe("the view");
    expect(result.lock.baseSize).toBe("# words\n".length);
    const onDisk = JSON.parse(await readFile(path.join(dir!, ".doc.md.swp"), "utf8")) as { notes: unknown[] };
    expect(onDisk.notes).toEqual([]);
  });

  it("refuses the second editor plainly, naming the first", async () => {
    const { locks, write } = await space();
    await write("doc.md", "words\n");
    await locks.begin("doc.md", "first");
    const second = await locks.begin("doc.md", "second");
    expect(second.taken).toBe(false);
    if (second.taken) return;
    expect(second.message).toContain("first");
    expect(second.held?.holder).toBe("first");
  });

  it("gives two presses at the same moment each an answer instead of a raw error", async () => {
    // Found by pressing Edit in a browser: two asks landed in one millisecond, took the same temp
    // name because that name was only pid plus Date.now(), and the loser threw `EEXIST: file
    // already exists` out of a tool call. The person saw a filesystem error where an answer about
    // their edit belonged, could not enter edit mode, and concluded the pencil was broken.
    const { locks, write } = await space();
    await write("doc.md", "words\n");
    const answers = await Promise.all([
      locks.begin("doc.md", "first"),
      locks.begin("doc.md", "second"),
    ]);
    const taken = answers.filter((answer) => answer.taken);
    expect(taken.length).toBe(1);
    const refused = answers.find((answer) => !answer.taken);
    expect(refused?.message ?? "").toContain("first");
    expect(refused?.message ?? "").not.toContain("EEXIST");
  });

  it("leaves no claim file behind after taking an edit", async () => {
    // The temp name is a means, not a record: a leftover beside the document would be another
    // hidden file for a person to find and wonder at.
    const { locks, write } = await space();
    await write("doc.md", "words\n");
    await locks.begin("doc.md", "the view");
    const left = (await readdir(dir!)).filter((name) => name.includes(".claim"));
    expect(left).toEqual([]);
  });

  it("names the way out of a mark whose holder is gone", async () => {
    // A View that is closed cannot end the edit it was holding, and a holder that is gone never
    // will. A refusal that says only "their edit stands until it ends" leaves a person watching
    // the bar flash red on every press with no indication of what to do about it.
    const { locks, write } = await space();
    await write("doc.md", "words\n");
    await locks.begin("doc.md", "a view that has since closed");
    const second = await locks.begin("doc.md", "the next person");
    expect(second.taken).toBe(false);
    if (second.taken) return;
    expect(second.message).toContain("_end_edit");
    expect(second.message).toContain("force");
  });

  it("says so when the document does not exist, rather than locking air", async () => {
    const { locks } = await space();
    const result = await locks.begin("ghost.md", "me");
    expect(result.taken).toBe(false);
    if (result.taken) return;
    expect(result.message).toMatch(/does not exist/);
  });
});

describe("ending an edit", () => {
  it("removes the record the holder took", async () => {
    const { locks, write } = await space();
    await write("doc.md", "x");
    await locks.begin("doc.md", "me");
    const ended = await locks.end("doc.md", "me");
    expect(ended.removed).toBe(true);
    const status = await locks.status("doc.md");
    expect(status.held).toBe(false);
  });

  it("will not let a stranger release the hold", async () => {
    const { locks, write } = await space();
    await write("doc.md", "x");
    await locks.begin("doc.md", "mine");
    const foreign = await locks.end("doc.md", "yours");
    expect(foreign.removed).toBe(false);
    expect(foreign.message).toContain("mine");
  });

  it("breaks a zombie lock only when told to force", async () => {
    const { locks, write } = await space();
    await write("doc.md", "x");
    await locks.begin("doc.md", "gone-editor");
    const forced = await locks.end("doc.md", "somebody", true);
    expect(forced.removed).toBe(true);
    // and the breakage is visible while it lasts: the refusal names exactly how to end it
    await write("other.md", "x");
    await locks.begin("other.md", "dead");
    const blocked = await locks.begin("other.md", "live");
    expect(blocked.taken).toBe(false);
  });

  it("calls a damaged record out instead of pretending there is none", async () => {
    const { locks, write } = await space();
    await write("doc.md", "x");
    await mkdir(path.join(dir!, "nested"), { recursive: true });
    await writeFile(path.join(dir!, ".doc.md.swp"), "{ not json", "utf8");
    await expect(locks.status("doc.md")).rejects.toThrow(/damaged/);
  });
});

describe("leaving word in the record", () => {
  it("notes into an open edit and keeps what was there", async () => {
    const { locks, write } = await space();
    await write("doc.md", "x");
    await locks.begin("doc.md", "editor");
    await locks.note("doc.md", "a link was added above your caret");
    const updated = await locks.note("doc.md", "and another");
    expect(updated.notes).toHaveLength(2);
    expect(new Date(updated.notes[1]?.at ?? "").toString()).not.toBe("Invalid Date");
  });

  it("refuses to note where nobody is editing — the change belongs in the document itself", async () => {
    const { locks, write } = await space();
    await write("doc.md", "x");
    await expect(locks.note("doc.md", "hello?")).rejects.toThrow(/not being edited/);
  });
});

describe("answering what changed", () => {
  it("sees the document move underneath the edit", async () => {
    const { locks, write } = await space();
    await write("doc.md", "before");
    await locks.begin("doc.md", "editor");
    expect((await locks.status("doc.md")).docMoved).toBe(false);
    await write("doc.md", "after, longer");
    const moved = await locks.status("doc.md");
    expect(moved.docMoved).toBe(true);
    expect(moved.documentExists).toBe(true);
    expect(moved.held).toBe(true);
  });

  it("reports a vanished document as moved, because an open edit under a vanished file is news", async () => {
    const { locks, write } = await space();
    await write("doc.md", "x");
    await locks.begin("doc.md", "editor");
    await rm(path.join(dir!, "doc.md"));
    const status = await locks.status("doc.md");
    expect(status.documentExists).toBe(false);
    expect(status.docMoved).toBe(true);
  });

  it("answers for a document never edited without complaint", async () => {
    const { locks, write } = await space();
    await write("doc.md", "x");
    const status = await locks.status("doc.md");
    expect(status).toMatchObject({ held: false, docMoved: false, documentExists: true });
  });
});
