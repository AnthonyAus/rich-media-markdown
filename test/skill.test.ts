import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ServerPool } from "../src/client/pool.js";
import { AppLoader } from "../src/mount/loader.js";
import { PreviewsOrigin } from "../src/preview/server.js";
import { chooseCandidate } from "../src/config/choice.js";
import { loadConfiguration } from "../src/config/config.js";
import { Space } from "../src/space/space.js";
import { FilesystemStorage } from "../src/storage/filesystem.js";
import { createServer } from "../src/server/tools.js";
import { PERSONAL_CONFIG_PATH, SPACE_CONFIG_NAME } from "../src/config/config.js";
import { SKILL_BODY, SKILL_DESCRIPTION, SKILL_NAME, SKILL_RESOURCE_URI, skillDocument } from "../src/skill/guidance.js";
import { skillFiles, skillEntry } from "../src/skill/files.js";

let outside: string;
let client: Client;

beforeEach(async () => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "skill-test-")));
  const root = path.join(outside, "space");
  mkdirSync(root);
  writeFileSync(path.join(root, "index.md"), "# Root\n");
  const space = new Space({ root });
  const previews = new PreviewsOrigin();
  await previews.start();
  const configuration = loadConfiguration(space);
  const pool = new ServerPool({ configuration: () => configuration });
  const loader = new AppLoader({ pool, previews });
  const server = createServer({
    space,
    storage: new FilesystemStorage(space),
    apps: {
      mount: async (language, meta) => {
        const candidate = chooseCandidate(configuration, language, meta);
        if (candidate === undefined) throw new Error(`No app is mapped to ${language}.`);
        return loader.load(candidate);
      },
      unmount: (grant) => previews.revoke(grant),
    },
  });
  await previews.close();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

describe("the guidance arrives with the server", () => {
  it("is listed as a resource, so anything can find it", async () => {
    const { resources } = await client.listResources();
    const skill = resources.find((r) => r.uri === SKILL_RESOURCE_URI);
    expect(skill).toBeTruthy();
    expect(skill?.mimeType).toBe("text/markdown");
  });

  it("is readable, in the shape a skill file has", async () => {
    const read = (await client.readResource({ uri: SKILL_RESOURCE_URI })) as {
      contents: { text?: string }[];
    };
    const text = read.contents[0]?.text ?? "";
    expect(text.startsWith("---\n")).toBe(true);
    expect(text).toContain(`name: ${SKILL_NAME}`);
    expect(text).toContain(`description: ${SKILL_DESCRIPTION}`);
    expect(text).toContain("# Rich-media markdown");
  });

  it("is offered as prompts, which is what a host surfaces as instructions", async () => {
    const { prompts } = await client.listPrompts();
    const names = prompts.map((p) => p.name);
    expect(names).toContain("how_do_i_use_this");
    expect(names).toContain("how_do_i_map_an_app");
    expect(names).toContain("why_is_my_codeblock_showing_its_source");
  });

  it("answers each question, and answers from one source", async () => {
    const short = await client.getPrompt({ name: "how_do_i_map_an_app" });
    const text = JSON.stringify(short.messages);
    expect(text).toContain("markdown-mcp.json");

    const whole = await client.getPrompt({ name: "how_do_i_use_this" });
    expect(JSON.stringify(whole.messages)).toContain("no search tool");
  });

  it("needs nothing installed: the guidance is served, not referenced", async () => {
    const read = (await client.readResource({ uri: SKILL_RESOURCE_URI })) as {
      contents: { text?: string }[];
    };
    // It is served, not pointed at: no URL to fetch, and no install step to perform.
    expect(read.contents[0]?.text).not.toContain("http");
    expect(read.contents[0]?.text).not.toContain("npm install -g");
    expect(read.contents[0]?.text).not.toContain("git clone");
  });
});

