import { mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EditableDocument } from "../src/edit/document.js";
import { Space } from "../src/space/space.js";
import { FilesystemStorage } from "../src/storage/filesystem.js";

let outside: string;
let root: string;
let space: Space;
let storage: FilesystemStorage;

/** Every shape T13's research found a parser discarding, in one document. */
const DOCUMENT = [
  "# Title",                             // CRLF throughout
  "",
  "```d2 app=isometric",                 // an info string carrying an attribute
  "A -> B",
  "```",
  "",
  "```not-a-language",                   // an unknown language
  "x",
  "```",
  "",
  "```mermaid app=flowchart server=other",  // two attributes
  "flowchart LR",
  "```",
  "",
  "no trailing newline",
].join("\r\n");;

beforeEach(() => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "round-trip-")));
  root = path.join(outside, "space");
  mkdirSync(root);
  space = new Space({ root });
  storage = new FilesystemStorage(space);
  writeFileSync(path.join(root, "note.md"), DOCUMENT);
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

const onDisk = () => readFileSync(path.join(root, "note.md"), "utf8");

/** Lines that differ, so a failure says which one rather than dumping both documents. */
function diff(before: string, after: string): string[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const differing: string[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) differing.push(`line ${i + 1}: ${JSON.stringify(a[i])} -> ${JSON.stringify(b[i])}`);
  }
  return differing;
}

describe("a document round-trips with only the intended edit", () => {
  it("writes back byte for byte when nothing was changed", async () => {
    const doc = await EditableDocument.open(storage, space, { relativePath: "note.md" });
    doc.setMode("edit");
    doc.save();
    expect(diff(DOCUMENT, onDisk())).toEqual([]);
  });

  it("changes one line and nothing else", async () => {
    const doc = await EditableDocument.open(storage, space, { relativePath: "note.md" });
    doc.setMode("edit");
    // Change the title and nothing else.
    const at = DOCUMENT.indexOf("Title");
    doc.replace(at, at + "Title".length, "Renamed");
    doc.save();

    const differing = diff(DOCUMENT, onDisk());
    expect(differing).toHaveLength(1);
    expect(differing[0]).toContain("Renamed");
    expect(differing[0]).toContain("Title");
  });

  it("keeps every CRLF ending, including the ones inside the fences", async () => {
    const doc = await EditableDocument.open(storage, space, { relativePath: "note.md" });
    doc.setMode("edit");
    doc.replace(0, 2, "# ");
    doc.save();
    const text = onDisk();
    expect(text).toContain("app=isometric\r\n");
    expect(text).toContain("server=other\r\n");
    expect(text).not.toContain("\n\n");
  });

  it("adds no trailing newline that was not there", async () => {
    const doc = await EditableDocument.open(storage, space, { relativePath: "note.md" });
    doc.setMode("edit");
    doc.replace(0, 1, "#");
    doc.save();
    expect(onDisk().endsWith("no trailing newline")).toBe(true);
  });

  it("keeps the attributed fences intact, with their attributes in place", async () => {
    const doc = await EditableDocument.open(storage, space, { relativePath: "note.md" });
    doc.setMode("edit");
    doc.save();
    expect(onDisk()).toContain("```d2 app=isometric");
    expect(onDisk()).toContain("```mermaid app=flowchart server=other");
    expect(onDisk()).toContain("```not-a-language");
  });

  it("leaves an unknown language exactly as strange as it was", async () => {
    const doc = await EditableDocument.open(storage, space, { relativePath: "note.md" });
    doc.setMode("edit");
    doc.save();
    expect(onDisk()).toContain("```not-a-language");
  });

});
