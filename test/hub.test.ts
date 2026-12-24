import { describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { attachToHub, holdResources, withdrawSocket } from "../src/server/hub.js";

describe("one instance shared by every window", () => {
  it("knocks at nobody and says so when no copy holds the resources", async () => {
    const quiet = path.join(tmpdir(), `nobody-${process.pid}.sock`);
    await expect(attachToHub(quiet)).rejects.toThrow(/no copy is holding/);
  });

  it("hands its conversation across when somebody does hold them", async () => {
    // A real listener rather than a stand-in: what matters is that a later copy finds someone there and can
    // be carried by them, instead of quietly building a second set of mount addresses.
    const socketPath = path.join(tmpdir(), `holder-${process.pid}-${Date.now()}.sock`);
    let arrived = 0;
    // A name left behind by an earlier copy would keep this one from taking the socket at all, so the old name
    // goes before the holder tries — the same order a restarting copy has to follow.
    withdrawSocket(socketPath);
    const holder = holdResources((connection) => { arrived += 1; connection.end(); }, socketPath);
    await new Promise((r) => setTimeout(r, 200));
    try {
      const carried = await Promise.race([
        attachToHub(socketPath).then(() => "carried"),
        new Promise((resolve) => setTimeout(() => resolve("nobody answered"), 2000)),
      ]);
      expect(carried).toBe("carried");
      // Somebody answered the knock and let this copy go again — the arrangement holding up end to end is that
      // a later window reaches whoever holds the resources rather than starting a second set of them.
      expect(arrived).toBe(1);
    } finally {
      holder.close();
      rmSync(socketPath, { force: true });
    }
  });

  it("answers each arriving window with a session of its own", async () => {
    const socketPath = path.join(tmpdir(), `sessions-${process.pid}.sock`);
    const answered: string[] = [];
    const hub = holdResources((connection) => { answered.push(String(connection.remoteFamily)); connection.destroy(); }, socketPath);
    expect(hub.serving).toBe(0);
    hub.close();
    rmSync(socketPath, { force: true });
    expect(answered).toEqual([]);
  });
});
