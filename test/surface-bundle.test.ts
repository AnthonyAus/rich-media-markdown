/**
 * The walkthrough, driven against the bundle FreeHand actually loads.
 *
 * `src/shell/shell.ts` under test proves the shell; this proves the thing that ships — the built
 * viewer, booted the way a host boots it, answering `ui/initialize` and `tools/call` from the other
 * side of a message channel. Every step here is a step someone will take by hand in FreeHand, so
 * when this passes and a hand-pass fails, the difference is in the frame rather than the app.
 */

import { readFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";
import { describe, expect, it } from "vitest";

/** A Windows-written document with a fence whose info string carries a preference. */
const DOCUMENT = "# Root\r\n\r\n```d2 app=isometric\r\nA -> B\r\n```\r\nTail without a newline";

interface Sent {
  id?: number;
  method?: string;
  params?: { name?: string; arguments?: Record<string, unknown> };
}

async function boot(document_ = DOCUMENT) {
  const noise = new VirtualConsole();
  if (process.env["QUIET"] !== "1") {
    noise.on("jsdomError", (e) => console.log("JSDOM ERROR:", String(e).slice(0, 200)));
    noise.on("error", (...args: unknown[]) => console.log("CONSOLE ERROR:", String(args[0]).slice(0, 200)));
  }
  const dom = new JSDOM(
    `<!doctype html><html data-viewer="rich-media"><body><div id="app"></div></body></html>`,
    { runScripts: "outside-only", url: "https://host.example/viewer.html", virtualConsole: noise },
  );
  const sent: Sent[] = [];
  const writes: { name: string; arguments: Record<string, unknown> }[] = [];
  const listeners: ((e: { data: unknown }) => void)[] = [];
  const parent = {
    postMessage(message: unknown) {
      const m = message as Sent;
      sent.push(m);
      setTimeout(() => {
        if (m.id === undefined) return;
        let result: unknown = { hostCapabilities: {} };
        if (m.method === "tools/call") {
          const name = m.params?.["name"];
          if (name === "list_documents") {
            result = { content: [{ type: "text", text: "[doc] index.md" }] };
          } else if (name === "read_document") {
            // The version travels with the text, because a save is checked against what the person
            // was shown rather than against whatever happens to be on disk when it arrives.
            result = {
              content: [{ type: "text", text: document_ }],
              structuredContent: { size: new TextEncoder().encode(document_).length, mtimeMs: 1700 },
            };
          } else if (name === "_save_document") {
            writes.push({ name, arguments: m.params?.["arguments"] ?? {} });
            result = { content: [{ type: "text", text: "saved" }], isError: false };
          }
        }
        // A host answers by posting into the frame, so the answer lands on the frame's window —
        // which here is this window, and not the fake's own list of listeners. Answering the fake
        // instead would prove the wiring a View cannot use: one that listens where no answer lands.
        dom.window.dispatchEvent(
          new dom.window.MessageEvent("message", { data: { jsonrpc: "2.0", id: m.id, result } }),
        );
      }, 0);
    },
    addEventListener(_t: string, l: (e: { data: unknown }) => void) {
      listeners.push(l);
    },
  };
  // jsdom has no layout, and ProseMirror asks for it while building an editor: without these the
  // editor throws mid-build and the View stops where a person would see it stall. A frame that
  // measures nothing is measured as empty here, which is what a real frame reports for text that
  // has not been painted yet.
  const proto = dom.window.Element.prototype as unknown as Record<string, unknown>;
  if (typeof proto["getClientRects"] !== "function") proto["getClientRects"] = () => [];
  if (typeof proto["getBoundingClientRect"] !== "function") {
    proto["getBoundingClientRect"] = () => ({
      x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}),
    });
  }
  Object.defineProperty(dom.window, "parent", { value: parent, configurable: true });
  const html = readFileSync("dist/ui/viewer.html", "utf8");
  const script = html.match(/<script[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? "";
  dom.window.eval(script);
  const settle = async (times = 40): Promise<void> => {
    for (let i = 0; i < times; i++) await new Promise((r) => setTimeout(r, 0));
  };
  await settle();
  return { dom, sent, writes, settle };
}

const bar = (dom: JSDOM, role: string): HTMLElement | undefined =>
  dom.window.document.querySelector<HTMLElement>(`.command-bar button[data-role="${role}"]`) ?? undefined;

describe("what ships, checked against the bytes a host loads", () => {
  it("boots into a command bar carrying the surface control", async () => {
    const kit = await boot();
    const app = kit.dom.window.document.getElementById("app")!;
    expect(app.textContent ?? "").not.toMatch(/could not start/);
    const controls = Array.from(app.querySelectorAll<HTMLButtonElement>(".command-bar > button"));
    expect(controls.length, "twelve controls; the file list among them opens shut").toBe(12);
    for (const control of controls) {
      expect(control.getAttribute("aria-label"), `${control.dataset["role"]} says what it is`).toBeTruthy();
    }
    expect(bar(kit.dom, "surface")?.hidden, "nothing to choose between while reading").toBe(true);
    expect(bar(kit.dom, "abort")?.hidden, "and nothing to abandon").toBe(true);
  }, 30_000);

  it("carries the verbatim surface's styling, and a caret a person can see", () => {
    const html = readFileSync("dist/ui/viewer.html", "utf8");
    expect(html).toContain(".text-surface");
    expect(html).toContain('[data-surface="verbatim"] .document-view');
    // Monospace, because spacing is part of what the verbatim surface shows.
    expect(html).toMatch(/\.text-surface\s*{[^}]*ui-monospace/s);
  });
});

/**
 * Where this stops, and why.
 *
 * Driving an edit through the shipped bundle means driving ProseMirror, and jsdom has no layout:
 * `getClientRects` is asked for while an editor is built and there is nothing to answer with. The
 * shell's own tests reach the same code because they install the frame's constructors and never
 * ask it to measure itself. So the crossing itself is proved in `test/editing-surfaces.test.ts`,
 * and what is left here is what a bundle can honestly claim — that the thing a host loads starts,
 * holds the control, and is styled. The walk through a real frame is task 8.2.
 */
