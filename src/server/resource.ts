/**
 * Serving the View: the resource our tools point at.
 *
 * Two things about this are deliberate. The document is read from disk per request rather
 * than held in memory, so a rebuilt View is what a host gets without a restart. And no
 * `ui.csp` is declared, which is the strictest answer available: with no `frameDomains` the
 * specification says a host must apply `frame-src 'none'`, and we have no nested frames yet.
 * Declaring origins we do not use would be granting ourselves permission we cannot justify.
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

export function registerViewer(server: McpServer): void {
  server.registerResource(
    "viewer",
    VIEWER_URI,
    {
      title: "Space viewer",
      description: "The interface for browsing a Space: its tree, its documents, its command bar.",
      mimeType: VIEWER_MIME_TYPE,
      // No csp declared on purpose — see the note at the top of this file.
      // The modes the View can be shown in. A server SHOULD declare these; a host that has them
      // knows before it renders whether a control we offer is one it can honour.
      _meta: { ui: { availableDisplayModes: ["inline", "fullscreen"] } },
    },
    async () => {
      const text = await readViewer();
      return {
        contents: [{ uri: VIEWER_URI, mimeType: VIEWER_MIME_TYPE, text }],
      };
    },
  );
}
