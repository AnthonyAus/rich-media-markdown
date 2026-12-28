import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Space } from "../src/space/space.js";
import { FilesystemStorage } from "../src/storage/filesystem.js";
import { createServer } from "../src/server/tools.js";

let outside: string;
let root: string;
let client: Client;

beforeEach(async () => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "server-test-")));
  root = path.join(outside, "space");
  mkdirSync(path.join(root, "notes"), { recursive: true });
  writeFileSync(path.join(root, "index.md"), "# Root\n");
  writeFileSync(path.join(root, "notes", "index.md"), "# Notes\n");
  writeFileSync(path.join(root, "notes", "other.md"), "one\r\ntwo\r\n");

  const space = new Space({ root });
  const server = createServer({ space, storage: new FilesystemStorage(space) });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterEach(async () => {
  await client?.close();
  rmSync(outside, { recursive: true, force: true });
});

const names = (tools: { name: string }[]) => tools.map((tool) => tool.name).sort();

describe("the server's tool surface", () => {
  it("exposes exactly the tools it means to", async () => {
    const { tools } = await client.listTools();
    // The document surface was list, read and resolve. Mounting came later by decision, saving
    // came later still so the interface could write, and the offer queue came after that: offers
    // wait beside the documents rather than writing among them. The count is the point: a tool
    // appears here because someone chose it to.
    // The edit records came after the queue: a document being edited is marked by its own
    // swap file, and the record answers questions without mounting anything.
    // This client mounts nothing, so the two mount tools are not registered here; the CLI's does.
    expect(names(tools).sort()).toEqual(
      [
        // The caption convention arrived with hosts that show many cards at once: `describe`
        // answers what a document is called and about, so any MCP app can implement the same one.
        "list_documents", "read_document", "describe", "resolve_reference", "_save_document",
        "_offer_concept", "pending_offers", "take_offers",
        "_begin_edit", "_end_edit", "_note_edit", "_edit_status",
        "_send_comment", "pending_comments", "reply_comment", "_comment_replies", "_drop_comment",
      ].sort(),
    );
  });

  it("exposes one write tool, and nothing that removes or searches", async () => {
    // A write path was added so the interface can save; it goes through the checked path, which
    // refuses a document that moved underneath. Removing a document and searching the Space are
    // still not exposed, and neither was ever asked for. The queue tools write their own machine
    // state beside the documents — no document is written by any of them.
    const { tools } = await client.listTools();
    expect(names(tools)).toContain("_save_document");
    expect(names(tools).filter((name) => /delete|remove|search|find|grep/i.test(name))).toEqual([]);
  });

  it("carries an offer from the card's side to whoever comes looking", async () => {
    const offered = await client.callTool({
      name: "_offer_concept",
      arguments: { document: "index.md", anchor: "the city", body: "noir sprawl", prompt: "Add the city as a concept." },
    });
    const added = (offered.structuredContent as { offer: { id: string } }).offer;
    expect(added.id.length).toBeGreaterThan(0);

    const waiting = await client.callTool({ name: "pending_offers", arguments: {} });
    expect((waiting.content as { type: string; text: string }[])[0]?.text).toContain("the city");

    const taken = await client.callTool({ name: "take_offers", arguments: { ids: [added.id] } });
    const text = (taken.content as { type: string; text: string }[])[0]?.text ?? "";
    expect(text).toContain("Add the city as a concept.");

    const after = await client.callTool({ name: "pending_offers", arguments: {} });
    expect((after.content as { type: string; text: string }[])[0]?.text).toBe("(none waiting)");
  });

  it("lists documents through the Storage", async () => {
    const result = await client.callTool({ name: "list_documents", arguments: {} });
    const text = (result.content as { type: string; text: string }[])[0]?.text ?? "";
    expect(text).toContain("[doc] index.md");
    expect(text).toContain("[dir] notes");
  });

  it("reads a document byte for byte", async () => {
    const result = await client.callTool({ name: "read_document", arguments: { path: "notes/other.md" } });
    const text = (result.content as { type: string; text: string }[])[0]?.text ?? "";
    expect(text).toBe("one\r\ntwo\r\n");
    const structured = result.structuredContent as { size: number };
    expect(structured?.size).toBe(10);
  });

  it("resolves a reference, selecting index.md for a directory", async () => {
    const result = await client.callTool({ name: "resolve_reference", arguments: { reference: "notes" } });
    const structured = result.structuredContent as { path: string };
    expect(structured?.path).toBe(path.join("notes", "index.md"));
  });

  it("refuses a reference that leaves the Space, and says why", async () => {
    const result = await client.callTool({
      name: "resolve_reference",
      arguments: { reference: "../../etc/passwd" },
    });
    expect(result.isError).toBe(true);
    const text = (result.content as { type: string; text: string }[])[0]?.text ?? "";
    expect(text).toMatch(/is outside/);
  });

  it("refuses a path outside the Space when reading, and says why", async () => {
    const result = await client.callTool({
      name: "read_document",
      arguments: { path: path.join(outside, "elsewhere.md") },
    });
    expect(result.isError).toBe(true);
    const text = (result.content as { type: string; text: string }[])[0]?.text ?? "";
    expect(text).toMatch(/is outside/);
  });
});

