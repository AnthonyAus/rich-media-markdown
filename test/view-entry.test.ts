import { JSDOM } from "jsdom";
import { afterEach } from "vitest";
import { describe, expect, it } from "vitest";

const dom = new JSDOM(
  `<!doctype html><html data-viewer="rich-media"><body><div id="app"></div></body></html>`,
);
(globalThis as Record<string, unknown>)["document"] = dom.window.document;
(globalThis as Record<string, unknown>)["window"] = dom.window;

import { HostStorage, start } from "../src/ui/entry.js";
import { Bridge } from "../src/ui/bridge.js";

const FILES: Record<string, string> = {
  "index.md": "# Root\n\n```d2 app=isometric\nA -> B\n```\n",
  "about.md": "# About\n",
};

/** The host: it answers the tools the server declares. */
const MAPPED = JSON.stringify({ mappings: { d2: [{ server: "isometric", uri: "ui://iso/scene" }] } });

/**
 * `configuration` defaults to none, because most of these tests are about what happens when
 * nothing is mapped; the ones about mounting pass one.
 */
function hostThatServes(
  files: Record<string, string> = FILES,
  options: {
    configuration?: string;
    mounted?: Record<string, unknown>[];
    spent?: Record<string, unknown>[];
    /** Files the app asked for that we could not serve, which the View is expected to say about. */
    missing?: string[];
  } = {},
) {
  const sent: { method?: string; params?: { name?: string; arguments?: Record<string, unknown> } }[] = [];
  const listeners: ((event: { data: unknown }) => void)[] = [];

  const postMessage = (message: unknown) => {
    sent.push(message as never);
    const { method, params } = message as { method?: string; params?: never };
    if (method === undefined) return;
    // Answer on the next turn, the way a real frame boundary does.
    setTimeout(() => answer(message), 0);
  };

  const answer = (message: unknown) => {
    const { id, params } = message as {
      id: number;
      method?: string;
      params?: { name?: string; arguments?: Record<string, unknown> };
    };
    let result: unknown;
    const mounted = options.mounted;
    const spent = options.spent;
    if (params?.name === "read_document" && params.arguments?.path === "markdown-mcp.json") {
      result =
        options.configuration === undefined
          ? { content: [{ type: "text", text: "{}" }] }
          : { content: [{ type: "text", text: options.configuration }] };
    } else if (params?.name === "_mount_codeblock_app") {
      mounted?.push(params.arguments as Record<string, unknown>);
      result = {
        structuredContent: {
          url: "http://127.0.0.1:9/w/abc",
          grant: "abc",
          ...(options.missing === undefined ? {} : { missingFiles: options.missing }),
        },
      };
    } else if (params?.name === "_unmount_codeblock_app") {
      spent?.push(params.arguments as Record<string, unknown>);
      result = {};
    } else if (params?.name === "list_documents") {
      const directory = (params.arguments?.directory as string) ?? ".";
      const prefix = directory === "." ? "" : `${directory}/`;
      const names = Object.keys(files)
        .filter((name) => !name.includes("/") && (prefix === "" || name.startsWith(prefix)))
        .map((name) => `[doc] ${name}`);
      result = { content: [{ type: "text", text: names.join("\n") }] };
    } else if (params?.name === "read_document") {
      const path = params.arguments?.path as string;
      const text = files[path];
      result =
        text === undefined
          ? { content: [{ type: "text", text: `No document at ${path}` }], isError: true }
          : { content: [{ type: "text", text }] };
    } else {
      result = {};
    }
    for (const listener of listeners) listener({ data: { jsonrpc: "2.0", id, result } });
  };

  return {
    sent,
    target: {
      postMessage,
      addEventListener: (_t: "message", listener: (event: { data: unknown }) => void) =>
        listeners.push(listener),
    } as never,
  };
}

