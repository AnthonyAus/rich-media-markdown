/**
 * The View: what a host loads in an iframe.
 *
 * It is an MCP client. It asks the host for documents through the tools the server
 * declares, and mounts the same shell the tests drive — the shell was written to take its
 * storage, renderer and configuration by injection rather than reach for them, which is
 * what makes this file possible at all.
 *
 * The document is rendered by milkdown. What is *edited* is not: editing is a textarea
 * holding the file's own text, because milkdown's serialiser re-flows the document it
 * writes and a save must not rewrite a file nobody meant to reformat.
 */

import type { Configuration } from "../config/config.js";
import type { Fault } from "../config/faults.js";
import { Shell } from "../shell/shell.js";
import { createDocumentRenderer } from "../shell/renderer.js";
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

  /** What each document was read as, so a save can be checked against it. */
  private readonly versions = new Map<string, { size: number; mtimeMs: number }>();

  versionOf(relativePath: string): { size: number; mtimeMs: number } | undefined {
    return this.versions.get(relativePath);
  }

  // Reads cannot write; saving goes through `save_document`, which checks the version the person
  // was shown before it writes anything.
  readonly writable = true;
  readonly readOnlyReason = "";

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
    // Remembered, because a save is only honest if it is checked against the version the person
    // was shown rather than against whatever is on disk when the save arrives.
    const shaped = (result as { structuredContent?: { size?: number; mtimeMs?: number } })
      .structuredContent;
    if (shaped?.size !== undefined && shaped.mtimeMs !== undefined) {
      this.versions.set(relativePath, { size: shaped.size, mtimeMs: shaped.mtimeMs });
    }
    return result.content?.[0]?.text ?? "";
  }

  /** Write the document, through the checked path the server owns. */
  async save(
    relativePath: string,
    text: string,
    expected: { size: number; mtimeMs: number },
  ): Promise<{ written: boolean; message?: string; bothVersions?: boolean }> {
    const result = (await this.bridge.request("tools/call", {
      name: "save_document",
      arguments: { path: relativePath, text, size: expected.size, mtimeMs: expected.mtimeMs },
    })) as ToolResult & { structuredContent?: { refused?: boolean } };
    const message = result.content?.map((part) => part.text ?? "").join(" ") ?? "";
    if (!result.isError) {
      this.versions.set(relativePath, expected);
      return { written: true, message };
    }
    // A refused save hands back both versions; the choice is the person's, and it is whole-file.
    return { written: false, message, bothVersions: result.structuredContent?.refused === true };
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
  const loaded0 = await bridge.handshake({ name: "rich-media-markdown", version: "0.0.0" });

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

  // What the host said it can do, from the handshake. A View MUST NOT ask for a mode the host has
  // not said it has, so this is read before the shell is built rather than guessed at later.
  const hello =
    (loaded0 as {
      hostContext?: {
        availableDisplayModes?: string[];
        displayMode?: string;
        /** What the harness calls itself, if it says. */
        name?: string;
      };
    }) ?? {};
  const hostContext = hello.hostContext ?? {};
  const available = hostContext.availableDisplayModes ?? [];
  let current = hostContext.displayMode ?? "inline";

  let unsaved = false;
  // What the mounting call asked for, waited for with a bound: the host says it once, whenever
  // it feels like, and a View that gambles on the timing opens elsewhere on the unlucky day. The
  // bound is generous because the words travel far — page, proxy, nested frame, RPC back — and a
  // patience measured in milliseconds loses to a chain measured in hops. A host that will never
  // say anything costs one bounded pause at boot, and nothing after.
  const mountPathOf = async (): Promise<string | undefined> => {
    const said = await bridge.settleMount(4000);
    const asked = said?.["path"];
    return typeof asked === "string" && asked.length > 0 ? asked : undefined;
  };
  // Named for this mount: the record needs to know which view took the edit, so it can give it
  // back to the same one. A fresh card is a fresh editor as far as the record is concerned.
  const holder =
    globalThis.crypto?.randomUUID?.().slice(0, 8) ?? `editor-${Math.random().toString(36).slice(2)}`;
  const storage = new HostStorage(bridge);
  const render = await createDocumentRenderer();
  const shell = new Shell({
    root,
    list: (directory) => storage.list(directory),
    read: (relativePath) => storage.read(relativePath),
    render,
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
    // What a concept is offered to. The harness names itself in the handshake when it says anything,
    // and "the harness" is what is left when it does not — a name invented here would be a name the
    // person does not recognise.
    harnessName: () => hello.hostContext?.name ?? "the harness",
    // Into the Space's own queue: durable, and waited on by whoever comes looking. The harness
    // sees an offer on its next turn; nothing here starts a turn in the person's chat.
    offerConcept: async (offer: { document: string; anchor: string; body: string; prompt: string }) => {
      await bridge.request("tools/call", { name: "offer_concept", arguments: offer });
    },
    hasUnsavedEdits: () => unsaved,
    setUnsavedEdits: (dirty: boolean) => {
      unsaved = dirty;
    },
    // Read late, when the shell starts: the notification arrives shortly after initialization,
    // and by the time the shell opens its first document it has landed. Nothing races it — a
    // host that sends none simply never sets it, and the Space's own order answers.
    initialDocument: mountPathOf,
    versionOf: (relativePath: string) => storage.versionOf(relativePath),
    // One rule for a markdown reference: the same one `resolve_reference` uses, so a link and a
    // tool cannot disagree about where a relative reference goes.
    // The tool asks for the **directory** a reference is written in, and a link is written in a
    // document: markdown resolves a relative reference against the document's own directory. So
    // the directory is the containing document with its last segment taken off. Handing the tool
    // the document itself is refused — the Space walks `from`'s parents and one of them is a file —
    // and a refused link reads on screen as a broken link rather than as a wrong argument.
    resolveLink: async (target: string, containingDocument: string) => {
      const cut = containingDocument.lastIndexOf("/");
      const directory = cut === -1 ? "." : containingDocument.slice(0, cut);
      const result = (await bridge.request("tools/call", {
        name: "resolve_reference",
        arguments: { reference: target, from: directory },
      })) as ToolResult & { structuredContent?: { path?: string } };
      if (result.isError) return undefined;
      return result.structuredContent?.path;
    },
    save: (relativePath: string, text: string, expected: { size: number; mtimeMs: number }) =>
      storage.save(relativePath, text, expected),
    // The edit record: marked on entering Edit, released on leaving, answered while typing. All
    // three go through tools like everything else — the card touches no filesystem of its own.
    acquireEdit: async (relativePath: string) => {
      const result = (await bridge.request("tools/call", {
        name: "begin_edit",
        arguments: { path: relativePath, holder },
      })) as ToolResult;
      if (!result.isError) return undefined;
      return result.content?.map((part) => part.text ?? "").join(" ") || "The edit could not be taken.";
    },
    releaseEdit: async (relativePath: string) => {
      await bridge.request("tools/call", {
        name: "end_edit",
        arguments: { path: relativePath, holder },
      });
    },
    // Comment traffic goes through the board like everything else — the card holds no socket of
    // its own, so questions wait on the board and answers are read back by id.
    sendComment: async (ask: { document: string; anchor: string; body: string }) => {
      const result = (await bridge.request("tools/call", {
        name: "send_comment",
        arguments: ask,
      })) as ToolResult & { structuredContent?: { ask?: { id?: string } } };
      if (result.isError) {
        throw new Error(result.content?.map((part) => part.text ?? "").join(" ") || "The comment could not be sent.");
      }
      const id = result.structuredContent?.ask?.id;
      if (id === undefined) throw new Error("The comment went out without an id to answer by.");
      return id;
    },
    fetchReplies: async (ids: readonly string[]) => {
      const result = (await bridge.request("tools/call", {
        name: "comment_replies",
        arguments: { ids: [...ids] },
      })) as ToolResult & {
        structuredContent?: { replies?: { commentId?: string; text?: string }[] };
      };
      const replies = result.structuredContent?.replies ?? [];
      return replies
        .filter((reply): reply is { commentId: string; text: string } =>
          typeof reply.commentId === "string" && typeof reply.text === "string")
        .map((reply) => ({ commentId: reply.commentId, text: reply.text }));
    },
    dropComment: async (id: string) => {
      await bridge.request("tools/call", { name: "drop_comment", arguments: { id } });
    },
    editStatus: async (relativePath: string) => {
      const result = (await bridge.request("tools/call", {
        name: "edit_status",
        arguments: { path: relativePath },
      })) as ToolResult & {
        structuredContent?: {
          lock?: { notes?: unknown[] } | undefined;
          size?: number | undefined;
          mtimeMs?: number | undefined;
        };
      };
      const answered = result.structuredContent;
      if (answered === undefined) return undefined;
      return {
        notesTotal: answered.lock?.notes?.length ?? 0,
        size: answered.size,
        mtimeMs: answered.mtimeMs,
      };
    },
    displayModes: () => ({ available, current }),
    setDisplayMode: async (mode: string) => {
      const result = (await bridge.request("ui/request-display-mode", { mode })) as { mode?: string };
      // The host answers with the mode it ended up in, which is not always the one asked for.
      current = result?.mode ?? mode;
      if (current !== mode) shell.setFullScreen(current === "fullscreen");
    },
  });
  await shell.start();
  shell.setFullScreen(current === "fullscreen");

  // A host may change how it shows the View without asking us, and the browser may change it under
  // the fullscreen API. Both are the same question: are we filling the screen right now?
  bridge.onMessage((method, params) => {
    if (method !== "ui/notifications/host-context-changed") return;
    const changed = (params ?? {}) as { displayMode?: string };
    if (changed.displayMode) {
      current = changed.displayMode;
      shell.setFullScreen(current === "fullscreen");
    }
  });
  globalThis.document?.addEventListener("fullscreenchange", () => {
    shell.setFullScreen(Boolean(globalThis.document?.fullscreenElement));
  });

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
