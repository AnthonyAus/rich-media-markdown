/**
 * Configure two servers and two candidates for one language, then break each file in
 * turn. Every fault is reported against the language that needed it, and no language is
 * broken by another's fault — which is what stands in for "no document fails to render"
 * until there is a renderer.
 */
import { mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfigForm } from "../src/config/form.js";
import { ConfigurationFaults, type ServerHealth } from "../src/config/faults.js";
import { candidatesFor, fallbackCandidate, loadConfiguration } from "../src/config/config.js";
import { Space } from "../src/space/space.js";

let outside: string;
let root: string;
let personal: string;
let space: Space;
let form: ConfigForm;

const healthy: ServerHealth = { reachable: async () => true };

beforeEach(() => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "config-e2e-")));
  root = path.join(outside, "space");
  mkdirSync(root);
  personal = path.join(outside, "personal.json");
  space = new Space({ root });
  form = new ConfigForm(space).usePersonalFile(personal);
  writeFileSync(
    personal,
    JSON.stringify({
      servers: {
        "isometric-diagram": { command: "isometric", args: ["mcp"] },
        openflowkit: { url: "http://127.0.0.1:9/mcp" },
      },
    }),
  );
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

describe("configuration from start to finish", () => {
  it("offers two candidates in order, with the first as the fallback", () => {
    const snapshot = form.show();
    form.save(
      {
        servers: snapshot.configuration.servers,
        mappings: {
          d2: [
            { uri: "ui://d23d/isometric-scene", server: "isometric-diagram" },
            { uri: "ui://openflowkit/viewer.html", server: "openflowkit" },
          ],
        },
      },
      snapshot.expected,
    );
    const config = loadConfiguration(space, { personalPath: personal });
    expect(candidatesFor(config, "d2").map((c) => c.uri)).toEqual([
      "ui://d23d/isometric-scene",
      "ui://openflowkit/viewer.html",
    ]);
    expect(fallbackCandidate(config, "d2")?.server).toBe("isometric-diagram");
  });

  it("breaks the Space file: the mapping is gone, and only that language says so", async () => {
    const snapshot = form.show();
    form.save(
      {
        servers: snapshot.configuration.servers,
        mappings: { d2: [{ uri: "ui://d23d/scene", server: "isometric-diagram" }] },
      },
      snapshot.expected,
    );
    writeFileSync(path.join(root, "markdown-mcp.json"), JSON.stringify({ mappings: {} }));

    const faults = new ConfigurationFaults(loadConfiguration(space, { personalPath: personal }), healthy);
    expect((await faults.forLanguage("d2"))[0]?.code).toBe("no-candidates");
    expect(await faults.canMount("mermaid")).toBe(true);
  });

  it("breaks the person file: a candidate names a server that no longer exists", async () => {
    const snapshot = form.show();
    form.save(
      {
        servers: snapshot.configuration.servers,
        mappings: { d2: [{ uri: "ui://d23d/scene", server: "isometric-diagram" }] },
      },
      snapshot.expected,
    );
    writeFileSync(personal, JSON.stringify({ servers: {} }));

    const config = loadConfiguration(space, { personalPath: personal });
    const faults = new ConfigurationFaults(config, healthy);
    const reported = await faults.forLanguage("d2");
    expect(reported[0]?.code).toBe("unknown-server");
    expect(reported[0]?.fix).toContain("isometric-diagram");
  });

  it("reports an unreachable server against the blocks that need it", async () => {
    const snapshot = form.show();
    form.save(
      {
        servers: snapshot.configuration.servers,
        mappings: {
          d2: [{ uri: "ui://d23d/scene", server: "isometric-diagram" }],
          mermaid: [{ uri: "ui://openflowkit/viewer.html", server: "openflowkit" }],
        },
      },
      snapshot.expected,
    );
    const down: ServerHealth = { reachable: async (server) => server !== "isometric-diagram" };
    const faults = new ConfigurationFaults(loadConfiguration(space, { personalPath: personal }), down);
    expect(await faults.canMount("d2")).toBe(false);
    expect(await faults.canMount("mermaid")).toBe(true);
  });
});

describe("the Space file stays free of the person's servers", () => {
  it("does not copy servers into the Space when saving a mapping", () => {
    const snapshot = form.show();
    form.save(
      {
        servers: snapshot.configuration.servers,
        mappings: { d2: [{ uri: "ui://d23d/scene", server: "isometric-diagram" }] },
      },
      snapshot.expected,
    );
    const onDisk = JSON.parse(readFileSync(path.join(root, "markdown-mcp.json"), "utf8"));
    expect(onDisk.servers).toBeUndefined();
    expect(onDisk.mappings.d2).toHaveLength(1);
  });

  it("still faults a language when the person's servers are gone", async () => {
    const snapshot = form.show();
    form.save(
      {
        servers: snapshot.configuration.servers,
        mappings: { d2: [{ uri: "ui://d23d/scene", server: "isometric-diagram" }] },
      },
      snapshot.expected,
    );
    writeFileSync(personal, JSON.stringify({ servers: {} }));
    const faults = new ConfigurationFaults(
      loadConfiguration(space, { personalPath: personal }),
      healthy,
    );
    const reported = await faults.forLanguage("d2");
    expect(reported[0]?.code).toBe("unknown-server");
  });
});