describe("the View, mounted over a host", () => {
  it("asks the host for documents and shows them", async () => {
    const host = hostThatServes();
    const root = dom.window.document.createElement("div");
    dom.window.document.getElementById("app")!.appendChild(root);

    const shell = await start({ root, bridge: new Bridge(host.target) });
    await new Promise((r) => setTimeout(r, 10));

    const asked = host.sent.map((m) => m.params?.name).filter(Boolean);
    expect(asked).toContain("read_document");

    const tree = root.querySelector(".tree");
    expect(tree?.textContent).toContain("index.md");
    expect(shell.currentDocument).toBeTruthy();
  });

  it("handshakes before it asks for anything", async () => {
    const host = hostThatServes();
    const root = dom.window.document.createElement("div");
    const bridge = new Bridge(host.target);
    await start({ root, bridge });
    const methods = host.sent.map((m) => m.method);
    // The specification's name for the first half of the handshake, not MCP's `initialize`.
    expect(methods[0]).toBe("ui/initialize");
    expect(methods).toContain("ui/notifications/initialized");
    // Nothing was asked for before the notification went out.
    const firstAsk = methods.findIndex((m) => m === "tools/call");
    expect(methods.indexOf("ui/notifications/initialized")).toBeLessThan(firstAsk);
  });

  it("says when a codeblock's language has no app mapped to it", async () => {
    const host = hostThatServes();
    const root = dom.window.document.createElement("div");
    await start({ root, bridge: new Bridge(host.target) });
    await new Promise((r) => setTimeout(r, 10));
    const card = root.querySelector(".card");
    expect(card?.textContent).toContain("A -> B");
    // No markdown-mcp.json is served here, so nothing is mapped and it says so.
    expect(root.querySelector(".card .card-info"), "says so from an icon in the corner of the block").not.toBeNull();
    root.querySelector<HTMLButtonElement>(".card-info")?.click();
    expect(root.querySelector(".info-popup p")?.textContent).toContain("markdown-mcp.json");
  });

  it("reads the Space through the tools, and writes through the checked path", async () => {
    // It used to be read-only. Saving now goes through `_save_document`, which refuses a document
    // that moved underneath, so the View can write without pretending the Space is unlocked.
    const host = hostThatServes();
    const storage = new HostStorage(new Bridge(host.target));
    expect(storage.writable).toBe(true);
    const entries = await storage.list(".");
    expect(entries.map((e) => e.relativePath).sort()).toEqual(["about.md", "index.md"]);
    await expect(storage.read("index.md")).resolves.toContain("# Root");
  });

  it("reports a document the host refuses", async () => {
    const host = hostThatServes({ "index.md": "# Root\n" });
    const storage = new HostStorage(new Bridge(host.target));
    // Attached before awaiting: a rejection with no handler is an unhandled error, not a
    // passing test.
    await expect(storage.read("nope.md")).rejects.toThrow(/No document at nope.md/);
  });
});


/**
 * A layout engine's worth of "this is on screen". One stub for the whole file rather than one per
 * test: the mounter builds its observer lazily, and reading a firing function out of a per-test
 * closure kept coming back undefined however carefully it was arranged.
 */
const seenTargets: HTMLElement[] = [];
let deliver: ((entry: { target: HTMLElement; isIntersecting: boolean }) => void) | undefined;
const putOnScreen = async (target: HTMLElement) => {
  deliver?.({ target, isIntersecting: true });
  await new Promise((r) => setTimeout(r, 40));
};
{
  class ScreenWatcher {
    constructor(callback: (entries: { target: HTMLElement; isIntersecting: boolean }[]) => void) {
      deliver = (entry) => callback([entry]);
    }
    observe(target: HTMLElement): void { seenTargets.push(target); }
    disconnect(): void {}
  }
  (globalThis as Record<string, unknown>)["IntersectionObserver"] = ScreenWatcher;
}

