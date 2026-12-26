#!/usr/bin/env node
/**
 * Start the Workspace Server over a Space: `rich-media markdown mcp <directory>`.
 * The directory becomes the root of the Space; everything nested inside it is managed
 * and nothing above it is.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import path from "node:path";
import { Space, SpaceError } from "./space/space.js";
import { FilesystemStorage } from "./storage/filesystem.js";
import { createServer } from "./server/tools.js";
import { createCommentPipeline } from "./server/dispatch.js";
import { PreviewsOrigin } from "./preview/server.js";
import { loadConfiguration } from "./config/config.js";
import { findAppOrigin } from "./mount/origin.js";
import { candidatesFor, chooseCandidate } from "./config/choice.js";
import { ServerPool } from "./client/pool.js";
import { AppLoader } from "./mount/loader.js";
import { announce, peerOrigins } from "./server/peers.js";
import { attachToHub, holdResources, sharingAskedFor, withdrawSocket } from "./server/hub.js";
import type { ToolDeps } from "./server/tools.js";
import { lastUsedPorts, rememberPorts } from "./server/peers.js";

/**
 * What was typed. The shape is `rich-media markdown mcp <directory>`, with flags before
 * the directory. Flags are collected rather than positionally indexed because `markdown`
 * and `mcp` occupy the first two argument slots, and taking a positional index for the
 * directory would read the word `markdown` as if it were a path.
 */
interface Arguments {
  readonly directory?: string | undefined;
  readonly words: string[];
}

function parseArguments(argv: string[]): Arguments {
  const words = argv.slice(2);
  const directory: string[] = [];
  for (const word of words) {
    if (word.startsWith("-")) continue;
    directory.push(word);
  }
  return { words, directory: directory[directory.length - 1] };
}

