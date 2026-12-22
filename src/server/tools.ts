/**
 * What the Workspace Server exposes. Read-only, and deliberately so: listing documents,
 * reading one, and resolving a relative reference. There is no write tool, because the
 * server is read-only by decision, and no search tool, because search stays with the
 * tools and skills that already operate on the Storage.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { resolveReference } from "../space/references.js";
import { Space } from "../space/space.js";
import type { Storage } from "../storage/storage.js";

export interface ToolDeps {
  space: Space;
  storage: Storage;
}

/**
 * The UI resource our tools render through, per the `ui://` scheme and the profile mime
 * type the specification requires. We hold ourselves to the rules we enforce on others: a
 * tool that offers an interface declares one, and declares it in the shape a host looks for.
 */
import { registerViewer, VIEWER_URI } from "./resource.js";

export const UI_RESOURCE_URI = VIEWER_URI;
export const UI_RESOURCE_MIME_TYPE = "text/html;profile=mcp-app";

function uiMeta(): Record<string, unknown> {
  return { ui: { resourceUri: UI_RESOURCE_URI } };
}

export function createServer({ space, storage }: ToolDeps): McpServer {
  const server = new McpServer({ name: "rich-media-markdown", version: "0.0.0" });
  registerViewer(server);

  server.registerTool(
    "list_documents",
    {
      title: "List documents",
      description:
        "List the documents of a directory in the Space. Directories come first. " +
        "A directory named '.' is the Space root.",
      inputSchema: { directory: z.string().optional().describe("Directory relative to the Space root") },
      _meta: uiMeta(),
    },
    async ({ directory }) => {
      const entries = await storage.list(directory ?? ".");
      const lines = entries.map(
        (entry) => `${entry.isDirectory ? "[dir] " : entry.isDocument ? "[doc] " : "[   ] "}${entry.name}`,
      );
      return { content: [{ type: "text", text: lines.join("\n") || "(empty)" } ] };
    },
  );

  server.registerTool(
    "read_document",
    {
      title: "Read a document",
      description: "Read one document from the Space, byte for byte as it is stored.",
      inputSchema: { path: z.string().describe("Path relative to the Space root") },
      _meta: uiMeta(),
    },
    async ({ path }) => {
      const read = await storage.read(path);
      return {
        content: [{ type: "text", text: read.text }],
        structuredContent: {
          path,
          size: read.fingerprint.size,
          mtimeMs: read.fingerprint.mtimeMs,
        },
      };
    },
  );

  server.registerTool(
    "resolve_reference",
    {
      title: "Resolve a markdown reference",
      description:
        "Resolve a relative reference inside the Space to a document. A directory " +
        "selects index.md. Only references inside the Space resolve.",
      inputSchema: {
        reference: z.string().describe("The relative reference"),
        from: z.string().optional().describe("Directory the reference is written in"),
      },
      _meta: uiMeta(),
    },
    async ({ reference, from }) => {
      const absolute = resolveReference(space, reference, from ?? ".");
      const path = absolute.replace(space.root + "/", "").replace(/^\//, "");
      return {
        content: [{ type: "text", text: path }],
        structuredContent: { path },
      };
    },
  );

  return server;
}
