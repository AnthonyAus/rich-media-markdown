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
import type { Card } from "../mount/card.js";
import { createDocumentRenderer } from "../shell/renderer.js";
import type { ShellEntry } from "../shell/shell.js";
import { Bridge, splitSides } from "./bridge.js";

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

  // Reads cannot write; saving goes through `_save_document`, which checks the version the person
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
      name: "_save_document",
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

/**
 * Whether an app from this server may run, asked in the document rather than behind it.
 *
 * A dialog would be the obvious shape and is the wrong one here: this View lives in a frame whose
 * size the host decides, and a modal inside it can cover the very document the question is about.
 * So the question goes where the card is, in words a person reads next to what they were trying to
 * see, and resolves when they answer or close it.
 */
/** Our name in a handshake, so an app knows who answered it rather than guessing. */
const VIEW_VERSION = "0.5.0";

/** The room a mounted frame actually has, reported because apps ask and size themselves to fit it. */
function frameSizeOf(frame: HTMLIFrameElement): { width: number; height: number } {
  const box = frame.getBoundingClientRect();
  return { width: Math.round(box.width), height: Math.round(box.height) };
}

/**
 * The frames we have mounted: where each is served from, whose card it belongs to, and the block's own text.
 */
const mountedFrames = new Map<HTMLIFrameElement, { origin: string; card: Card; source?: string }>();

/** Which of its questions each frame has already been asked about, so the history says each once. */
const heardFrom = new Map<HTMLIFrameElement, Set<string>>();

let answeringSetup = false;

/**
 * Answer the questions mounted apps ask, and only of the frames we mounted.
 *
 * An app written as a widget inside a host opens by asking us something, then says when it has finished opening —
 * and that second moment is when its text can actually be heard. Handing the code over when the document merely
 * loaded had it arriving while the app was still working out who it was talking to: nobody listening yet, a
 * spinner forever, and a history claiming the handover went. So the readiness announcement is what triggers it.
 *
 * The listener is registered here rather than at module load because the same file is imported by tests with no
 * window attached, and looking up answers by comparing windows rather than keying on the frame element — what
 * arrives is the window that spoke, and reading it as an element made every lookup miss.
 */
function answerMountedApps(): void {
  if (answeringSetup || typeof globalThis.addEventListener !== "function") return;
  answeringSetup = true;
  globalThis.addEventListener("message", (event: MessageEvent) => {
    let held: { origin: string; card: Card; source?: string } | undefined;
    let speakerFrame: HTMLIFrameElement | undefined;
    for (const [frame, entry] of mountedFrames) {
      if (frame.contentWindow === event.source) {
        held = entry;
        speakerFrame = frame;
        break;
      }
    }
    const asked = event.data as { method?: string; id?: number | string; params?: unknown } | null;
    if (held === undefined || asked === null || typeof asked !== "object" || asked.method === undefined) return;
    // The text goes across whether or not the opening notice ever arrives. Their app answered nothing after
    // `ui/initialize` while mine answers everything after it, and the difference is inside a host I cannot see from
    // here — so rather than betting the diagram on a notice that may never come, the code is offered a few times
    // over the first moments and then left alone. An app that heard it ignores the rest; one that missed it gets
    // its second chance, which is the difference between a spinner and a diagram for somebody who cannot debug it.
    if (asked.method === "ui/initialize") {
      const text = held.source;
      if (text !== undefined && text.trim().length > 0) {
        if (speakerFrame === undefined) return;
        const offers = [0, 400, 1200, 3000];
        for (const delay of offers) {
          const target = speakerFrame;
          globalThis.setTimeout(() => {
            if (target.contentWindow === null) return;
            target.contentWindow.postMessage(
              {
                jsonrpc: "2.0",
                method: "ui/notifications/tool-input",
                params: { arguments: { code: text, language: held.card.spec.language, source: text } },
              },
              "*",
            );
          }, delay);
        }
      }
    }

    // Every question it asks is written down, once each: a history showing "answered the opening question" and
    // nothing after could mean the app never spoke again or that we ignored it, and the list settles which.
    let said: Set<string> | undefined;
    for (const [frame, entry] of mountedFrames) {
      if (entry === held) {
        said = heardFrom.get(frame) ?? new Set<string>();
        heardFrom.set(frame, said);
        break;
      }
    }
    if (said !== undefined && !said.has(asked.method)) {
      said.add(asked.method);
      held.card.record(`it asked for ${asked.method}`);
    }
    const speaker = event.source as unknown as Window;

    // It has finished opening, so now is the moment to say what to draw.
    if (asked.method === "ui/notifications/initialized") {
      const text = held.source;
      if (text !== undefined && text.trim().length > 0) {
        speaker.postMessage(
          {
            jsonrpc: "2.0",
            method: "ui/notifications/tool-input",
            params: { arguments: { code: text, language: held.card.spec.language, source: text } },
          },
          "*",
        );
        held.card.record(`told it what to draw once it had opened (${text.split("\n").length} lines)`);
      }
      return;
    }

    if (asked.method !== "ui/initialize") return;
    // Answered in the shape the app validates against: a negotiated protocol version echoed back from what it asked
    // for rather than a number of our own invention, who we are, and no host capabilities beyond ones we genuinely
    // have. Claiming `serverTools` or downloads we never answer would fail the app later, silently. Said in the
    // card's history too, because "never asked", "asked and unanswered" and "answered, still waiting" are three
    // different faults wearing one symptom.
    held.card.record("answered the question it opens with");
    const requested = (asked.params as { protocolVersion?: string } | undefined)?.protocolVersion;
    speaker.postMessage(
      {
        jsonrpc: "2.0",
        id: asked.id,
        result: {
          protocolVersion: typeof requested === "string" ? requested : "2025-11-21",
          hostInfo: { name: "rich-media-markdown", version: VIEW_VERSION },
          hostCapabilities: {},
          hostContext: { containerDimensions: frameSizeOf(event.source as unknown as HTMLIFrameElement) },
        },
      },
      "*",
    );
  });
}

