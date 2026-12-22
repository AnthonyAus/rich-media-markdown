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
import { PreviewsOrigin } from "./preview/server.js";
import { loadConfiguration } from "./config/config.js";
import { candidatesFor, chooseCandidate } from "./config/choice.js";
import { ServerPool } from "./client/pool.js";
import { AppLoader } from "./mount/loader.js";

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
  const previews = new PreviewsOrigin();
  const origin = await previews.start();
  // stdout belongs to the protocol. An operator reading a log can still see where it is.
  process.stderr.write(`Previews origin: ${origin}\n`);

  // We are a client as well as a server: a codeblock's app lives on someone else's server,
  // so mounting means fetching it from there and serving it from the origin above.
  const configuration = loadConfiguration(space);
  const pool = new ServerPool({ configuration: () => configuration });
  const loader = new AppLoader({ pool, previews });

  const server = createServer({
    space,
    storage: new FilesystemStorage(space),
    apps: {
      mount: async (language, meta) => {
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
        return loader.load(candidate);
      },
      unmount: (grant) => previews.revoke(grant),
    },
  });
  const stdio = new StdioServerTransport();
  void server.connect(stdio);

  /**
   * A stdio server that outlives its host holds a port for nothing. The host goes away by
   * closing what we read from, so that is what we watch — and it is watched here rather than
   * left to a promise from `connect()`, which resolves once the connection is *established*.
   */
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    void pool.close();
    void previews.close();
    process.exit(0);
  };
  process.stdin.on("end", shutdown);
  process.stdin.on("close", shutdown);

  const onSignal = () => {
    void previews.close();
    process.exit(0);
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  stdio.onclose = shutdown;

  return 0;
}

void main(process.argv).then((code) => {
  process.exitCode = code;
});
