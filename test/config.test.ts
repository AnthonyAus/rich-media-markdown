import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Space } from "../src/space/space.js";
import {
  ConfigError,
  SecretInSpace,
  candidatesFor,
  fallbackCandidate,
  loadConfiguration,
} from "../src/config/config.js";
import { ConfigurationFaults } from "../src/config/faults.js";

let outside: string;
let root: string;
let personal: string;
let space: Space;

beforeEach(() => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "config-test-")));
  root = path.join(outside, "space");
  mkdirSync(root);
  personal = path.join(outside, "personal.json");
  space = new Space({ root });
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

const write = (file: string, value: unknown) => writeFileSync(file, JSON.stringify(value));
const load = () => loadConfiguration(space, { personalPath: personal });

describe("reading configuration", () => {
  it("reads the Space file alone when there is no person-level file", () => {
    write(path.join(root, "markdown-mcp.json"), { servers: { iso: { command: "isometric" } } });
    const config = load();
    expect(Object.keys(config.servers)).toEqual(["iso"]);
  });

  it("reads neither file as empty rather than failing", () => {
    const config = load();
    expect(config.servers).toEqual({});
    expect(config.mappings).toEqual({});
  });

  it("lets the Space win where both name the same thing", () => {
    write(personal, { servers: { iso: { command: "from-person" } }, mappings: { d2: [{ uri: "ui://a", server: "iso" }] } });
    write(path.join(root, "markdown-mcp.json"), { servers: { iso: { command: "from-space" } } });
    expect(load().servers["iso"]).toMatchObject({ command: "from-space" });
  });

  it("rejects a secret in the Space file and names where it belongs", () => {
    write(path.join(root, "markdown-mcp.json"), { servers: { iso: { command: "x", env: { API_TOKEN: "hunter2" } } } });
    expect(() => load()).toThrow(SecretInSpace);
    expect(() => load()).toThrow(/person-level file/);
  });

  it("accepts a secret in the person-level file", () => {
    write(personal, { servers: { iso: { command: "x", env: { API_TOKEN: "hunter2" } } } });
    expect(load().servers["iso"]).toBeDefined();
  });

  it("refuses a configuration file that is not JSON", () => {
    writeFileSync(path.join(root, "markdown-mcp.json"), "{not json");
    expect(() => load()).toThrow(ConfigError);
  });
});

