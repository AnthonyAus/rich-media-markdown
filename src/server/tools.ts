/**
 * What the Workspace Server exposes. Read-only, and deliberately so: listing documents,
 * reading one, and resolving a relative reference. There is no write tool, because the
 * server is read-only by decision, and no search tool, because search stays with the
 * tools and skills that already operate on the Storage.
 */

import { resolve as resolvedPath } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { accepts } from "./arguments.js";
import { describeDocument } from "./describe.js";
import { resolveReference } from "../space/references.js";
import { Space, SpaceError } from "../space/space.js";
import { FilesystemStorage } from "../storage/filesystem.js";
import type { Storage } from "../storage/storage.js";

export interface ToolDeps {
  space: Space;
  storage: Storage;
  /**
   * The comment pipeline: the board and its launcher, built once per server life. Absent means one
   * built from this Space's environment — the normal case.
   */
  comments?: CommentPipeline | undefined;
  /**
   * Mounting, when there is anything to mount. Absent means the server says so plainly rather
   * than failing with a TypeError from somewhere inside.
   */
  apps?: AppMounts;
  /**
   * The origin this session serves mounted apps from, named in the viewer's resource so a host knows
   * the one frame it may place. Absent means nothing to name.
   */
  previewOrigins?: readonly string[];
}

/** What the mount tools need: the loader, the origin, and the configuration to choose from. */
export interface AppMounts {
  mount(language: string, meta: string, source?: string): Promise<Loaded & { url: string }>;
  unmount(grant: string): boolean;
}

/**
 * The UI resource our tools render through, per the `ui://` scheme and the profile mime
 * type the specification requires. We hold ourselves to the rules we enforce on others: a
 * tool that offers an interface declares one, and declares it in the shape a host looks for.
 */
import { chooseCandidate } from "../config/choice.js";
import type { Loaded } from "../mount/loader.js";
import { registerViewer, type ViewerOptions, VIEWER_URI } from "./resource.js";
import { registerSkill } from "./skill.js";
import { SKILLS_EXTENSION, registerSkills, skillsExtensionDeclaration } from "./skills.js";
import { APPS_EXTENSION, appsExtensionDeclaration } from "./apps.js";
import { registerSaving } from "./saving.js";
import { OfferQueue, registerOffers } from "./offers.js";
import { LockStore, registerLocks } from "./locks.js";
import { registerComments } from "./comments.js";
import { createCommentPipeline, type CommentPipeline } from "./dispatch.js";

export const UI_RESOURCE_URI = VIEWER_URI;
export const UI_RESOURCE_MIME_TYPE = "text/html;profile=mcp-app";

export function uiMeta(): Record<string, unknown> {
  return { ui: { resourceUri: UI_RESOURCE_URI } };
}