/**
 * Tell a mounted app what to draw, for the apps that wait to be told rather than fetching it themselves.
 *
 * Some views are written as widgets inside a host: they sit at "Waiting for…" until a message arrives carrying
 * the code, and never look at their own address for anything. Framing such an app successfully is not the same
 * as giving it something to render, so the block's text goes across once the document has arrived — recorded in
 * the card's history either way, because silence here is indistinguishable from an app that simply failed.
 */
function handOver(
  card: Card,
  frame: HTMLIFrameElement,
  url: string,
): void {
  const source = card.spec.source;
  if (source === undefined || source.trim().length === 0) return;
  let target: string;
  try {
    // Sent to the mount's own address rather than '*', so the code cannot travel to a page that moved the frame.
    target = new URL(url).origin;
  } catch {
    return;
  }
  mountedFrames.set(frame, { origin: target, card, source });
  frame.addEventListener("unload", () => mountedFrames.delete(frame));
  // Registration only. What to draw goes across when the app says it has finished opening — sending at load time
  // had it arriving before anybody was listening, which reads exactly like a message that never landed.
}

function askConsent(server: string): Promise<boolean> {
  return new Promise((resolve) => {
    const doc = globalThis.document;
    const answer = (yes: boolean) => {
      holder.remove();
      resolve(yes);
    };
    const holder = doc.createElement("div");
    holder.className = "consent-ask";
    holder.setAttribute("role", "group");
    const text = doc.createElement("p");
    text.textContent = `An app from ${server} wants to run here. Allow it? Its source stays readable below whether you say yes or no.`;
    const allow = doc.createElement("button");
    allow.textContent = "Allow";
    allow.setAttribute("aria-label", `Allow apps from ${server} to run in this document`);
    allow.addEventListener("click", () => answer(true));
    const refuse = doc.createElement("button");
    refuse.textContent = "Not now";
    refuse.setAttribute("aria-label", `Keep apps from ${server} out of this document`);
    refuse.addEventListener("click", () => answer(false));
    holder.append(text, allow, refuse);
    doc.body?.appendChild(holder);
    allow.focus?.();
  });
}