describe("The View mounts cards itself, which it did not before", () => {
  /**
   * The shell takes its mount, teardown and consent by injection so a test can drive them — which
   * meant every mounting test passed while the file that boots a real host supplied none of the
   * three, and a card sat showing its source forever with no way to ask. These boot the same entry
   * point a host loads and insist the whole path runs end to end.
   */
  const button = (label: string) =>
    [...dom.window.document.querySelectorAll<HTMLButtonElement>(".consent-ask button")].find((b) => b.textContent === label);
  const settle = (times = 30) => new Promise((r) => setTimeout(r, times));

  afterEach(() => {
    seenTargets.length = 0;
  });

it("names the files the app could not have, rather than leaving a blank frame", async () => {
    const host = hostThatServes(FILES, { configuration: MAPPED, missing: ["vendor/d2.wasm"] });
    const root = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(root);
    await start({ root, bridge: new Bridge(host.target) });
    await settle();

    await putOnScreen(seenTargets[seenTargets.length - 1]!);
    button("Allow")?.click();
    await settle();

    // The frame is there and works as far as we know; what we also know is that one file was not served, and
    // a person looking at an empty diagram deserves that sentence beside it rather than in a log they cannot
    // open from inside a host.
    expect(root.querySelector("iframe"), "the app is framed").not.toBeNull();
    const note = root.querySelector('[data-role="note"]');
    expect(note?.textContent).toContain("vendor/d2.wasm");
    expect(note?.textContent).toContain("could not be available".replace("could not be available", "were not available"));
  });

  it("asks for an app once the block is on screen, and frames what comes back", async () => {
    const mounted: Record<string, unknown>[] = [];
    const host = hostThatServes(FILES, { configuration: MAPPED, mounted });
    const root = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(root);
    await start({ root, bridge: new Bridge(host.target) });
    await settle();

    expect(root.querySelectorAll(".document-view .card"), "the fenced block became a card").toHaveLength(1);
    expect(seenTargets.length, "and was put on watch, so arriving in view means anything").toBe(1);
    expect(mounted, "drawing a card asks nothing of anyone yet").toEqual([]);

    await putOnScreen(seenTargets[0]!);

    // Consent is asked in the document, beside the thing the person wanted to see, rather than
    // behind a dialog inside a frame whose size someone else chose.
    expect(button("Allow"), "asking rather than assuming").toBeTruthy();
    button("Allow")?.click();
    await settle();

    // The block's own lines travel with the ask: an app that draws what it is handed would otherwise fall back
    // to a diagram of its own and parse whatever our refusal said instead.
    expect(mounted[0], "asked by name").toMatchObject({ language: "d2", meta: "app=isometric" });
    expect(String(mounted[0]!["source"] ?? ""), "and carrying the block's text").toContain("A -> B");
    const frame = root.querySelector<HTMLIFrameElement>("iframe");
    expect(frame?.getAttribute("src"), "framed inside the card").toBe("http://127.0.0.1:9/w/abc?doc=current.d23d");
    expect(frame?.title, "titled for whoever reads one out").toBe("d2 codeblock (app=isometric)");
    expect(dom.window.document.querySelector(".consent-ask"), "and the question does not linger").toBeNull();
  });

  it("leaves the source alone when consent is refused, and says why in the card", async () => {
    const mounted: Record<string, unknown>[] = [];
    const host = hostThatServes(FILES, { configuration: MAPPED, mounted });
    const root = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(root);
    await start({ root, bridge: new Bridge(host.target) });
    await settle();

    await putOnScreen(seenTargets[0]!);
    button("Not now")?.click();
    await settle();

    expect(mounted, "a refusal costs the server nothing").toEqual([]);
    expect(root.querySelector(".card-failure")?.textContent, "but the reason is said where the source still is").toContain("not permitted");
  });

  it("does not ask twice about the same server however many blocks there are", async () => {
    const mounted: Record<string, unknown>[] = [];
    const files = { "index.md": "# Two\n\n```d2 app=a\nA -> B\n```\n" };
    const config = JSON.stringify({ mappings: { d2: [{ server: "a" }, { server: "b" }] } });
    const host = hostThatServes(files, { configuration: config, mounted });
    const root = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(root);
    const shell = await start({ root, bridge: new Bridge(host.target) });
    await settle();

    await putOnScreen(seenTargets[0]!);
    button("Allow")?.click();
    await settle();
    const asks = shell.timesConsentAsked;
    expect(asks, "the first block from a server is asked about").toBe(1);

    // Toggling to the other mapped instance reuses the answer already given: asking again for the
    // second diagram would be a tax on the thing being protected.
    root.querySelector<HTMLButtonElement>(".card-chooser button")?.click();
    await settle();
    expect(shell.timesConsentAsked, "one question per server").toBe(asks);
  });
});

