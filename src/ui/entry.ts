/**
 * The View: what a host loads in an iframe.
 *
 * It is an MCP client. It asks the host for documents through the tools the server
 * declares, and mounts the same shell the tests drive — the shell was written to take its
 * storage, renderer and configuration by injection rather than reach for them, which is
 * what makes this file possible at all.
 *
 * Rendering here uses the plain renderer. The milkdown editor arrives with source editing;
 * bundling a browser editor into the first servable interface would have meant two changes
 * landing together instead of one.
 */

import type { Configuration } from "../config/config.js";
import type { Fault } from "../config/faults.js";
import { Shell } from "../shell/shell.js";
import { simpleRenderer } from "../shell/renderer.js";
import type { ShellEntry } from "../shell/shell.js";
import { Bridge } from "./bridge.js";

interface ToolResult {
  readonly content?: { type: string; text?: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

/** The View's Storage: the tools, from the other side of the bridge. */
export class HostStorage {
  constructor(private readonly bridge: Bridge) {}

  readonly writable = false;
  readonly readOnlyReason = "The host serves this Space read-only";

  async list(directory: string): Promise<ShellEntry[]> {
    const prefix = directory === "." ? "" : `${directory.replace(/\/+$/, "")}/`;
    const result = (await this.bridge.request("tools/call", {
      name: "list_documents",
      arguments: { directory },
    })) as ToolResult;
    const text = result.content?.[0]?.text ?? "";
    return text
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => {
        // "[doc] index.md" — the marker is six characters including its space, so the name
        // starts at six. Slicing seven ate the first letter of every filename.
        const kind = line.slice(0, 6);
        const name = line.slice(6).trim();
        return {
          name,
          relativePath: prefix + name,
          isDirectory: kind.startsWith("[dir]"),
          isDocument: kind.startsWith("[doc]"),
        };
      });
  }

  async read(relativePath: string): Promise<string> {
    const result = (await this.bridge.request("tools/call", {
      name: "read_document",
      arguments: { path: relativePath },
    })) as ToolResult;
    if (result.isError) throw new Error(result.content?.[0]?.text ?? "could not be read");
    return result.content?.[0]?.text ?? "";
  }
}

export interface StartOptions {
  readonly root?: HTMLElement;
  readonly bridge?: Bridge;
}

export async function start(options: StartOptions = {}): Promise<Shell> {
  const bridge = options.bridge ?? new Bridge(window.parent as never);
  const root = options.root ?? document.getElementById("app") ?? document.body;

  // The host must not send us anything before this goes out.
  await bridge.handshake({ name: "rich-media-markdown", version: "0.0.0" });

  let configuration: Configuration = { servers: {}, mappings: {} };
  const loaded = await bridge.request("tools/call", {
    name: "read_document",
    arguments: { path: "markdown-mcp.json" },
  });
  // A Space file that is not there is normal, not a fault; its absence means no mappings.
  if (!loaded || typeof loaded === "object") {
    try {
      const text = ((loaded as ToolResult).content?.[0]?.text ?? "").trim();
      if (text.length > 0) configuration = { ...configuration, ...JSON.parse(text) };
    } catch {
      // Not ours to read; the shell says what it can see.
    }
  }

  const storage = new HostStorage(bridge);
  const shell = new Shell({
    root,
    list: (directory) => storage.list(directory),
    read: (relativePath) => storage.read(relativePath),
    render: simpleRenderer,
    configuration: () => configuration,
    faultsFor: async (language: string) => {
      const mapped = configuration.mappings?.[language];
      if (mapped && mapped.length > 0) return [];
      return [
        {
          code: "no-candidates",
          message: `No app is mapped to ${language}.`,
          fix: "Add a mapping for it in markdown-mcp.json at the Space root.",
          languages: [language],
        } satisfies Fault,
      ];
    },
    hasUnsavedEdits: () => false,
    setUnsavedEdits: () => {},
  });
  await shell.start();
  return shell;
}

// A View starts itself in a document that is marked as one. Without the marker, importing
// this module — as a test does — mounts nothing.
if (typeof document !== "undefined" && document.documentElement.dataset["viewer"] === "rich-media") {
  void start().catch((error: unknown) => {
    const app = document.getElementById("app");
    // A bare `TypeError` says nothing, which is how a broken handshake went unnoticed here: the
    // message a host gave was thrown away and only its type survived. Name what failed and why.
    const why = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    if (app) app.textContent = `This view could not start — ${why || "no reason was given"}.`;
  });
}
