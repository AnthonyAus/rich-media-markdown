/**
 * One set of resources shared by every window that asks for us — opt-in.
 *
 * A host opens a connection per window rather than one per machine, so five windows mean five processes, each
 * binding mount ports nobody else declared. The peer registry makes that harmless; this ends it instead: the
 * first copy holds the configuration, the app pool and the previews origin, and later copies hand their
 * conversation over rather than starting their own. Every address then belongs to whoever the resources belong
 * to, however many connections arrive.
 *
 * Off unless asked for, and worth saying plainly why: a shared process has one failure mode that matters more
 * than the duplication it removes. If it dies, every window loses its server at once instead of one. Reaching
 * that deliberately is the point of a setting; falling into it would not be.
 */

import { connect, createServer, type Socket } from "node:net";
import { mkdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** Where the holder listens. Later copies knock here instead of building their own. */
export function hubSocket(): string {
  return process.env["MARKDOWN_MCP_HUB"] ?? path.join(homedir(), ".cache", "markdown-mcp", "hub.sock");
}

/** Whether sharing is wanted. Absent means each copy stands alone, as it always has. */
export function sharingAskedFor(): boolean {
  const asked = process.env["MARKDOWN_MCP_ONE_INSTANCE"];
  return asked === "1" || asked === "true";
}

/**
 * Hand a running conversation to whoever holds the resources.
 *
 * Bytes are forwarded as they arrive rather than framed: the far end gives each connection a session of its own,
 * so there is nothing to multiplex and inventing a protocol would add a way to fail. Both ends closing is how a
 * conversation finishes; either going quiet first ends it too, rather than leaving a window held open for nothing.
 */
export function attachToHub(socketPath = hubSocket()): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = connect(socketPath);
    link.once("connect", () => {
      process.stdin.pipe(link);
      link.pipe(process.stdout);
      link.on("close", resolve);
      link.on("error", reject);
      process.stdin.on("end", () => link.end());
    });
    // Nobody listening is not a fault — it means no copy holds the resources yet, so this one should serve.
    link.once("error", (_reason: Error) => reject(new Error("no copy is holding the resources")));
  });
}

/** Hold the resources and answer each arriving conversation with a session of its own. */
export function holdResources(
  sessions: (connection: Socket) => void,
  socketPath = hubSocket(),
): { close: () => void; reopen: () => void; serving: number } {
  mkdirSync(path.dirname(socketPath), { recursive: true });
  let counted = 0;
  const listener = createServer((connection: Socket) => {
    counted += 1;
    sessions(connection);
    connection.on("close", () => {
      counted -= 1;
    });
    connection.on("error", () => connection.destroy());
  });
  // A listener that cannot take its name would leave every later copy knocking at nothing and finding nobody,
  // which is worse than saying so here.
  listener.on("error", (why: Error) => {
    process.stderr.write(`[shared instance] could not answer at ${socketPath}: ${why.message}\n`);
  });
  listener.listen(socketPath);
  return {
    close: () => listener.close(),
    // Asked for by a copy serving its own window as well: it needs no listener of its own, but keeping one costs
    // nothing and lets a later copy arrive while this one is busy.
    reopen: () => {
      if (!listener.listening) listener.listen(socketPath);
    },
    get serving() {
      return counted;
    },
  };
}

/** Remove a socket left behind by a copy that died, which happens more often than anyone would like. */
export function withdrawSocket(socketPath = hubSocket()): void {
  rmSync(socketPath, { force: true });
}
