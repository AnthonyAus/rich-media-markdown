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

function main(argv: string[]): number {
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
  const server = createServer({ space, storage: new FilesystemStorage(space) });
  void server.connect(new StdioServerTransport());
  return 0;
}

process.exitCode = main(process.argv);
