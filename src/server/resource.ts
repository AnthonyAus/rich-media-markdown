/**
 * Serving the View: the resource our tools point at.
 *
 * Two things about this are deliberate. The document is read from disk per request rather
 * than held in memory, so a rebuilt View is what a host gets without a restart.
 *
 * What *is* declared now is the one nested frame this View has: an app's document, served from our
 * own previews origin. Without it the specification's strictest reading applies — `frame-src 'none'`
 * for a view that named no domains — and a host obeying that blocks every card, which is what
 * "This content is blocked" was: not a refusal from us but a permission we never asked for. The
 * declaration is the port this session's previews are actually on, because wildcards are refused by
 * hosts that check; naming something else would be asking for more than the frame needs.
 */

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export const VIEWER_URI = "ui://rich-media-markdown/viewer.html";
export const VIEWER_MIME_TYPE = "text/html;profile=mcp-app";

/**
 * Where the built View sits.
 *
 * Found from the package root rather than from this file's own location: compiled, this
 * module lives in `dist/server/`, but under test it is loaded from `src/`, and a path
 * computed from either would be right in one place and wrong in the other. The root is the
 * one thing both can agree on.
 */
export function viewerPath(from: string = import.meta.url): string {
  return path.join(packageRoot(from), "dist", "ui", "viewer.html");
}

function packageRoot(from: string): string {
  let directory = path.dirname(fileURLToPath(from));
  for (let i = 0; i < 8; i++) {
    if (existsSync(path.join(directory, "package.json"))) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  throw new Error("Could not find the package root from " + from);
}

export async function readViewer(): Promise<string> {
  const file = viewerPath();
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    throw new Error(
      `The View has not been built (${file}). Run \`npm run build\`, which compiles and bundles it.`,
    );
  }
  // A document still carrying the placeholder is a template, not a View: the bundle never
  // went in, and serving it would put a page on screen with nothing mounted.
  if (text.includes("<!--BUNDLE-->")) {
    throw new Error(
      `The View has not been bundled (${file}). Run \`npm run build\`; the template is not the View.`,
    );
  }
  return text;
}

export interface ViewerOptions {
  /**
   * Where this session serves mounted apps from. Named here so a host can allow the frame this View
   * places; absent means nothing to allow, and the strictest reading stands.
   */
  /**
   * Every origin a card may be served from. All of them are named, because each mount lands on one of its
   * own and a host is told which addresses may be framed when this registers rather than later — by which
   * time the address in question does not exist yet. A wildcard would be refused outright by any host worth
   * honouring; so would naming only the first, leaving five of six mounts blocked.
   */
  readonly previewOrigins?: readonly string[] | undefined;
}

export function registerViewer(server: McpServer, options: ViewerOptions = {}): void {
  server.registerResource(
    "viewer",
    VIEWER_URI,
    {
      title: "Space viewer",
      description: "The interface for browsing a Space: its tree, its documents, its command bar.",
      mimeType: VIEWER_MIME_TYPE,
      // The modes the View can be shown in. A server SHOULD declare these; a host that has them
      // knows before it renders whether a control we offer is one it can honour.
      _meta: {
        ui: {
          availableDisplayModes: ["inline", "fullscreen"],
          ...(options.previewOrigins === undefined ? {} : { csp: { frameDomains: [...options.previewOrigins] } }),
        },
      },
    },
    async () => {
      const text = await readViewer();
      return {
        // Named on the document as well as on the listing: that is where a host looks when it is
        // about to frame this one, and a permission only in the list is a permission not read.
        contents: [
          {
            uri: VIEWER_URI,
            mimeType: VIEWER_MIME_TYPE,
            text,
            ...(options.previewOrigins === undefined
              ? {}
              : {
                  _meta: { ui: { csp: { frameDomains: [...options.previewOrigins] } } },
                }),
          },
        ],
      };
    },
  );
}