describe("the rules we enforce on others, applied to ourselves", () => {
  // The edit-record tools are the exception, and the exception is the point: a card for
  // _end_edit would be a lie, and mounting a viewer for every poll would be noise. Tools that
  // answer a person declare an interface; tools that answer the machine do not.
  // The comment board joins the edit records as cardless: its interface is the comment box in
  // the View itself, and mounting another viewer for each reply poll would be noise squared.
  // `describe` answers a machine asking for a caption, so it mounts nothing itself: a host that
  // calls it while arranging cards must not end up with a second viewer for the same document.
  const CARDLESS = new Set([
    "describe",
    "_begin_edit", "_end_edit", "_note_edit", "_edit_status",
    "_send_comment", "pending_comments", "reply_comment", "_comment_replies", "_drop_comment",
  ]);

  it("declares a ui:// resource on every tool that answers a person", async () => {
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) {
      const ui = tool._meta as { ui?: { resourceUri?: string } } | undefined;
      if (CARDLESS.has(tool.name)) {
        expect(ui?.ui?.resourceUri, `${tool.name} should mount nothing`).toBeUndefined();
        continue;
      }
      expect(ui?.ui?.resourceUri, `${tool.name} offers no interface`).toMatch(/^ui:\/\//);
    }
  });

  it("carries a note from an agent to an editor who is still typing", async () => {
    const began = await client.callTool({
      name: "_begin_edit",
      arguments: { path: "index.md", holder: "the view" },
    });
    expect((began.structuredContent as { taken: boolean }).taken).toBe(true);

    const rival = await client.callTool({
      name: "_begin_edit",
      arguments: { path: "index.md", holder: "another view" },
    });
    expect(rival.isError).toBe(true);

    const noted = await client.callTool({
      name: "_note_edit",
      arguments: { path: "index.md", text: "a link was added above your caret" },
    });
    expect((noted.structuredContent as { lock: { notes: unknown[] } }).lock.notes).toHaveLength(1);

    const status = await client.callTool({ name: "_edit_status", arguments: { path: "index.md" } });
    const answered = status.structuredContent as { held: boolean; docMoved: boolean };
    expect(answered.held).toBe(true);
    expect(answered.docMoved).toBe(false);

    const ended = await client.callTool({
      name: "_end_edit",
      arguments: { path: "index.md", holder: "the view" },
    });
    expect(ended.isError).toBeFalsy();
    const after = await client.callTool({ name: "_edit_status", arguments: { path: "index.md" } });
    expect((after.structuredContent as { held: boolean }).held).toBe(false);
  });

  it("carries a question from the card and an answer back to it", async () => {
    const sent = await client.callTool({
      name: "_send_comment",
      arguments: { document: "index.md", anchor: "the city", body: "which decade is this?" },
    });
    const ask = (sent.structuredContent as { ask: { id: string } }).ask;
    expect(ask.id.length).toBeGreaterThan(0);

    const waiting = await client.callTool({ name: "pending_comments", arguments: {} });
    expect(((waiting.structuredContent as { asks: unknown[] }).asks)).toHaveLength(1);

    const answered = await client.callTool({
      name: "reply_comment",
      arguments: { id: ask.id, text: "the decade after the merge." },
    });
    expect(answered.isError).toBeFalsy();

    const read = await client.callTool({ name: "_comment_replies", arguments: { ids: [ask.id] } });
    expect(((read.structuredContent as { replies: { text: string }[] }).replies)[0]?.text).toBe(
      "the decade after the merge.",
    );

    const dropped = await client.callTool({ name: "_drop_comment", arguments: { id: ask.id } });
    expect((dropped.structuredContent as { removed: number }).removed).toBe(2);
    const after = await client.callTool({ name: "pending_comments", arguments: {} });
    const noneText = ((after.content as { text?: string }[] | undefined)?.[0]?.text) ?? "";
    expect(noneText).toContain("none waiting");
  });

  it("names one interface for the whole Space, not one per tool", async () => {
    const { tools } = await client.listTools();
    const uris = new Set(
      tools
        .map((tool) => (tool._meta as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri)
        .filter((uri): uri is string => uri !== undefined),
    );
    expect(uris.size).toBe(1);
  });
});

describe("tools that were too agreeable with their arguments", () => {
  it("a path sent where a directory belongs is refused by name, not answered", async () => {
    const answer = await client.callTool({ name: "list_documents", arguments: { path: "notes" } });
    // Read the words themselves rather than a JSON dump of them: escaping the quotes around
    // "path" would make an assertion about wording depend on how the transport serialised it.
    const said = ((answer.content as { type: string; text: string }[])[0]?.text ?? "");
    expect(said).toContain('list_documents takes directory, folder; "path" is not one of them');
    // Answering with the root listing would have been the plausible wrong answer this replaces.
    expect(said).not.toContain("[doc] index.md");
  });

  it("an argument no tool here declares is refused wherever it is sent", async () => {
    const answer = await client.callTool({ name: "read_document", arguments: { path: "index.md", directory: "." } });
    const said = ((answer.content as { type: string; text: string }[])[0]?.text ?? "");
    expect(said).toContain('read_document takes path, folder; "directory" is not one of them');
  });

  it("a listing says which Space it listed", async () => {
    const answer = await client.callTool({ name: "list_documents", arguments: {} });
    const shaped = (answer as { structuredContent?: Record<string, unknown> }).structuredContent;
    expect(shaped?.["spaceRoot"]).toBe(root);
    // And the text is untouched, because the View reads those lines by position.
    const text = ((answer.content as { type: string; text: string }[])[0]?.text ?? "");
    expect(text.split("\n")).toContain("[doc] index.md");
  });

  it("a document that is not there says where it was looked for", async () => {
    const answer = await client.callTool({ name: "read_document", arguments: { path: "nope.md" } });
    const said = JSON.stringify(answer);
    expect(said).toContain(`No document at nope.md; the Space is rooted at ${root}`);
  });
});

describe("the describe caption", () => {
  const describeDoc = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })).structuredContent as { title: string; summary: string };

  it("takes a title from front matter when the document carries one", async () => {
    writeFileSync(path.join(root, "notes", "titled.md"), "---\ntitle: Tuned Title\ndescription: A one-line stand-in.\n---\n\n# Real Heading\n");
    const got = await describeDoc("describe", { path: "notes/titled.md" });
    expect(got.title).toBe("Tuned Title");
    expect(got.summary).toBe("A one-line stand-in.");
  });

  it("falls back to the first heading, then to opening prose, then to the file's name", async () => {
    writeFileSync(path.join(root, "notes", "headed.md"), "# A Heading\nSome prose after it.\n");
    expect((await describeDoc("describe", { path: "notes/headed.md" })).title).toBe("A Heading");
    writeFileSync(path.join(root, "notes", "prose-only.md"), "Just words, no marks at all.\n");
    const plain = await describeDoc("describe", { path: "notes/prose-only.md" });
    expect(plain.title).toBe("prose only");
    expect(plain.summary).toBe("Just words, no marks at all.");
  });

  it("never reads a title or summary out of a fenced example", async () => {
    writeFileSync(path.join(root, "notes", "fenced.md"), "```md\n# Not a heading\n```\n\n# The Heading\n");
    const got = await describeDoc("describe", { path: "notes/fenced.md" });
    expect(got.title).toBe("The Heading");
    expect(got.summary).toBe("");
  });

  it("refuses stray arguments the way every other tool here does", async () => {
    const answer = await client.callTool({ name: "describe", arguments: { path: "index.md", directory: "." } });
    const said = ((answer.content as { type: string; text: string }[])[0]?.text ?? "");
    expect(said).toContain('describe takes path; "directory" is not one of them');
  });
});

