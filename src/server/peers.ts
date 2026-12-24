/**
 * Which other copies of us serve mounts from, and where.
 *
 * A host runs one connection per window rather than one per machine, so five windows mean five servers, each
 * binding its own six ports. A window's permission to frame anything comes from the copy that served *its*
 * resource — which is not necessarily the copy that answers the tool call behind a card opened in another
 * window. The result is a diagram mounted perfectly well at an address the frame was never allowed to reach:
 * grey box, nothing on screen, and every part of the chain reporting success.
 *
 * So each copy announces the addresses it serves, and reads back what the others announced. Naming a sibling's
 * port is not a permission borrowed from anywhere; it is ours, bound by us, currently alive — checked rather
 * than assumed, because an entry left by a process we killed would name nothing.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** Where copies of us leave their names, keyed by process. */
export function registryDirectory(): string {
  return path.join(process.env["MARKDOWN_MCP_REGISTRY"] ?? path.join(homedir(), ".cache", "markdown-mcp"), "origins");
}

/** Whether a process is still there, asked rather than guessed. */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Announce this copy's addresses, returning the means to withdraw them. */
export function announce(origins: readonly string[], directory = registryDirectory()): () => void {
  const file = path.join(directory, `${process.pid}.json`);
  mkdirSync(directory, { recursive: true });
  writeFileSync(file, JSON.stringify({ pid: process.pid, origins }));
  let withdrawn = false;
  return () => {
    if (withdrawn) return;
    withdrawn = true;
    rmSync(file, { force: true });
  };
}

/** The addresses other live copies serve, this one's own excluded. */
export function peerOrigins(directory = registryDirectory()): readonly string[] {
  if (!existsSync(directory)) return [];
  const found: string[] = [];
  for (const name of readdirSync(directory)) {
    if (!name.endsWith(".json")) continue;
    try {
      const recorded = JSON.parse(readFileSync(path.join(directory, name), "utf8")) as {
        pid?: number;
        origins?: unknown;
      };
      if (typeof recorded.pid !== "number" || recorded.pid === process.pid) continue;
      if (!alive(recorded.pid)) {
        // Left behind by a copy we killed, which happens more often than anyone would like. Saying nothing is
        // better than declaring an address that answers nobody.
        rmSync(path.join(directory, name), { force: true });
        continue;
      }
      if (Array.isArray(recorded.origins)) found.push(...recorded.origins.filter((o): o is string => typeof o === "string"));
    } catch {
      continue;
    }
  }
  return [...new Set(found)];
}

/**
 * The numbers this machine used last, remembered rather than rediscovered.
 *
 * A host is told which addresses may frame us once and does not ask again, so binding different ports after a
 * restart leaves every open window refusing the cards it mounts — "This content is blocked", with nothing here to
 * show for it. Written by whoever binds them and read by whoever comes next; kept beside the announcements rather
 * than in one of them, because the announcements are withdrawn when a copy stops and the numbers outlive it on
 * purpose.
 */
const PORTS_FILE = "ports.json";

function portsFile(directory?: string): string {
  return path.join(directory ?? registryDirectory(), PORTS_FILE);
}

/** Note where mounts were served from, so the next copy can try the same numbers first. */
export function rememberPorts(origins: readonly string[], directory?: string): void {
  const ports = origins
    .map((origin) => Number(/:(\d+)\/?$/.exec(origin)?.[1]))
    .filter((port): port is number => Number.isInteger(port) && (port as number) > 0);
  if (ports.length === 0) return;
  mkdirSync(path.dirname(portsFile(directory)), { recursive: true });
  writeFileSync(portsFile(directory), `${JSON.stringify({ ports })}\n`);
}

/** The numbers used last, oldest intent first. Empty when nothing has been recorded yet. */
export function lastUsedPorts(directory?: string): readonly number[] {
  let read: string;
  try {
    read = readFileSync(portsFile(directory), "utf8");
  } catch {
    return [];
  }
  try {
    const parsed = JSON.parse(read) as { ports?: unknown };
    const ports = Array.isArray(parsed.ports) ? parsed.ports : [];
    return ports.filter((port): port is number => typeof port === "number" && Number.isInteger(port) && port > 0);
  } catch {
    // A file we cannot read is worth less than no file at all: fresh numbers cost nothing here.
    return [];
  }
}
