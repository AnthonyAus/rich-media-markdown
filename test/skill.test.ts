import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
    // A skill that omits a tool sends someone to look for one that is not there. `save_document`
    // was left out when the server could not write; it can.
    for (const name of [
      "list_documents", "read_document", "resolve_reference",
      "mount_codeblock_app", "unmount_codeblock_app", "save_document",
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
    expect(text).toContain("mount_codeblock_app");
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