async function main(argv: string[]): Promise<number> {
  // Asked to share, so knock before building anything: whoever answers already holds the resources, and a second
  // set of them would be the duplication this setting exists to remove.
  if (sharingAskedFor()) {
    try {
      await attachToHub();
      return 0;
    } catch {
      // Nobody holding yet — this copy serves, and says so plainly rather than failing quietly.
    }
  }
  const parsed = parseArguments(argv);
  const [role, transport] = parsed.words;

  if (role !== "markdown" || transport !== "mcp") {
    process.stderr.write(
      `Usage: rich-media markdown mcp <directory>\n` +
        `       markdown names what is rendered, mcp how it is reached.\n`,
    );
    return 2;
  }
  if (parsed.directory === undefined) {
    process.stderr.write("No directory given: the Space must be named.\n");
    return 2;
  }

  let space: Space;
  try {
    space = new Space({ root: path.resolve(parsed.directory) });
  } catch (error) {
    if (error instanceof SpaceError) {
      process.stderr.write(`${error.message}\n`);
      return 1;
    }
    throw error;
  }
  // The previews origin is a second listener on this same process, not a second program.
  // An app mounted in a card must be served from an origin that differs from ours, with a
  // policy set on the response; that listener is where such a document comes from.
  // Numbers from last time, tried first: a host is told which addresses may frame us once and does not ask again,
  // so binding fresh ones after a restart leaves open windows refusing the cards they mount.
  const previews = new PreviewsOrigin({ prefer: lastUsedPorts() });
  const origin = await previews.start();
  // stdout belongs to the protocol. An operator reading a log can still see where it is.
  process.stderr.write(`Previews origin: ${origin}\n`);

  // We are a client as well as a server: a codeblock's app lives on someone else's server,
  // so mounting means fetching it from there and serving it from the origin above.
  const configuration = loadConfiguration(space);
  const pool = new ServerPool({ configuration: () => configuration });
  const loader = new AppLoader({
    pool,
    previews,
    /** What the app declared beside its document, which becomes part of the policy we serve it under. */
    declared: async (candidate) => (await pool.declaredFor(candidate)) ?? {},
    // A per-server decision read from the entry that named the server. Nothing about a mount widens itself
    // into asking for this; the configuration file has to say so.
    sameOrigin: (candidate) => configuration.servers[candidate.server]?.allowSameOrigin === true,
    unsafeEval: (candidate) => configuration.servers[candidate.server]?.allowUnsafeEval === true,
    portNotes: (candidate) =>
      pool.portNotes(candidate.server).map((note) => `${note.variable} ${note.wanted} -> ${note.given}`),
    /**
     * Where an app serves itself from, for the files its document names. Nothing tells us a port in
     * general; what we have is what this server was configured with, so each entry that looks like a
     * port is asked whether it serves the very document we were handed. See `src/mount/origin.ts`.
     */
    origin: async (candidate, document) => {
      const entry = configuration.servers[candidate.server];
      if (entry === undefined) return undefined;
      if (entry.kind === "url") return entry.url.replace(/\/$/, "");
      const ports = Object.values(entry.env ?? {})
        .filter((value): value is string => typeof value === "string" && /^\d{2,5}$/.test(value))
        .map((value) => Number(value));
      return findAppOrigin({ ports, document });
    },
  });

  // The pipeline that answers comment asks: the board every card writes to, and the launcher the
  // environment may wake up. Built once here so reconciliation runs exactly once, before serving.
  const comments = createCommentPipeline(space.root);
  const sessionDeps: ToolDeps = {
    space,
    comments,
    storage: new FilesystemStorage(space),
    apps: {
      mount: async (language, meta, source) => {
        const candidate = chooseCandidate(configuration, language, meta);
        if (candidate === undefined) {
          const asked = /(?:^|\s)app=(\S+)/.exec(meta)?.[1];
          const offered = candidatesFor(configuration, language).map((c) => c.server);
          throw new Error(
            asked === undefined
              ? `No app is mapped to ${language}. Add a mapping in markdown-mcp.json at the Space root.`
              : `No app named "${asked}" is mapped to ${language}.` +
                (offered.length > 0 ? ` It offers: ${offered.join(", ")}.` : " Nothing is mapped to it."),
          );
        }
        return loader.load(candidate, source);
      },
      unmount: (grant) => previews.revoke(grant),
    },
    // Every slot's address, so a host knows which nested frames this View can place — each card lands on an
    // origin of its own, and none of these exists until the process starts.
    // Ours, plus any other live copy of us serving mounts elsewhere — a host gives one window's permission
    // from the copy that served its resource, and cards can be mounted through another entirely.
    previewOrigins: [...previews.origins, ...peerOrigins()],
  };
  rememberPorts(previews.origins);
  const withdrawAnnouncement = announce(previews.origins);

  // Start-up reconciliation happens before serving: whatever the last life of this process left
  // asking is dispatched now, capped questions are given up on, and the log has the receipts.
  await comments.reconcile();

  // Sharing wanted means the first copy holds these resources and answers everyone else's conversation with a
  // session of its own; a later copy hands what it was given straight across instead.
  if (sharingAskedFor()) {
    // A copy that was killed rather than asked to stop leaves its name behind, and a listener cannot take a
    // socket that still has one — so the old name goes first, loudly enough that nothing else could be using it.
    withdrawSocket();
    const holder = holdResources((connection) => {
      const shared = createServer(sessionDeps);
      void shared.connect(new StdioServerTransport(connection, connection));
    });
    withdrawAnnouncement();
    // This copy answers the window it was started for too, over its own pipe — holding the socket must not mean
    // going quiet on the person who asked first.
    const mine = createServer(sessionDeps);
    void mine.connect(new StdioServerTransport());
    holder.close(); // the socket is ours to keep while we live; closing here only removes the listener
    holder.reopen();
    process.stdin.on("end", () => holder.close());
  }
  const server = createServer(sessionDeps);
  const stdio = new StdioServerTransport();
  void server.connect(stdio);

  /**
   * A stdio server that outlives its host holds a port for nothing. The host goes away by
   * closing what we read from, so that is what we watch — and it is watched here rather than
   * left to a promise from `connect()`, which resolves once the connection is *established*.
   */
  let shuttingDown = false;
  // Awaited rather than fired off: exiting while the app servers are still being told to go leaves
  // them running with their ports, which is how an orphan outlives every session that started it.
  const shutdown = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      withdrawAnnouncement();
    await pool.close();
    } catch {
      // A server already gone should not keep us here.
    }
    try {
      await previews.close();
    } catch {
      // Same: the origin has nothing left to say.
    }
    process.exit(0);
  };
  process.stdin.on("end", shutdown);
  process.stdin.on("close", shutdown);

  // A signal is not a cheaper way of leaving; it is the way this process is killed by whoever
  // supervises it. Closing only the previews origin here left every app server running — each
  // holding the port it was configured to bind, which then made the *next* copy die on start with
  // nothing but "Connection closed" to show for it. The same door as the host closing its end.
  const onSignal = () => {
    shutdown();
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  stdio.onclose = shutdown;

  return 0;
}

void main(process.argv).then((code) => {
  process.exitCode = code;
});