export function createServer({ space, storage, apps, previewOrigins, comments }: ToolDeps): McpServer {
  /**
   * The Space a call means. A folder the call names wins over the one this server was launched against: that
   * argument is fixed when the process started, while a conversation knows which folder it is standing in. Naming
   * nothing keeps what was always answered, so a caller that says nothing cannot be surprised.
   *
   * A second Space is cheap — a stat and a realpath — and carries its own containment rules, so a folder that is
   * not a Space is refused here rather than read as though it were one.
   */
  function spaceFor(folder: unknown): { space: Space; storage: Storage } | { error: string } {
    const named = typeof folder === "string" ? folder.trim() : "";
    if (named === "") return { space, storage };
    try {
      const other = new Space({ root: resolvedPath(named) });
      return { space: other, storage: new FilesystemStorage(other) };
    } catch (error) {
      return {
        error: error instanceof SpaceError ? error.message
          : `The Space could not be opened: ${named} (${String((error as NodeJS.ErrnoException).code ?? error)})`,
      };
    }
  }

  /** The argument every tool that acts in a Space carries: which Space, marked as the conversation's to answer. */
  const folderArg = () => z.string().optional().default("")
    .describe("The Space to act in. With none given, the Space this server was launched against.")
    .meta({ "x-conversation": "folder" });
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
  // The comment board: questions asked from words, answered by id, dropped when the thread closes —
  // and, when the environment wakes a launcher up, picked up the moment they land.
  const pipeline = comments ?? createCommentPipeline(space.root);
  registerComments(server, pipeline.board);
  registerViewer(server, { previewOrigins });
  // The guidance travels with the server rather than in someone's home directory.
  registerSkill(server);
  registerSkills(server);

  // Both document tools carry a default for every argument they take, and that is for one caller
  // above all: a host's app picker. A picker draws a field per argument and offers to run the tool;
  // an argument with no default is a field nobody can leave blank, so a person who wants to see what
  // a Space holds has to know its layout before they can ask. With defaults both tools run from a
  // picker with no arguments at all — `list_documents` lists the root, `read_document` opens the
  // front page — which is how task-breakdown-tracker's render tool answers a bare nomination against
  // its registered root rather than refusing it.
  server.registerTool(
    "list_documents",
    {
      title: "List documents",
      description:
        "List the documents of a directory in the Space. Directories come first. " +
        "A directory named '.' is the Space root, which is what is listed when none is given.",
      inputSchema: accepts(
        "list_documents",
        {
          directory: z
            .string()
            .optional()
            .default(".")
            .describe("Directory relative to the Space root; '.' is the root itself"),
          folder: folderArg(),
        },
      ),
      _meta: uiMeta(),
    },
    async ({ directory, folder }) => {
      const here = directory ?? ".";
      const target = spaceFor(folder);
      if ("error" in target) return { content: [{ type: "text", text: target.error }], isError: true };
      const entries = await target.storage.list(here);
      const lines = entries.map(
        (entry) => `${entry.isDirectory ? "[dir] " : entry.isDocument ? "[doc] " : "[   ] "}${entry.name}`,
      );
      // The text stays exactly as it has always been: the View parses those lines by position, and
      // reformatting them once already cost a filename its first letter. What joins them is
      // structure, so a caller who does not know where this Space lives can ask and be told rather
      // than go looking through the repository that serves it.
      return {
        content: [{ type: "text", text: lines.join("\n") || "(empty)" }],
        structuredContent: { spaceRoot: target.space.root, directory: here },
      };
    },
  );

  server.registerTool(
    "read_document",
    {
      title: "Read a document",
      description:
        "Read one document from the Space, byte for byte as it is stored. With no path given, the " +
        "Space's own front page is read: index.md where there is one, else the first document the " +
        "root lists.",
      inputSchema: accepts(
        "read_document",
        {
          path: z
            .string()
            .optional()
            .default("")
            .describe("Path relative to the Space root; blank reads the Space's front page"),
          folder: folderArg(),
        },
      ),
      _meta: uiMeta(),
    },
    async ({ path, folder }) => {
      // A blank path is not an error and not a guess either: it is answered with the one document a
      // Space introduces itself by, and the answer says which document was chosen so nothing about
      // the substitution is invisible. `structuredContent.path` carries the document actually read,
      // which is also what a card opened from a picker with no arguments of its own needs.
      const asked = (path ?? "").trim();
      const target = spaceFor(folder);
      if ("error" in target) return { content: [{ type: "text", text: target.error }], isError: true };
      if (asked.length > 0) {
        const read = await target.storage.read(asked);
        return {
          content: [{ type: "text", text: read.text }],
          structuredContent: {
            path: asked,
            defaulted: false,
            size: read.fingerprint.size,
            mtimeMs: read.fingerprint.mtimeMs,
          },
        };
      }
      const frontPage = await frontDocument(target.storage);
      if (frontPage === undefined) {
        return {
          content: [
            {
              type: "text",
              text:
                `No path was given and the Space rooted at ${target.space.root} holds no document to read. ` +
                "Name one, or list the root with list_documents to see what is there.",
            },
          ],
          isError: true,
          structuredContent: { path: "", defaulted: true, spaceRoot: target.space.root },
        };
      }
      const read = await target.storage.read(frontPage);
      return {
        content: [{ type: "text", text: read.text }],
        structuredContent: {
          path: frontPage,
          defaulted: true,
          size: read.fingerprint.size,
          mtimeMs: read.fingerprint.mtimeMs,
        },
      };
    },
  );

  // The caption convention: hosts that show many app cards ask each server for a title and a
  // brief description before they mount anything. Plain `describe`, stable shape — `{ title,
  // summary }` in structuredContent — so any MCP app can answer the same question the same way.
  // It deliberately carries no UI meta: describing content must not mount a second viewer card.
  server.registerTool(
    "describe",
    {
      title: "Describe content",
      description:
        "The title and a brief description of one document in the Space, derived from its front " +
        "matter, first heading or opening prose. For hosts that caption cards: answers { title," +
        " summary }, either possibly empty when the document says nothing more.",
      inputSchema: accepts(
        "describe",
        { path: z.string().describe("Path relative to the Space root") },
      ),
    },
    async ({ path }) => {
      const read = await storage.read(path);
      const { title, summary } = describeDocument(path, read.text);
      return {
        content: [{ type: "text", text: [title, summary].filter(Boolean).join("\n") }],
        structuredContent: { title, summary },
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
      inputSchema: accepts(
        "resolve_reference",
        {
          reference: z.string().describe("The relative reference"),
          from: z.string().optional().describe("Directory the reference is written in"),
          folder: folderArg(),
        },
      ),
      _meta: uiMeta(),
    },
    async ({ reference, from, folder }) => {
      const target = spaceFor(folder);
      if ("error" in target) return { content: [{ type: "text", text: target.error }], isError: true };
      const absolute = resolveReference(target.space, reference, from ?? ".");
      const path = absolute.replace(target.space.root + "/", "").replace(/^\//, "");
      return {
        content: [{ type: "text", text: path }],
        structuredContent: { path },
      };
    },
  );

  return server;
}

/**
 * The document a Space introduces itself by, when no path is named.
 *
 * `index.md` at the root first, because that is the front door the Space's own conventions name.
 * Otherwise the first document the root listing puts up — directories skipped, since they are places
 * rather than documents, and everything after them is already in name order. Nothing is invented
 * here: this reads the same listing `list_documents` shows for the root, so the two agree by
 * construction, and a Space holding nothing answers `undefined` rather than reaching for a file that
 * is not there.
 */
async function frontDocument(storage: Storage): Promise<string | undefined> {
  let entries;
  try {
    entries = await storage.list(".");
  } catch {
    // A root that cannot be listed holds nothing readable as far as this question is concerned;
    // the caller says so plainly rather than passing the failure through twice.
    return undefined;
  }
  const named = entries.find((entry) => entry.isDocument && entry.name === "index.md");
  if (named !== undefined) return named.name;
  return entries.find((entry) => entry.isDocument)?.name;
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
    "_mount_codeblock_app",
    {
      title: "Mount a codeblock app",
      description:
        "Serve a codeblock's app from this server's previews origin, and return the URL its " +
        "frame should load. The app's bytes come from the server that serves it; the policy is " +
        "set here, on the response.",
      inputSchema: accepts(
        "_mount_codeblock_app",
        {
          language: z.string().describe("The codeblock's language"),
          meta: z
            .string()
            .optional()
            .describe("The info string after the language, e.g. 'app=isometric-diagram'"),
          source: z
            .string()
            .optional()
            .describe(
              "The block's own text, which an app that draws what it is handed can ask for by name",
            ),
        },
      ),
      _meta: uiMeta(),
      annotations: { readOnlyHint: false, idempotentHint: false },
    },
    async ({ language, meta, source }) => {
      try {
        const loaded = await apps.mount(language, meta ?? "", source);
        // Named after the URL, because a reader told the card mounted and also that something was left
        // behind needs both sentences rather than one of them inferred.
        const said: { type: "text"; text: string }[] = [{ type: "text", text: loaded.url }];
        if (loaded.missing.length > 0) {
          said.push({
            type: "text",
            text: `Mounted, but ${loaded.missing.length} file${loaded.missing.length === 1 ? "" : "s"} it asked for could not be served: ${loaded.missing.join(", ")}. The card may not run completely.`,
          });
        }
        if (loaded.ports !== undefined && loaded.ports.length > 0) {
          said.push({
            type: "text",
            text: `The app was told different ports because it was configured with ones already in use: ${loaded.ports.join(", ")}.`,
          });
        }
        return {
          content: said,
          structuredContent: {
            url: loaded.url,
            grant: loaded.grant,
            policy: loaded.policy,
            bytes: loaded.bytes,
            // Named so a host can say what is missing instead of showing an app that fails quietly.
            missingFiles: loaded.missing,
            movedPorts: loaded.ports ?? [],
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
    "_unmount_codeblock_app",
    {
      title: "Release a mounted app",
      description:
        "Revoke a grant so nothing it served resolves afterwards. Call it when a card goes away; " +
        "a grant must not outlive the card that holds it.",
      inputSchema: accepts(
        "_unmount_codeblock_app",
        { grant: z.string().describe("The grant _mount_codeblock_app returned") },
      ),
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
