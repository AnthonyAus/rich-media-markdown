/**
 * The whole change in one run: start at a fixture Space, list it, read a document,
 * resolve a reference and a directory reference, then attempt an escape three ways.
 * Every refusal names its cause, and every read is byte-faithful.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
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
import { Space } from "../src/space/space.js";
import { FilesystemStorage } from "../src/storage/filesystem.js";
import { createServer } from "../src/server/tools.js";

let outside: string;
let root: string;
let client: Client;

/** The text of a tool result, whatever shape the SDK's union takes. */
const text = (result: unknown): string => {
  const content = (result as { content?: { text?: string }[] }).content ?? [];
  return content.map((part) => part.text ?? "").join("\n");
};

beforeEach(async () => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "e2e-")));
  root = path.join(outside, "space");
  mkdirSync(path.join(root, "notes"), { recursive: true });
  mkdirSync(path.join(root, "empty"));
  writeFileSync(path.join(root, "index.md"), "# Root\n\nSee [notes](notes).\n");
  writeFileSync(path.join(root, "notes", "index.md"), "# Notes\r\n\r\nwith CRLF and no trailing newline");
  writeFileSync(path.join(root, "plain.txt"), "not a document");
  symlinkSync(path.join(outside, "outside-target.md"), path.join(root, "sneaky.md"));

  const space = new Space({ root });
  const server = createServer({ space, storage: new FilesystemStorage(space) });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "e2e", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterEach(async () => {
  await client?.close();
  rmSync(outside, { recursive: true, force: true });
});

describe("a Space from start to finish", () => {
  it("lists the Space with documents marked", async () => {
    const listing = text(await client.callTool({ name: "list_documents", arguments: {} }));
    expect(listing).toContain("[doc] index.md");
    expect(listing).toContain("[dir] notes");
    expect(listing).toContain("[   ] plain.txt");
  });

  it("reads a document byte for byte, CRLF and all", async () => {
    const read = await client.callTool({ name: "read_document", arguments: { path: "notes/index.md" } });
    expect(text(read)).toBe("# Notes\r\n\r\nwith CRLF and no trailing newline");
  });

  it("resolves a reference and a directory reference by one rule", async () => {
    const plain = await client.callTool({
      name: "resolve_reference",
      arguments: { reference: "notes/index.md" },
    });
    expect((plain.structuredContent as { path: string }).path).toBe(path.join("notes", "index.md"));

    const directory = await client.callTool({
      name: "resolve_reference",
      arguments: { reference: "notes" },
    });
    expect((directory.structuredContent as { path: string }).path).toBe(path.join("notes", "index.md"));
  });

  it("refuses a directory with no index, naming what is missing", async () => {
    const result = await client.callTool({ name: "resolve_reference", arguments: { reference: "empty" } });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/has no index\.md/);
  });

  it("refuses an escape by .., naming the cause", async () => {
    const result = await client.callTool({
      name: "read_document",
      arguments: { path: "../../etc/hosts" },
    });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/is outside/);
  });

  it("refuses an escape by absolute path, naming the cause", async () => {
    writeFileSync(path.join(outside, "outside-target.md"), "secret");
    const result = await client.callTool({
      name: "read_document",
      arguments: { path: path.join(outside, "outside-target.md") },
    });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/is outside/);
  });

  it("serves a link that stays inside and refuses one that leaves", async () => {
    const { resolveLink } = await import("../src/space/links.js");
    // A link to a directory selects its index, by the same rule a reference does.
    expect(resolveLink(new Space({ root }), "notes", "index.md")).toBe(path.join("notes", "index.md"));
    expect(() => resolveLink(new Space({ root }), "../outside-target.md", "index.md")).toThrow(
      /is outside/,
    );
  });

  it("refuses a document that is a link, however it points", async () => {
    writeFileSync(path.join(outside, "outside-target.md"), "secret");
    const result = await client.callTool({ name: "read_document", arguments: { path: "sneaky.md" } });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/links are not followed/);
  });

  it("refuses a path that runs through a link", () => {
    const space = new Space({ root });
    expect(() => space.contain(path.join(root, "sneaky.md", "child.md"))).toThrow(
      /is a link or not a directory/,
    );
  });
});

/**
 * The Space a call names. A server is launched against one root, and a conversation stands in another; the folder
 * the call carries wins, because a process cannot know which repository it is being asked about.
 */
describe("the Space a call names", () => {
  it("marks the folder as the conversation's on every tool that acts in one", async () => {
    const { tools } = await client.listTools();
    for (const name of ["list_documents", "read_document", "resolve_reference"]) {
      const schema = tools.find((tool) => tool.name === name)?.inputSchema as
        | { properties?: Record<string, Record<string, unknown>> }
        | undefined;
      expect(schema?.properties?.folder?.["x-conversation"], `${name} marks its folder`).toBe("folder");
    }
  });

  it("lists the Space the call named rather than the one it was launched against", async () => {
    const other = realpathSync(mkdtempSync(path.join(tmpdir(), "named-")));
    mkdirSync(path.join(other, "elsewhere"));
    writeFileSync(path.join(other, "elsewhere", "note.md"), "# Elsewhere\n");
    try {
      const result = await client.callTool({ name: "list_documents", arguments: { folder: other } });
      const listing = text(result);
      expect(listing).toContain("[dir] elsewhere");
      expect(listing).not.toContain("index.md");
      const carried = (result as { structuredContent?: { spaceRoot?: string } }).structuredContent;
      expect(carried?.spaceRoot).toBe(other);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it("reads the named Space's front page, not the launched one's", async () => {
    const other = realpathSync(mkdtempSync(path.join(tmpdir(), "front-")));
    writeFileSync(path.join(other, "index.md"), "# Front of the named Space\n");
    try {
      const read = text(await client.callTool({ name: "read_document", arguments: { folder: other } }));
      expect(read).toContain("Front of the named Space");
      expect(read).not.toContain("# Root");
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it("refuses a folder that is not a Space instead of answering from the launch root", async () => {
    const missing = path.join(tmpdir(), "no-such-space-at-all");
    const result = await client.callTool({ name: "list_documents", arguments: { folder: missing } });
    expect((result as { isError?: boolean }).isError).toBe(true);
    expect(text(result)).toContain("The Space does not exist");
  });

  it("answers as it always did when no folder is named", async () => {
    expect(text(await client.callTool({ name: "list_documents", arguments: {} }))).toContain("[doc] index.md");
  });
});
