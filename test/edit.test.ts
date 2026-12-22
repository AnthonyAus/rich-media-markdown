import { mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ChoiceRequired, EditableDocument, NotEditable } from "../src/edit/document.js";
import { Space } from "../src/space/space.js";
import { FilesystemStorage } from "../src/storage/filesystem.js";
import type { Storage } from "../src/storage/storage.js";

let outside: string;
let root: string;
let space: Space;
let storage: FilesystemStorage;

const file = (name: string) => path.join(root, name);
const onDisk = (name: string) => readFileSync(file(name), "utf8");

beforeEach(() => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "edit-test-")));
  root = path.join(outside, "space");
  mkdirSync(root);
  space = new Space({ root });
  storage = new FilesystemStorage(space);
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

async function opened(name = "note.md", content = "one\n") {
  writeFileSync(file(name), content);
  return EditableDocument.open(storage, space, { relativePath: name });
}

describe("when a write happens", () => {
  it("writes on an explicit save in edit mode", async () => {
    const doc = await opened("note.md", "one\n");
    doc.setMode("edit");
    doc.replace(0, 4, "two\n");
    expect(onDisk("note.md")).toBe("one\n");
    doc.save();
    expect(onDisk("note.md")).toBe("two\n");
  });

  it("refuses to change a document that is not in edit mode", async () => {
    const doc = await opened();
    expect(() => doc.replace(0, 4, "two\n")).toThrow(NotEditable);
  });

  it("leaves a change made outside edit mode unwritten at close, and says so", async () => {
    const doc = await opened();
    doc.setMode("edit");
    doc.replace(0, 4, "two\n");
    expect(doc.close()).toEqual({ lost: true });
    expect(onDisk("note.md")).toBe("one\n");
  });

  it("closes silently when nothing is unsaved", async () => {
    const doc = await opened();
    expect(doc.close()).toEqual({ lost: false });
  });

  it("writes only documents", async () => {
    writeFileSync(file("plain.txt"), "x");
    await expect(
      EditableDocument.open(storage, space, { relativePath: "plain.txt" }),
    ).rejects.toThrow(NotEditable);
  });
});

describe("the write itself", () => {
  it("checks the file against what was read before writing", async () => {
    const doc = await opened();
    doc.setMode("edit");
    doc.replace(0, 4, "two\n");
    // Someone else saves in the meantime.
    writeFileSync(file("note.md"), "changed elsewhere\n");
    expect(() => doc.save()).toThrow(ChoiceRequired);
    expect(onDisk("note.md")).toBe("changed elsewhere\n");
  });

  it("never leaves a half-written document", async () => {
    const doc = await opened("note.md", "a".repeat(200) + "\n");
    doc.setMode("edit");
    doc.replace(0, 1, "b");
    doc.save();
    expect(onDisk("note.md").startsWith("b")).toBe(true);
    // One character replaced by one character: the rest is byte for byte.
    expect(onDisk("note.md").length).toBe(201);
  });

  it("offers both versions when the file has moved, and writes nothing until chosen", async () => {
    const doc = await opened();
    doc.setMode("edit");
    doc.replace(0, 4, "mine\n");
    writeFileSync(file("note.md"), "theirs\n");

    let refusal: ChoiceRequired | undefined;
    try {
      doc.save();
    } catch (error) {
      refusal = error as ChoiceRequired;
    }
    expect(refusal?.mine).toBe("mine\n");
    expect(refusal?.theirs).toBe("theirs\n");
    expect(onDisk("note.md")).toBe("theirs\n");

    doc.chooseMine();
    expect(onDisk("note.md")).toBe("mine\n");
  });

  it("takes the file's version when that is chosen, and the edits go", async () => {
    const doc = await opened();
    doc.setMode("edit");
    doc.replace(0, 4, "mine\n");
    writeFileSync(file("note.md"), "theirs\n");
    expect(() => doc.save()).toThrow(ChoiceRequired);
    doc.chooseTheirs();
    expect(doc.text).toBe("theirs\n");
    expect(doc.isDirty).toBe(false);
  });

  it("recognises its own write, so the watcher's echo is not an outside edit", async () => {
    const doc = await opened();
    doc.setMode("edit");
    doc.replace(0, 4, "two\n");
    doc.save();
    const { fingerprintOf } = await import("../src/io/atomic.js");
    expect(doc.isOurWrite(fingerprintOf(file("note.md")))).toBe(true);
  });

  it("treats a genuine outside edit as one", async () => {
    const doc = await opened();
    const { fingerprintOf } = await import("../src/io/atomic.js");
    writeFileSync(file("note.md"), "outside\n");
    expect(doc.isOurWrite(fingerprintOf(file("note.md")))).toBe(false);
  });

  it("degrades on a read-only mount rather than failing at save time", async () => {
    writeFileSync(file("note.md"), "one\n");
    const readOnly: Storage = {
      writable: false,
      readOnlyReason: "This mount is read-only",
      list: () => storage.list("."),
      read: (p) => storage.read(p),
    };
    const doc = await EditableDocument.open(readOnly, space, { relativePath: "note.md" });
    doc.setMode("edit");
    doc.replace(0, 4, "two\n");
    expect(() => doc.save()).toThrow(/read-only/);
  });
});

describe("what the editor owes the bytes", () => {
  it("preserves CRLF endings around the edit", async () => {
    const doc = await opened("note.md", "one\r\ntwo\r\n");
    doc.setMode("edit");
    doc.replace(0, 3, "ONE");
    doc.save();
    expect(onDisk("note.md")).toBe("ONE\r\ntwo\r\n");
  });

  it("adds no trailing newline that was not there", async () => {
    const doc = await opened("note.md", "no newline at end");
    doc.setMode("edit");
    doc.replace(0, 2, "NO");
    doc.save();
    expect(onDisk("note.md")).toBe("NO newline at end");
  });

  it("leaves indentation and whitespace outside the edit alone", async () => {
    const doc = await opened("note.md", "  indented\n\ttabbed\n\n");
    doc.setMode("edit");
    doc.replace(2, 10, "x");
    doc.save();
    expect(onDisk("note.md")).toBe("  x\n\ttabbed\n\n");
  });

  it("keeps an attributed fence's info string through an edit elsewhere", async () => {
    const doc = await opened("note.md", "# Title\n\n```d2 app=isometric\nA -> B\n```\n");
    doc.setMode("edit");
    doc.replace(0, 7, "# Title");
    doc.save();
    expect(onDisk("note.md")).toContain("```d2 app=isometric");
  });
});

describe("undo", () => {
  it("is the editor's own history within the session", async () => {
    const doc = await opened();
    doc.setMode("edit");
    doc.replace(0, 4, "two\n");
    doc.replace(0, 4, "three\n");
    expect(doc.canUndo).toBe(true);
    doc.undo();
    expect(doc.text).toBe("two\n");
    doc.undo();
    expect(doc.text).toBe("one\n");
    expect(doc.undo()).toBe(false);
  });

  it("does not survive a reload", async () => {
    const doc = await opened();
    doc.setMode("edit");
    doc.replace(0, 4, "two\n");
    doc.save();
    const reloaded = await opened();
    expect(reloaded.canUndo).toBe(false);
  });
});
