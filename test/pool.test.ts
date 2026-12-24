import path from "node:path";
import { describe, expect, it } from "vitest";
import { ServerNotConfigured, ServerPool } from "../src/client/pool.js";
import type { Configuration } from "../src/config/config.js";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "fake-app-server.mjs");

const CONFIGURATION: Configuration = {
  servers: {
    "fake-app": { kind: "command", command: process.execPath, args: [FIXTURE], env: {}, cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false },
  },
  mappings: { d2: [{ uri: "ui://fake/viewer.html", server: "fake-app" }] },
};

function makePool(configuration: Configuration = CONFIGURATION) {
  return new ServerPool({ configuration: () => configuration });
}

describe("speaking MCP to another server", () => {
  it("reads an app's resource from a server that serves one", async () => {
    const pool = makePool();
    const text = await pool.resource({ uri: "ui://fake/viewer.html", server: "fake-app" });
    expect(text).toContain("an app, served by another server");
    await pool.close();
  }, 20000);

  it("does not start the same server twice for two cards", async () => {
    const pool = makePool();
    const first = await pool.resource({ uri: "ui://fake/viewer.html", server: "fake-app" });
    const second = await pool.resource({ uri: "ui://fake/viewer.html", server: "fake-app" });
    expect(first).toBe(second);
    expect(pool.connectedServers).toEqual(["fake-app"]);
    await pool.close();
  }, 20000);

  it("names a server that is not configured, rather than failing obscurely", async () => {
    const pool = makePool();
    expect(pool.isConfigured("nowhere")).toBe(false);
    await expect(
      pool.resource({ uri: "ui://x", server: "nowhere" }),
    ).rejects.toThrow(ServerNotConfigured);
  });

  it("reports a resource that is not there, naming it", async () => {
    const pool = makePool();
    // A real server answers its own no; we pass that on rather than inventing a softer one.
    await expect(
      pool.resource({ uri: "ui://fake/nothing-here", server: "fake-app" }),
    ).rejects.toThrow(/nothing-here/);
    await pool.close();
  }, 20000);

  it("takes an injected connection, so a test need not start a process", async () => {
    const pool = new ServerPool({
      configuration: () => CONFIGURATION,
      connect: async () => ({
        client: {
          request: async () => ({ contents: [{ text: "<p>in process</p>" }] }),
        } as never,
        close: async () => {},
      }),
    });
    expect(await pool.resource({ uri: "ui://x", server: "fake-app" })).toContain("in process");
  });

  it("lets a later card try again after a server failed to start", async () => {
    let attempts = 0;
    const pool = new ServerPool({
      configuration: () => CONFIGURATION,
      connect: async () => {
        attempts++;
        if (attempts === 1) throw new Error("the command is not on your PATH");
        return {
          client: { request: async () => ({ contents: [{ text: "<p>now it works</p>" }] }) } as never,
          close: async () => {},
        };
      },
    });
    await expect(pool.resource({ uri: "ui://x", server: "fake-app" })).rejects.toThrow(/PATH/);
    // A failure is not remembered as a permanent verdict on the server.
    expect(await pool.resource({ uri: "ui://x", server: "fake-app" })).toContain("now it works");
  });
});