describe("the guidance cannot drift from the code", () => {
  it("names tools that exist", async () => {
    const { tools } = await client.listTools();
    const registered = new Set(tools.map((t) => t.name));
    const named = [...SKILL_BODY.matchAll(/`([a-z_]+)`/g)]
      .map((m) => m[1]!)
      .filter((name) => name.includes("_"));
    expect(named.length).toBeGreaterThan(3);
    for (const name of named) {
      expect(registered.has(name), `${name} is named in the guidance but not registered`).toBe(true);
    }
  });

  it("names the configuration files by their real names", () => {
    expect(SKILL_BODY).toContain(SPACE_CONFIG_NAME);
    expect(SKILL_BODY).toContain(path.join(".config", "markdown-mcp", "config.json"));
    expect(PERSONAL_CONFIG_PATH).toContain("markdown-mcp");
  });

  it("gives the command that actually starts it", () => {
    expect(SKILL_BODY).toContain("node dist/cli.js markdown mcp /path/to/space");
    expect(SKILL_BODY).toContain("npm ci && npm run build");
  });

  it("says what it does not do, so nobody looks for a tool that was never there", () => {
    expect(SKILL_BODY).toContain("no search tool");
  });

  it("names every tool it serves, so nothing is undiscoverable", () => {
    // A skill that omits a tool sends someone to look for one that is not there. `_save_document`
    // was left out when the server could not write; it can.
    for (const name of [
      "list_documents", "read_document", "describe", "resolve_reference",
      "_mount_codeblock_app", "_unmount_codeblock_app", "_save_document",
    ]) {
      expect(SKILL_BODY).toContain(name);
    }
  });

  it("says a save is refused rather than forced", () => {
    expect(SKILL_BODY).toContain("refuses when the file has changed");
  });

  it("keeps the frontmatter's description short enough to be a description", () => {
    expect(SKILL_DESCRIPTION.length).toBeLessThan(400);
    expect(SKILL_DESCRIPTION).toMatch(/Use when/);
  });
});