describe("the document tools a picker can run with nothing filled in", () => {
  /** A second Space, for the cases the shared fixture's own layout would answer differently. */
  async function serverOver(name: string, files: Record<string, string>) {
    const base = path.join(outside, name);
    mkdirSync(base, { recursive: true });
    for (const [relative, text] of Object.entries(files)) {
      const file = path.join(base, relative);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, text);
    }
    const space = new Space({ root: base });
    const server = createServer({ space, storage: new FilesystemStorage(space) });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const other = new Client({ name: "picker", version: "0.0.0" });
    await Promise.all([server.connect(serverTransport), other.connect(clientTransport)]);
    return other;
  }

  const textOf = (result: { content?: unknown }) =>
    ((result.content as { type: string; text: string }[])[0]?.text ?? "");
  const structureOf = (result: { structuredContent?: unknown }) =>
    result.structuredContent as Record<string, unknown> | undefined;

  it("declares a default for every argument it takes, and requires none", async () => {
    const { tools } = await client.listTools();
    for (const name of ["list_documents", "read_document"]) {
      const schema = tools.find((tool) => tool.name === name)?.inputSchema as
        | { properties: Record<string, { default?: unknown }>; required?: string[] }
        | undefined;
      // The point a picker reads: a field nobody can leave blank is a person who has to know the
      // Space before they can ask what it holds. Defaults here mean the dialog can be run as drawn.
      expect(schema?.required ?? [], `${name} requires arguments`).toEqual([]);
      const values = Object.values(schema?.properties ?? {}).map((field) => field.default);
      expect(values.length, `${name} declares no properties`).toBeGreaterThan(0);
      expect(values.every((value) => value !== undefined), `${name} leaves an argument without a default`).toBe(true);
    }
  });

  it("lists the Space root when a listing names no directory", async () => {
    const result = await client.callTool({ name: "list_documents", arguments: {} });
    expect(textOf(result)).toContain("[doc] index.md");
    expect(structureOf(result)).toMatchObject({ directory: ".", spaceRoot: root });
  });

  it("reads the Space's front page when a reading names no path", async () => {
    const result = await client.callTool({ name: "read_document", arguments: {} });
    expect(textOf(result)).toBe("# Root\n");
    // Named rather than left to be inferred: a substitution nobody can see is worse than none.
    expect(structureOf(result)).toMatchObject({ path: "index.md", defaulted: true });
  });

  it("says which Document was chosen, when no path is named and there is no index.md", async () => {
    const other = await serverOver("no-index", { "aaa.md": "# First\n", "zzz.md": "# Later\n" });
    const result = await other.callTool({ name: "read_document", arguments: {} });
    expect(textOf(result)).toBe("# First\n");
    expect(structureOf(result)).toMatchObject({ path: "aaa.md", defaulted: true });
  });

  it("refuses plainly when no path is named and the root holds no Document", async () => {
    const other = await serverOver("nothing-here", { "notes/held.md": "# Held\n" });
    const result = await other.callTool({ name: "read_document", arguments: {} });
    expect(result.isError).toBe(true);
    // Two things a caller cannot infer from a failure alone: where the Space is, and what to ask next.
    const said = textOf(result);
    expect(said).toContain("No path was given");
    expect(said).toContain("list_documents");
  });

  it("still refuses a stray argument beside the ones it declares", async () => {
    const result = await client.callTool({ name: "read_document", arguments: { directory: "." } });
    expect(textOf(result)).toContain('read_document takes path, folder; "directory" is not one of them');
  });
});
