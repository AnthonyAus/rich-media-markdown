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
  /**
   * Mounting, when there is anything to mount. Absent means the server says so plainly rather
   * than failing with a TypeError from somewhere inside.
   */
  apps?: AppMounts;
}

/** What the mount tools need: the loader, the origin, and the configuration to choose from. */
export interface AppMounts {
  mount(language: string, meta: string): Promise<Loaded & { url: string }>;
  unmount(grant: string): boolean;
}

/**
 * The UI resource our tools render through, per the `ui://` scheme and the profile mime
 * type the specification requires. We hold ourselves to the rules we enforce on others: a
 * tool that offers an interface declares one, and declares it in the shape a host looks for.
 */
import { chooseCandidate } from "../config/choice.js";
import type { Loaded } from "../mount/loader.js";
import { registerViewer, VIEWER_URI } from "./resource.js";
import { registerSkill } from "./skill.js";
import { SKILLS_EXTENSION, registerSkills, skillsExtensionDeclaration } from "./skills.js";
import { APPS_EXTENSION, appsExtensionDeclaration } from "./apps.js";
import { registerSaving } from "./saving.js";
import { OfferQueue, registerOffers } from "./offers.js";
import { LockStore, registerLocks } from "./locks.js";
import { CommentBoard, registerComments } from "./comments.js";

export const UI_RESOURCE_URI = VIEWER_URI;
export const UI_RESOURCE_MIME_TYPE = "text/html;profile=mcp-app";

export function uiMeta(): Record<string, unknown> {
  return { ui: { resourceUri: UI_RESOURCE_URI } };
}

export function createServer({ space, storage, apps }: ToolDeps): McpServer {
  // The Skills extension is declared alongside the resources capability, which the specification
  // requires both of. A client issues skills/list and skills/get only after observing it.
  const server = new McpServer(
    { name: "rich-media-markdown", version: "0.0.0" },
    {
      capabilities: {
        extensions: {
          [APPS_EXTENSION]: appsExtensionDeclaration(),
          [SKILLS_EXTENSION]: skillsExtensionDeclaration(),
        },
      },
    },
  );
  registerSaving(server, { space, storage });
  // The queue of offers waiting to be acted on: beside the documents, never among them.
  registerOffers(server, OfferQueue.at(space.root));
  // The edit records: vim-style swap files beside the documents, marking who is writing.
  registerLocks(server, new LockStore(space.root));
  // The comment board: questions asked from words, answered by id, dropped when the thread closes.
  registerComments(server, CommentBoard.at(space.root));
  registerViewer(server);
  // The guidance travels with the server rather than in someone's home directory.
  registerSkill(server);
  registerSkills(server);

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

  if (apps !== undefined) registerAppTools(server, apps);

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

/**
 * Mounting a codeblock's app.
 *
 * These exist because the frame lives in the harness and the bytes live on someone else's
 * server: something has to carry a URL across that boundary, and a tool is what a View is
 * able to ask for. T09 settled the *document* surface — list and read, no search, no writes —
 * and this does not reopen that: mounting is a capability the documents never had.
 *
 * Mounting is not idempotent: each call issues a grant, and a grant must not outlive the card
 * that holds it, so `unmount` exists to spend it.
 */
function registerAppTools(server: McpServer, apps: AppMounts): void {
  server.registerTool(
    "mount_codeblock_app",
    {
      title: "Mount a codeblock app",
      description:
        "Serve a codeblock's app from this server's previews origin, and return the URL its " +
        "frame should load. The app's bytes come from the server that serves it; the policy is " +
        "set here, on the response.",
      inputSchema: {
        language: z.string().describe("The codeblock's language"),
        meta: z
          .string()
          .optional()
          .describe("The info string after the language, e.g. 'app=isometric-diagram'"),
      },
      _meta: uiMeta(),
      annotations: { readOnlyHint: false, idempotentHint: false },
    },
    async ({ language, meta }) => {
      try {
        const loaded = await apps.mount(language, meta ?? "");
        return {
          content: [{ type: "text", text: loaded.url }],
          structuredContent: {
            url: loaded.url,
            grant: loaded.grant,
            policy: loaded.policy,
            bytes: loaded.bytes,
          },
        };
      } catch (error) {
        return {
          content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
          isError: true,
        };
      }
    },
  );

  server.registerTool(
    "unmount_codeblock_app",
    {
      title: "Release a mounted app",
      description:
        "Revoke a grant so nothing it served resolves afterwards. Call it when a card goes away; " +
        "a grant must not outlive the card that holds it.",
      inputSchema: { grant: z.string().describe("The grant mount_codeblock_app returned") },
      _meta: uiMeta(),
      annotations: { readOnlyHint: false, idempotentHint: true },
    },
    async ({ grant }) => {
      const revoked = apps.unmount(grant);
      return {
        content: [
          {
            type: "text",
            text: revoked
              ? "That app is no longer served."
              : "No app is mounted at that grant; nothing was served from it.",
          },
        ],
        structuredContent: { revoked },
      };
    },
  );
}
