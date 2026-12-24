import { spawn, type ChildProcess } from "node:child_process";
import { describe, expect, it } from "vitest";

import { ServerPool } from "../src/client/pool.js";
import type { Configuration, ServerEntry } from "../src/config/config.js";
import { createServer } from "node:http";

import { choosePorts, forgetPromised } from "../src/client/ports.js";

/**
 * What a person sees when an app's server never comes up.
 *
 * A server that cannot bind its port answers by dying, which reaches us as a transport complaint
 * about a pipe that closed. Seen for real while verifying a mount: an earlier session had left a
 * copy running on the configured port, so every later attempt failed with *"Connection closed"* and
 * no clue whatever about the port or the process holding it.
 */
describe("A server that will not start says why", () => {
  it("names the port it was told to bind and how to look for who holds it", async () => {
    // Something else on this machine already has the port this "app" wants.
    const squatter: ChildProcess = spawn(
      process.execPath,
      ["-e", "require('http').createServer((_q, r) => r.end('ok')).listen(8941); setInterval(() => {}, 1000)"],
      { stdio: "ignore", detached: true },
    );
    await new Promise((r) => setTimeout(r, 500));

    const entry: ServerEntry = {
      kind: "command",
      command: process.execPath,
      args: ["-e", "require('http').createServer((_q, r) => r.end('ok')).listen(8941); setInterval(() => {}, 1000)"],
      env: { PORT: "8941" },
      cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false,
    };
    const configuration: Configuration = { servers: { "test-app": entry }, mappings: {} };
    const pool = new ServerPool({ configuration: () => configuration });

    let said = "";
    try {
      await pool.connection("test-app");
    } catch (error) {
      said = error instanceof Error ? error.message : String(error);
    } finally {
      try { squatter.kill(-squatter.pid!); } catch { squatter.kill(); }
      await pool.close().catch(() => {});
    }

    expect(said, "the failure is named rather than swallowed").toContain("did not start");
    expect(said).toContain("8941");
    expect(said).toContain("lsof -ti:8941");
    // It was guessed at, so it is offered as one to check rather than as the cause.
    expect(said).toContain("if an earlier session is still running");
  });
});

describe("A port somebody else holds is moved out from under the app, and said so", () => {
  it("keeps a configured number that is free, and names one that is not", async () => {
    const squatted = createServer();
    await new Promise<void>((resolve) => squatted.listen(8943, "127.0.0.1", resolve));
    try {
      const busy = await choosePorts({ ISO_PORT: "8943", OTHER: "not-a-port" });
      expect(busy.substituted).toHaveLength(1);
      expect(busy.substituted[0]).toMatchObject({ variable: "ISO_PORT", wanted: "8943" });
      expect(busy.env["ISO_PORT"]).not.toBe("8943");
      expect(busy.env["OTHER"], "only numbers that look like ports are touched").toBe("not-a-port");

      const quiet = await choosePorts({ ISO_PORT: "8944" });
      expect(quiet.substituted, "a free number is left exactly as written").toEqual([]);
      expect(quiet.env["ISO_PORT"]).toBe("8944");
    } finally {
      squatted.close();
      forgetPromised();
    }
  });
});

describe("Two hosts asking for the same app at the same moment", () => {
  it("is answered by taking another number rather than trying the contested one again", async () => {
    // A free number, asked for forcibly: what changed is not availability but that this launch has already
    // lost once, so going back to the number in its configuration would only lose again.
    const forced = await choosePorts({ ISO_PORT: "8947" }, { force: true });
    expect(forced.substituted).toHaveLength(1);
    expect(forced.env["ISO_PORT"]).not.toBe("8947");
    const polite = await choosePorts({ ISO_PORT: "8948" });
    expect(polite.substituted, "and a first attempt is left alone whenever the number is free").toEqual([]);
    forgetPromised();
  });
});
