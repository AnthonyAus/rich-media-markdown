import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { z } from "zod";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Space } from "../src/space/space.js";
import { FilesystemStorage } from "../src/storage/filesystem.js";
import { createServer } from "../src/server/tools.js";
import { SKILLS_EXTENSION, SKILL_MD_URI, SKILL_ROOT, skillEntry, skillFiles } from "../src/skill/files.js";
import { APPS_EXTENSION, VIEWER_MIME, appsExtensionDeclaration } from "../src/server/apps.js";

let outside: string;
let client: Client;
let raw: Client;

beforeEach(async () => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "skills-test-")));
  const root = path.join(outside, "space");
  mkdirSync(root);
  writeFileSync(path.join(root, "index.md"), "# Root\n");
  const space = new Space({ root });
  const server = createServer({ space, storage: new FilesystemStorage(space) });
  // One pair, one client. Two clients on one end of a linked pair is not a thing.
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "0.0.0" });
  raw = client;
  await Promise.all([server.connect(b), client.connect(a)]);
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

describe("declaring the extension", () => {
  it("declares the resources capability and the extension together", async () => {
    const result = (await raw.request(
      {
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "t", version: "1" },
        },
      },
      z.looseObject({}),
    )) as { capabilities: Record<string, unknown> };
    expect(result.capabilities["resources"]).toBeTruthy();
    expect(result.capabilities["extensions"]).toBeTruthy();
    const declared = (result.capabilities["extensions"] as Record<string, Record<string, unknown>>)[SKILLS_EXTENSION];
    expect(declared).toBeTruthy();
    expect(declared!["directoryRead"]).toBe(true);
  });

  it("names the extension the specification names", () => {
    expect(SKILLS_EXTENSION).toBe("io.modelcontextprotocol/skills");
  });
});