describe("the main document points somewhere real", () => {
  it("names only files this same server serves, and carries a digest for each", async () => {
    const listed = await client.listResources({});
    const served = new Set((listed.resources ?? []).map((resource) => resource.uri));

    // Every `skill://…` URI written in the guidance has to be one of them: a pointer to something
    // unserved sends a caller somewhere that does not exist, which is worse than pointing nowhere.
    const pointed = [...SKILL_BODY.matchAll(/skill:\/\/[^\s`)"]+/g)].map((match) => match[0]!);
    expect(pointed.length, "the main file sends readers onward").toBeGreaterThan(0);
    for (const uri of pointed) {
      expect(served.has(uri), `${uri} is named but not served`).toBe(true);
    }

    // The skills extension is not in the client's own vocabulary, so its answer is asked for with a
// schema that accepts whatever comes back rather than one that guesses at it.
    const manifest = await client.request(
      { method: "skills/list", params: {} },
      z.unknown() as never,
    );
    const skills = (manifest as { skills?: unknown }).skills as
      | { resources?: { uri: string; digest: string }[] }[]
      | undefined;
    const digests = new Map((skills?.[0]?.resources ?? []).map((file) => [file.uri, file.digest]));
    for (const uri of pointed) {
      expect(digests.get(uri), `${uri} has no digest in the manifest`).toBeTruthy();
    }

    // And the depth moved out is genuinely reachable rather than merely mentioned.
    const authoring = await client.readResource({ uri: "skill://rich-media-markdown/references/authoring.md" });
    const served_text = JSON.stringify(authoring.contents);
    // Stripped of the emphasis that surrounds them in the prose: what is asserted is that the depth
    // arrived, not that a particular span of markup survived the journey.
    expect(served_text).toContain("rich");
    expect(served_text).toContain("verbatim");
    expect(served_text).toContain("offers.jsonl");
  });

  it("keeps the recipes ahead of the explanation they follow", () => {
    // The session that motivated all this spent five turns learning what the tools were before it
    // could make its first call. Reading down beats reading around, so the order is asserted.
    expect(SKILL_BODY.indexOf("## Common tasks")).toBeLessThan(SKILL_BODY.indexOf("## The tools"));
    expect(SKILL_BODY).toContain("read_document {\"path\": \"notes/index.md\"}");
    expect(SKILL_BODY).toContain('list_documents {"directory": "decisions"}');
    expect(SKILL_BODY.toLowerCase()).toContain("not the repository");
    // Two ways to find it, both of which work from outside the process: ask the host what it
    // started, or ask the server. A caller who has neither is left grepping the repository instead.
    expect(SKILL_BODY).toContain("freehand mcp list");
    expect(SKILL_BODY).toContain("spaceRoot");
  });
});

describe("the mapping depth arrives with the server", () => {
  it("is served beside the main file, carrying the recipe whole", async () => {
    const read = (await client.readResource({
      uri: "skill://rich-media-markdown/references/mapping-apps.md",
    })) as { contents: { text?: string }[] };
    const text = read.contents[0]?.text ?? "";
    expect(text).toContain("# Mapping a codeblock language to an app");
    // Both configs, by the fields that actually parse them.
    expect(text).toContain("markdown-mcp.json");
    expect(text).toContain("allowSameOrigin");
    expect(text).toContain("allowUnsafeEval");
    // A URI is found rather than guessed, and success is proven by a call.
    expect(text).toContain("freehand mcp tools");
    expect(text).toContain("_mount_codeblock_app");
    expect(text.toLowerCase()).toContain("read once, at start");
  });

  it("the main file sends the mapper onward to it", () => {
    expect(SKILL_BODY).toContain("skill://rich-media-markdown/references/mapping-apps.md");
  });

  it("routes the unmapped-language answer through the restart", async () => {
    const read = (await client.readResource({
      uri: "skill://rich-media-markdown/references/troubleshooting.md",
    })) as { contents: { text?: string }[] };
    const text = read.contents[0]?.text ?? "";
    expect(text).toContain("mapping-apps.md");
    expect(text.toLowerCase()).toContain("restart");
  });
});

describe("what somebody about to use the view is told", () => {
  it("serves the keys and the card's own questions as a document of its own", async () => {
    const served = skillFiles();
    const page = served.find((file) => file.uri.endsWith("/references/using-the-view.md"));
    expect(page, "a reader looking for Escape should not have to read the whole skill").toBeDefined();
    const text = page?.text ?? "";
    expect(text).toMatch(/Escape/);
    expect(text, "the key that surprises people is the one written down first").toContain(
      "Full screen returns to inline",
    );
    // The manifest is computed from these bytes, so a document served but unlisted would fail verification.
    const manifest = skillEntry();
    expect(manifest.resources.some((entry) => entry.uri.endsWith("/references/using-the-view.md"))).toBe(true);
  });
});

describe("the vim repertoire teaches in two steps", () => {
  it("the main file points at the table instead of holding it", () => {
    expect(SKILL_BODY).toContain("skill://rich-media-markdown/references/vim.md");
  });

  it("serves the whole table as a document of its own", async () => {
    const served = skillFiles();
    const page = served.find((file) => file.uri.endsWith("/references/vim.md"));
    expect(page, "someone who found the chord should be able to find the keys").toBeDefined();
    const text = page?.text ?? "";
    for (const wanted of ["Command-/", "Escape", "%s", "ys", "ds", "cs", ":toc", "]]"]) {
      expect(text).toContain(wanted);
    }
  });

  it("the manifest carries the reference beside the others", () => {
    const entry = skillEntry();
    const held = entry.resources.some((resource) => resource.uri.endsWith("/references/vim.md"));
    expect(held).toBe(true);
    const page = entry.resources.find((resource) => resource.uri.endsWith("/references/vim.md"));
    expect(page?.size ?? 0).toBeGreaterThan(200);
    expect(page?.digest.startsWith("sha256:")).toBe(true);
  });
});