describe("servers and candidates", () => {
  it("parses a command entry with its arguments, environment and working directory", () => {
    write(personal, {
      servers: { iso: { command: "isometric", args: ["--stdio"], env: { A: "1" }, cwd: "/tmp" } },
    });
    expect(load().servers["iso"]).toEqual({
      kind: "command",
      command: "isometric",
      args: ["--stdio"],
      env: { A: "1" },
      cwd: "/tmp",
      allowSameOrigin: false, allowUnsafeEval: false,
    });
  });

  it("parses a url entry as a connection rather than a launch", () => {
    write(personal, { servers: { remote: { url: "http://localhost:1234/mcp" } } });
    expect(load().servers["remote"]).toEqual({ kind: "url", url: "http://localhost:1234/mcp", allowSameOrigin: false, allowUnsafeEval: false });
  });

  it("refuses an entry naming neither", () => {
    write(personal, { servers: { odd: { something: "else" } } });
    expect(() => load()).toThrow(/neither a command nor a url/);
  });

  it("parses a candidate as a resource uri and its server", () => {
    write(personal, { mappings: { d2: [{ uri: "ui://d23d/isometric-scene", server: "iso" }] } });
    expect(load().mappings["d2"]).toEqual([{ uri: "ui://d23d/isometric-scene", server: "iso" }]);
  });

  it("rejects a candidate written as a tool, with the reason", () => {
    write(personal, { mappings: { d2: [{ tool: "render", server: "iso" }] } });
    expect(() => load()).toThrow(/names a tool/);
  });

  it("rejects a resource uri that does not begin ui://", () => {
    write(personal, { mappings: { d2: [{ uri: "file:///a.html", server: "iso" }] } });
    expect(() => load()).toThrow(/must begin ui:\/\//);
  });

  it("offers candidates in the order written, with the first as the fallback", () => {
    write(personal, {
      mappings: {
        d2: [
          { uri: "ui://first", server: "iso" },
          { uri: "ui://second", server: "iso" },
        ],
      },
    });
    const config = load();
    expect(candidatesFor(config, "d2").map((c) => c.uri)).toEqual(["ui://first", "ui://second"]);
    expect(fallbackCandidate(config, "d2")?.uri).toBe("ui://first");
    expect(fallbackCandidate(config, "mermaid")).toBeUndefined();
  });
});

describe("faults", () => {
  const unreachable = { reachable: async (server: string) => server !== "down" };

  it("says plainly when no app is mapped, and names the fix", async () => {
    const faults = await new ConfigurationFaults(load()).forLanguage("d2");
    expect(faults[0]?.code).toBe("no-candidates");
    expect(faults[0]?.fix).toContain("markdown-mcp.json");
  });

  it("faults only the language whose server is down", async () => {
    write(personal, {
      servers: { down: { command: "x" }, up: { command: "y" } },
      mappings: {
        d2: [{ uri: "ui://a", server: "down" }],
        mermaid: [{ uri: "ui://b", server: "up" }],
      },
    });
    const faults = new ConfigurationFaults(load(), unreachable);
    expect(await faults.canMount("d2")).toBe(false);
    expect(await faults.canMount("mermaid")).toBe(true);
    const reported = await faults.forLanguage("d2");
    expect(reported[0]?.code).toBe("server-unreachable");
    expect(reported[0]?.message).toContain("down");
  });

  it("faults a candidate naming a server that is not configured", async () => {
    write(personal, { mappings: { d2: [{ uri: "ui://a", server: "nowhere" }] } });
    const faults = await new ConfigurationFaults(load()).forLanguage("d2");
    expect(faults[0]?.code).toBe("unknown-server");
  });

  it("leaves a language with a working server untouched by another's fault", async () => {
    write(personal, {
      servers: { down: { command: "x" }, up: { command: "y" } },
      mappings: { d2: [{ uri: "ui://a", server: "down" }], svg: [{ uri: "ui://b", server: "up" }] },
    });
    const faults = new ConfigurationFaults(load(), unreachable);
    expect((await faults.forLanguage("svg")).filter((f) => f.code === "server-unreachable")).toHaveLength(0);
  });
});

describe("a server deciding whether its cards keep their own origin", () => {
  // Written into the Space rather than passed as an object, since that is where a person would write it.
  const withEntry = (entry: unknown) => {
    const written = path.join(root, "markdown-mcp.json");
    write(written, { servers: { app: entry }, mappings: {} });
    return loadConfiguration(space, { personalPath: personal });
  };

  it("is off unless someone writes it down, which is what makes granting it a decision", () => {
    expect(withEntry({ kind: "command", command: "node", cwd: root }).servers["app"]!.allowSameOrigin).toBe(false);
    expect(withEntry({ kind: "url", url: "http://127.0.0.1:9/x" }).servers["app"]!.allowSameOrigin).toBe(false);
  });

  it("is honoured when asked for, and read as nothing but true or false", () => {
    expect(
      withEntry({ kind: "command", command: "node", cwd: root, allowSameOrigin: true }).servers["app"]!
        .allowSameOrigin,
    ).toBe(true);
    // A truthy word would let `"false"` through the one door this setting exists to control.
    expect(() => withEntry({ kind: "command", command: "node", allowSameOrigin: "yes" })).toThrow(ConfigError);
    expect(() => withEntry({ kind: "command", command: "node", allowSameOrigin: null })).toThrow(ConfigError);
  });
});

describe("A server allowing WebAssembly to be compiled for its apps", () => {
  it("is off unless written down, refused unless boolean, and read as itself", () => {
    const file = (entry: unknown) => {
      const written = path.join(root, "markdown-mcp.json");
      write(written, { servers: { app: entry }, mappings: {} });
      return loadConfiguration(space, { personalPath: personal });
    };
    expect(file({ kind: "command", command: "node", cwd: root }).servers["app"]!.allowUnsafeEval).toBe(false);
    expect(
      file({ kind: "command", command: "node", allowUnsafeEval: true }).servers["app"]!.allowUnsafeEval,
    ).toBe(true);
    // Two permissions in one file must not be able to trade places with each other.
    expect(() => file({ kind: "command", command: "node", allowUnsafeEval: "yes" })).toThrow(ConfigError);
  });
});