describe("listing and getting a skill", () => {
  it("lists it with its frontmatter preserved and a complete manifest", async () => {
    const result = (await raw.request({ method: "skills/list", params: {} }, z.looseObject({}))) as {
      resultType: string; ttlMs: number; cacheScope: string;
      skills: { uri: string; frontmatter: Record<string, string>; resources: { uri: string; digest: string; size: number }[] }[];
    };
    expect(result.resultType).toBe("complete");
    expect(result.ttlMs).toBeGreaterThan(0);
    expect(result.cacheScope).toBe("public");

    const entry = result.skills[0]!;
    expect(entry.uri).toBe(SKILL_MD_URI);
    expect(Object.keys(entry.frontmatter).sort()).toEqual(["description", "name"]);
    expect(entry.resources.map((r) => r.uri).sort()).toEqual(skillFiles().map((f) => f.uri).sort());
    for (const file of entry.resources) {
      expect(file.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(file.size).toBeGreaterThan(0);
    }
  });

  it("computes the manifest from the bytes it actually serves", async () => {
    for (const listed of skillEntry().resources) {
      const file = skillFiles().find((f) => f.uri === listed.uri)!;
      const bytes = Buffer.from(file.text, "utf8");
      expect(listed.size).toBe(bytes.byteLength);
      expect(listed.digest).toBe(`sha256:${createHash("sha256").update(bytes).digest("hex")}`);
      const read = (await client.readResource({ uri: file.uri })) as { contents: { text?: string }[] };
      const served = Buffer.from(read.contents[0]?.text ?? "", "utf8");
      expect(served.byteLength).toBe(listed.size);
      expect(`sha256:${createHash("sha256").update(served).digest("hex")}`).toBe(listed.digest);
    }
  });

  it("gets one by URI, independently of listing", async () => {
    const result = (await raw.request(
      { method: "skills/get", params: { uri: SKILL_MD_URI } },
      z.looseObject({}),
    )) as {
      resultType: string; skill: { uri: string };
    };
    expect(result.resultType).toBe("complete");
    expect(result.skill.uri).toBe(SKILL_MD_URI);
  });

  it("refuses an unknown URI as invalid params, which stops loading", async () => {
    await expect(
      raw.request(
        { method: "skills/get", params: { uri: "skill://nope/SKILL.md" } },
        z.looseObject({}),
      ),
    ).rejects.toMatchObject({ code: -32602 });
  });

  it("lists with no params, which is what a host sends when it has no cursor", async () => {
    // FreeHand builds `{"cursor": c} if c else None` and then omits the field when it is falsy, so
    // the first request has no params at all. Requiring one would refuse a real host's first page.
    const result = (await raw.request({ method: "skills/list" }, z.looseObject({}))) as {
      skills: unknown[];
    };
    expect(result.skills.length).toBe(1);
  });

  it("stays inside what a host accepts before it reads anything", async () => {
    // FreeHand refuses a skill declaring no files, past 512 files, or past 16 MiB of them, before
    // it reads a byte. A server that exceeded those would be refused outright.
    const entry = skillEntry();
    expect(entry.resources.length).toBeGreaterThan(0);
    expect(entry.resources.length).toBeLessThanOrEqual(512);
    expect(entry.resources.reduce((sum, file) => sum + file.size, 0)).toBeLessThanOrEqual(16 * 1024 * 1024);
  });

  it("lists in a shape whose first page is the whole list", async () => {
    // A host paginates until a page carries no nextCursor. One with a single skill must not send
    // a cursor, or the host would keep asking.
    const page = (await raw.request({ method: "skills/list", params: {} }, z.looseObject({}))) as {
      nextCursor?: string;
    };
    expect(page.nextCursor).toBeUndefined();
  });

  it("serves each skill file through resources/read", async () => {
    for (const file of skillFiles()) {
      const read = (await client.readResource({ uri: file.uri })) as { contents: { text?: string }[] };
      expect(read.contents[0]?.text).toBeTruthy();
    }
  });
});

describe("declaring that we are an app server", () => {
  it("declares the MCP Apps extension beside the Skills one", async () => {
    // We serve `text/html;profile=mcp-app` and name a ui:// resource in every tool's _meta, so we
    // are an application in every way that matters. The capability is how a host is *told*, and a
    // host that gates rendering on it would otherwise refuse a server that works.
    const result = (await raw.request(
      {
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "t", version: "1" },
        },
      },
      z.looseObject({}),
    )) as { capabilities: Record<string, Record<string, unknown>> };
    const extensions = result.capabilities["extensions"] ?? {};
    expect(Object.keys(extensions).sort()).toEqual(
      [SKILLS_EXTENSION, APPS_EXTENSION].sort(),
    );
  });

  it("says nothing it does not know", () => {
    // The specification gives `mimeTypes` to the client, which says what it can render. A server
    // declaring apps has nothing further to add.
    expect(appsExtensionDeclaration()).toEqual({});
  });

  it("declares the MIME type it actually serves", async () => {
    const resources = (await raw.request(
      { method: "resources/list", params: {} },
      z.looseObject({}),
    )) as { resources: { uri: string; mimeType?: string }[] };
    const viewer = resources.resources.find((r) => r.uri.startsWith("ui://"));
    expect(viewer?.mimeType).toBe(VIEWER_MIME);
  });
});

describe("the rules a SKILL.md must satisfy", () => {
  it("begins with frontmatter carrying a name and a description", async () => {
    const read = (await client.readResource({ uri: SKILL_MD_URI })) as { contents: { text?: string }[] };
    const text = read.contents[0]?.text ?? "";
    expect(text.startsWith("---\nname: ")).toBe(true);
    expect(text).toContain("\ndescription: ");
  });

  it("lives in a directory whose last segment is its name", () => {
    const parent = SKILL_MD_URI.slice("skill://".length).split("/")[0];
    expect(parent).toBe("rich-media-markdown");
    expect(SKILL_ROOT).toBe("skill://rich-media-markdown");
  });
});