export async function start(options: StartOptions = {}): Promise<Shell> {
  // Sent to the frame that raised this one, heard on this one: a host answers into the frame, so
  // listening on the parent would hear nothing and the page would draw nothing. See `splitSides`.
  const bridge = options.bridge ?? new Bridge(splitSides(window.parent as never, window as never));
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
  // What the host said it can do, said the same way as the modes above: a capability is read as presence, and
  // an ask is only made of a host that has said it could take one.
  const hostCapabilities =
    ((loaded0 as { hostCapabilities?: Record<string, unknown> })?.hostCapabilities) ?? {};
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
  // Each mounted card's grant, so leaving a document spends exactly what was issued.
  const grants = new Map<Card, string>();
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
      await bridge.request("tools/call", { name: "_offer_concept", arguments: offer });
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
    // A link leaving the Space is the host's to open: asked through the protocol's own surface, which reaches
    // the person's own browser (or, for the mcp-app conventions, their very next card). When the host cannot
    // take it, the address goes to the clipboard so the person carries it themselves rather than losing it.
    openOutside: async (url: string) => {
      if (hostCapabilities["openLinks"] === undefined) {
        return { opened: false, message: "This host does not say it can open links, so none was asked for." };
      }
      try {
        await bridge.request("ui/open-link", { url });
        return { opened: true };
      } catch (err) {
        const said = err instanceof Error ? err.message : String(err);
        try {
          await navigator.clipboard.writeText(url);
          return { opened: false, message: `${said} The address is copied to the clipboard.` };
        } catch {
          return { opened: false, message: `${said} Copy it by hand: ${url}` };
        }
      }
    },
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
      if (result.isError) {
        // The Space's own sentence travels on: "No such reference: ..." reads as an answer,
        // while "was refused" reads as a broken wire.
        const said = (result.content ?? []).map((part) => part.text ?? "").join(" ").trim();
        return { message: said.length > 0 ? said : `The Space refused "${target}".` };
      }
      const settledOn = result.structuredContent?.path;
      return typeof settledOn === "string" && settledOn.length > 0
        ? { path: settledOn }
        : { message: `This Space holds no document called "${target}".` };
    },
    save: (relativePath: string, text: string, expected: { size: number; mtimeMs: number }) =>
      storage.save(relativePath, text, expected),
    // The edit record: marked on entering Edit, released on leaving, answered while typing. All
    // three go through tools like everything else — the card touches no filesystem of its own.
    acquireEdit: async (relativePath: string) => {
      const result = (await bridge.request("tools/call", {
        name: "_begin_edit",
        arguments: { path: relativePath, holder },
      })) as ToolResult;
      if (!result.isError) return undefined;
      return result.content?.map((part) => part.text ?? "").join(" ") || "The edit could not be taken.";
    },
    releaseEdit: async (relativePath: string) => {
      await bridge.request("tools/call", {
        name: "_end_edit",
        arguments: { path: relativePath, holder },
      });
    },
    // Comment traffic goes through the board like everything else — the card holds no socket of
    // its own, so questions wait on the board and answers are read back by id.
    sendComment: async (ask: { document: string; anchor: string; body: string }) => {
      const result = (await bridge.request("tools/call", {
        name: "_send_comment",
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
        name: "_comment_replies",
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
      await bridge.request("tools/call", { name: "_drop_comment", arguments: { id } });
    },
    editStatus: async (relativePath: string) => {
      const result = (await bridge.request("tools/call", {
        name: "_edit_status",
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
    /**
     * A card's app, asked for by the two tools that exist for it.
     *
     * The grant comes back with the URL and is kept beside the card that holds it, because a grant
     * must not outlive its frame: spending it means naming which one, and the shell hands over the
     * card rather than an id we might have mixed up.
     */
    mount: async (card) => {
      // A choice made on this card is honoured here rather than remembered elsewhere: the block's
      // own info string says which app it wants, so naming the chosen one is how that reaches the
      // server without writing anything back into the file.
      // The language is the fence's, whichever candidate on this card was toggled: a Candidate names
      // an app among those mapped to one language, never a different language.
      const wanted_server = (card.chosen ?? card.spec).server;
      const named = /(?:^|\s)app=\S+/.test(card.spec.meta);
      const wanted = wanted_server;
      const meta =
        wanted !== undefined
          ? named
            ? card.spec.meta.replace(/app=\S+/, `app=${wanted}`)
            : `${card.spec.meta} app=${wanted}`.trim()
          : card.spec.meta;
      card.record(`asked ${wanted_server ?? card.spec.language}'s server for an app`);
      const result = (await bridge.request("tools/call", {
        name: "_mount_codeblock_app",
        // The block's own lines travel with the request, so an app drawing what it is handed has something
        // to hand rather than a fallback of its own to guess at.
        arguments: { language: card.spec.language, meta, ...(card.spec.source ? { source: card.spec.source } : {}) },
      })) as ToolResult & {
        structuredContent?: {
          url?: string;
          grant?: string;
          missingFiles?: readonly string[];
          movedPorts?: readonly string[];
        };
      };
      const url = result.structuredContent?.url;
      if (result.isError || url === undefined) {
        // Said in the card's own history before it is thrown, so a failure has somewhere to be read from.
        card.record(`refused: ${result.content?.map((part) => part.text ?? "").join(" ") || "no app was served"}`);
        throw new Error(result.content?.map((part) => part.text ?? "").join(" ") || "No app was served.");
      }
      const moved = result.structuredContent?.movedPorts ?? [];
      if (moved.length > 0) card.record(`its ports were moved: ${moved.join(", ")}`);
      card.record(`served from ${url}`);
      const grant = result.structuredContent?.grant;
      if (typeof grant === "string") grants.set(card, grant);
      // Framed, titled, and given nothing it does not need: the policy on the response is what
      // bounds it, and this only says what the frame is for to whoever is reading a screen reader.
      // Registered here rather than at load: the app asks the moment its document starts, so a listener set up
      // later would miss the one question it needs answered before it will listen to anything else.
      answerMountedApps();
      const frame = globalThis.document.createElement("iframe");
      // Only asked where an app looks for that name; handing it to every app would be handing out something
      // nobody reads, dressed up as though it were meaningful.
      const wantsNamedSource = /(?:^|\s)app=(?:[^\s]*\bd2\b)/i.test(meta) || card.spec.language === "d2";
      frame.src = wantsNamedSource ? `${url}${url.includes("?") ? "&" : "?"}doc=current.d23d` : url;
      frame.title = `${card.spec.language} codeblock${meta ? ` (${meta})` : ""}`;
      frame.setAttribute("loading", "lazy");
      // An address that stops answering says so in one line rather than leaving a blank rectangle for someone
      // to interpret. Browsers report nothing else about a frame whose document failed to arrive.
      frame.onerror = () => {
        card.record("the address handed back never answered");
        card.note(`The app at ${url} did not answer.`);
      };
      // An app that speaks the host protocol rather than fetching its own file has to be *told* what to draw.
      // Mermaid's view sits on "Waiting for…" until a `ui/notifications/tool-input` arrives carrying `code`, so
      // without this the card frames successfully and shows a spinner forever — mounted, permitted, and empty.
      handOver(card, frame, url);
      card.markMounted(frame);
      const unfetched = result.structuredContent?.missingFiles ?? [];
      if (unfetched.length > 0) {
        card.record(`${unfetched.length} file(s) it asked for could not be served: ${unfetched.join(", ")}`);
        card.note(
          `Mounted, but ${unfetched.length} file${unfetched.length === 1 ? "" : "s"} it asked for were not available: ` +
            `${unfetched.join(", ")}.`,
        );
      }
    },
    teardownCard: (card) => {
      const grant = grants.get(card);
      grants.delete(card);
      if (grant === undefined) return;
      void bridge.request("tools/call", { name: "_unmount_codeblock_app", arguments: { grant } });
    },
    /**
     * Consent, asked of the person in their own document rather than assumed.
     *
     * Once per server for the life of this View — the ledger remembers, so this runs for the first
     * block from a server and never for the tenth. Saying no is an answer, not a fault: the source
     * stays on screen either way.
     */
    consent: (server: string) => askConsent(server),
    displayModes: () => ({ available, current }),
    setDisplayMode: async (mode: string) => {
      const result = (await bridge.request("ui/request-display-mode", { mode })) as { mode?: string };
      // The host answers with the mode it ended up in, which is not always the one asked for.
      current = result?.mode ?? mode;
      if (current !== mode) shell.setFullScreen(current === "fullscreen");
      // After the change rather than before: the new shape is what makes an old measure wrong, so asking
      // earlier would scale against the width we are leaving.
      shell.relayoutCards();
    },
  });
  await shell.start();
  // A host resizing us says nothing about it — no message arrives either way — so the surface is watched
  // directly. Coarse enough not to run on every pixel of a drag.
  if (typeof globalThis.ResizeObserver === "function") {
    let pending = false;
    const watch = new globalThis.ResizeObserver(() => {
      if (pending) return;
      pending = true;
      setTimeout(() => {
        pending = false;
        shell.relayoutCards();
      }, 120);
    });
    const root = document.getElementById("app");
    if (root !== null) watch.observe(root);
  }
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
