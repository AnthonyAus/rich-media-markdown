/**
 * Declaring that this server is an app server.
 *
 * We serve `text/html;profile=mcp-app` and name a `ui://` resource in every tool's `_meta`, so we
 * are an MCP application in every way that matters — but a capability is how a host is *told*.
 * The extension is `io.modelcontextprotocol/ui` (SEP-1865).
 *
 * FreeHand computes a flag from exactly this declaration and does not act on it yet, which is why
 * the absence went unnoticed: it worked by luck rather than by design. A host that begins gating
 * rendering on the declaration would have refused an app that was serving perfectly well.
 */

export const APPS_EXTENSION = "io.modelcontextprotocol/ui";
export const VIEWER_MIME = "text/html;profile=mcp-app";

/**
 * Empty settings are the whole declaration. The specification gives `mimeTypes` to the **client**,
 * which says which types it can render; a server saying it supports apps has nothing further to
 * add, and inventing a field here would be claiming knowledge we do not have.
 */
export function appsExtensionDeclaration(): Record<string, never> {
  return {};
}
