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

function main(argv: string[]): number {
  const directory = argv[2];
  if (directory === undefined) {
    process.stderr.write("Usage: rich-media markdown mcp <directory>\n");
    return 2;
  }
  let space: Space;
  try {
    space = new Space({ root: path.resolve(directory) });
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
