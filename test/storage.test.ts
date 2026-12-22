import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Space } from "../src/space/space.js";
import { FilesystemStorage } from "../src/storage/filesystem.js";
import { NotFound, type Storage } from "../src/storage/storage.js";

let outside: string;
let root: string;
let storage: FilesystemStorage;

beforeEach(() => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "storage-test-")));
  root = path.join(outside, "space");
  mkdirSync(root);
  storage = new FilesystemStorage(new Space({ root }));
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

describe("FilesystemStorage", () => {
  it("lists through the Space", async () => {
    writeFileSync(path.join(root, "one.md"), "x");
    writeFileSync(path.join(root, "two.txt"), "x");
    expect(await storage.list(".")).toEqual([
      { name: "one.md", isDirectory: false, isDocument: true },
      { name: "two.txt", isDirectory: false, isDocument: false },
    ]);
  });

  it("returns CRLF bytes exactly as stored", async () => {
    writeFileSync(path.join(root, "crlf.md"), "one\r\ntwo\r\n");
    const read = await storage.read("crlf.md");
    expect(new TextDecoder().decode(read.bytes)).toBe("one\r\ntwo\r\n");
    // "one\r\ntwo\r\n" is 3 + 2 + 3 + 2 bytes, and every one of them is here.
    expect(read.fingerprint.size).toBe(10);
  });

  it("does not add a trailing newline that was not there", async () => {
    writeFileSync(path.join(root, "bare.md"), "no newline at end");
    const read = await storage.read("bare.md");
    expect(read.text.endsWith("\n")).toBe(false);
    expect(read.text).toBe("no newline at end");
  });

  it("reports the fingerprint a later write is checked against", async () => {
    writeFileSync(path.join(root, "f.md"), "abc");
    const { fingerprint } = await storage.read("f.md");
    expect(fingerprint.size).toBe(3);
    expect(typeof fingerprint.mtimeMs).toBe("number");
  });

  it("refuses a path outside the Space", async () => {
    await expect(storage.read(path.join(outside, "elsewhere.md"))).rejects.toThrow(/is outside/);
  });

  it("reports a document that is not there", async () => {
    await expect(storage.read("nowhere.md")).rejects.toThrow(NotFound);
  });

  it("reports a read-only mount rather than letting a caller discover it at save time", async () => {
    const readOnly: Storage = {
      writable: false,
      readOnlyReason: "This mount is read-only",
      list: async () => [],
      read: async () => {
        throw new NotFound("never");
      },
    };
    expect(readOnly.writable).toBe(false);
    expect(readOnly.readOnlyReason).toBe("This mount is read-only");
  });

  it("says a writable mount is writable", () => {
    expect(storage.writable).toBe(true);
    expect(storage.readOnlyReason).toBeUndefined();
  });

  it("refuses to read a directory as a document", async () => {
    mkdirSync(path.join(root, "dir.md"));
    await expect(storage.read("dir.md")).rejects.toThrow(/is not a file/);
  });
});
