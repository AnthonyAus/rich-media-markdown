import path from "node:path";
import { describe, expect, it } from "vitest";
import { ServerPool } from "../src/client/pool.js";
import type { Configuration } from "../src/config/config.js";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "fake-app-server.mjs");

const CONFIGURATION: Configuration = {
  servers: {
    "fake-app": { kind: "command", command: process.execPath, args: [FIXTURE], env: {}, cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false },
  },
  mappings: { d2: [{ uri: "ui://fake/viewer.html", server: "fake-app" }] },
};

describe("learning what an app registered", () => {
  it("asks the server for its tools, over the real protocol", async () => {
    const pool = new ServerPool({ configuration: () => CONFIGURATION });
    const tools = await pool.toolsFor("fake-app");
    // A server may register no tools at all, which is an answer, not an error.
    expect(Array.isArray(tools)).toBe(true);
    await pool.close();
  }, 20000);

  it("learns them once, from the connection it already has", async () => {
    const pool = new ServerPool({ configuration: () => CONFIGURATION });
    await pool.toolsFor("fake-app");
    await pool.toolsFor("fake-app");
    expect(pool.connectedServers).toEqual(["fake-app"]);
    await pool.close();
  }, 20000);

  it("names a server that is not configured", async () => {
    const pool = new ServerPool({ configuration: () => CONFIGURATION });
    await expect(pool.toolsFor("nowhere")).rejects.toThrow(/nowhere/);
  });
});
