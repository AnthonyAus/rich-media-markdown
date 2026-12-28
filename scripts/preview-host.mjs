/**
 * A host stand-in, so a board can be looked at without one.
 *
 * A View is an MCP client and nothing else: it speaks JSON-RPC over `postMessage` to the frame that
 * raised it and asks that frame for documents and apps. FreeHand is such a parent, and it is the
 * right place to check a board — but it is also a reason not to check one, since a fault found
 * there is found by a person scrolling a chat pane. This is the other half of the pair: a page that
 * *is* a host, answering the handshake itself and forwarding everything else to the real server
 * over stdio.
 *
 * What it is not: a mock. The View, the canvas and the server below are the ones that ship, and a
 * card's app is served from that server's own previews origin exactly as it is in FreeHand. So what
 * draws — and what fails to — is what a person would see there.
 *
 *     node scripts/preview-host.mjs --space <the Space> --path boards/index.md [--port 8912]
 *
 * Add `?diag=1` to the address and the page reports what the View said and what it drew. That flag
 * exists because a blank page is the worst thing to debug: it says nothing, and every layer above
 * it looks healthy. A page that has drawn nothing after fifteen seconds now says so in red, with
 * what it heard, which is a sentence rather than an interpretation.
 */

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argument = (name, fallback) => {
  const at = process.argv.indexOf(name);
  return at === -1 || at === process.argv.length - 1 ? fallback : process.argv[at + 1];
};

const SPACE = resolve(argument("--space", "."));
const DOCUMENT = argument("--path", "index.md");
const PORT = Number(argument("--port", "8912"));
const VIEWER = join(ROOT, "dist", "ui", "viewer.html");
const CLI = join(ROOT, "dist", "cli.js");

// The server, started as a config file would start it.
const server = spawn(process.execPath, [CLI, "markdown", "mcp", SPACE], {
  env: { ...process.env, MARKDOWN_MCP_ONE_INSTANCE: "1" },
  stdio: ["pipe", "pipe", "pipe"],
});
server.stderr.on("data", (chunk) => process.stderr.write(`[server] ${chunk}`));

/** End this host's own edit, forcibly: whatever holds the mark by now has no one behind it. */
const endOwnEdit = async () => {
  try {
    await ask("tools/call", { name: "_end_edit", arguments: { path: DOCUMENT, force: true } });
  } catch {
    // Nothing to break, or the server is already gone; either way there is nothing to say.
  }
};


// MCP's stdio transport is one JSON-RPC message per line, so the reader is a buffer split on
// newlines and nothing more.
let buffer = "";
let nextId = 1;
const waiting = new Map();

const write = (message) => {
  if (message.method !== "notifications/cancelled") {
    console.log("[out] " + String(message.method) + "#" + String(message.id ?? "-"));
  }
  return server.stdin.write(`${JSON.stringify(message)}\n`);
};
const ask = (method, params) =>
  new Promise((done) => {
    const id = nextId++;
    waiting.set(id, done);
    write({ jsonrpc: "2.0", id, method, params });
  });

server.stdout.on("data", (chunk) => {
  buffer += chunk.toString("utf8");
  let at = buffer.indexOf("\n");
  while (at !== -1) {
    const line = buffer.slice(0, at).trim();
    buffer = buffer.slice(at + 1);
    at = buffer.indexOf("\n");
    if (line.length === 0) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      continue;
    }
    if (message.id !== undefined && waiting.has(message.id)) {
      const settled = waiting.get(message.id);
      waiting.delete(message.id);
      settled(message);
    } else if (message.id !== undefined && message.method !== undefined) {
      // The server asking us something. Nothing here can answer an elicitation, so it is refused by
      // name rather than left to spend the View's fifteen seconds.
      write({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "the preview host answers none of these" } });
    }
  }
});

const hello = await ask("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "preview-host", version: "0.0.0" },
});
write({ jsonrpc: "2.0", method: "notifications/initialized" });
const serverName = hello?.result?.serverInfo?.name ?? "unknown";

const page = (document) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${document}</title>
<style>html,body{margin:0;height:100%;background:#0d1117}iframe{border:0;width:100%;height:100%;display:block}#diag{display:none;color:#8b949e;font:12px ui-monospace,monospace;white-space:pre-wrap;padding:8px}#stuck{position:fixed;left:12px;right:12px;bottom:12px;margin:0;padding:10px 12px;background:#3d1d1d;border:1px solid #6b3535;color:#f0d6d6;font:13px ui-monospace,monospace;white-space:pre-wrap}</style>
</head><body>
<iframe id="view" src="/viewer.html" title="${document}"></iframe>
<pre id="diag"></pre>
<p id="stuck" hidden></p>
<script>
  const view = document.getElementById("view");
  const DOCUMENT = ${JSON.stringify(document)};
  const DIAGNOSTIC = location.search.includes("diag");
  const send = (message) => view.contentWindow.postMessage(message, "*");
  const heard = [];

  window.addEventListener("message", async (event) => {
    const said = event.data;
    if (said === null || typeof said !== "object" || said.jsonrpc !== "2.0") return;
    if (said.method !== undefined) heard.push(said.method + "#" + String(said.id));

    // The handshake is the host's own business: a server has no opinion about display modes.
    if (said.method === "ui/initialize") {
      // A page arriving means the page that was here before is gone, and a View cannot end the
      // edit it was holding on the way out. Breaking the mark here means a reload starts clean
      // instead of being refused by the mark its own previous visit left standing.
      void fetch("/rpc", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: -1, method: "tools/call",
          params: { name: "_end_edit", arguments: { path: DOCUMENT, force: true } } }),
      }).catch(() => undefined);
      send({ jsonrpc: "2.0", id: said.id, result: {
        hostCapabilities: {},
        hostContext: {
          availableDisplayModes: ["inline", "fullscreen"],
          displayMode: "inline",
          name: "preview-host",
        },
      } });
      return;
    }
    // Said once, whenever it is ready to hear it: this is how a View learns which document it is.
    if (said.method === "ui/notifications/initialized") {
      send({ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: { path: DOCUMENT } } });
      return;
    }
    if (said.method === "ui/request-display-mode") {
      send({ jsonrpc: "2.0", id: said.id, result: { mode: said.params?.mode ?? "inline" } });
      return;
    }
    // Everything else is the server's, and this page has no opinion about it either.
    if (said.id !== undefined && said.method !== undefined) {
      try {
        const answer = await fetch("/rpc", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: said.id, method: said.method, params: said.params }),
        }).then((r) => r.json());
        heard.push("answered#" + String(said.id));
        send(answer);
      } catch (error) {
        heard.push("fetch-failed#" + String(said.id));
        send({ jsonrpc: "2.0", id: said.id, error: { code: -32603, message: String(error?.message ?? error) } });
      }
    }
  });

  // A page that has drawn nothing says so, and says what it heard. A dark rectangle asks someone to
  // interpret it, and there is nothing in it to interpret.
  setTimeout(() => {
    const stuck = document.getElementById("stuck");
    let drawn = -1;
    try { drawn = view.contentDocument?.getElementById("app")?.innerHTML.length ?? -1; } catch { drawn = -2; }
    if (drawn > 0) return;
    stuck.hidden = false;
    stuck.textContent = "The view has drawn nothing. Heard: " +
      (heard.length ? heard.join(", ") : "nothing at all") + " — the view holds " + drawn + " bytes.";
    void fetch("/diag", { method: "POST", body: stuck.textContent });
  }, 15000);

  // Press Edit in the frame and say what changed: the question "why does nothing happen when I
  // click this" answered from inside the page rather than by a person scrolling a chat pane.
  if (location.search.includes("probe")) {
    const state = () => {
      try {
        const doc = view.contentDocument;
        const bar = doc.querySelector(".command-bar");
        return "mode=" + (bar?.getAttribute("data-mode") ?? "?") +
          " canvases=" + doc.querySelectorAll(".dashboard-canvas").length +
          " grips=" + doc.querySelectorAll("[data-resize]").length +
          " prose=" + doc.querySelectorAll(".ProseMirror").length;
      } catch (e) { return "unreadable: " + e.message; }
    };
    setTimeout(() => {
      const doc = view.contentDocument;
      const edit = [...doc.querySelectorAll(".command-bar button")]
        .find((b) => /edit/i.test(b.getAttribute("aria-label") || b.getAttribute("title") || ""));
      const labels = [];
      for (const b of doc.querySelectorAll(".command-bar button")) {
        labels.push(b.getAttribute("aria-label") || b.getAttribute("title") || "?");
      }
      const before = state() + " buttons=[" + labels.join(", ") + "] found=" + String(edit !== undefined);
      edit?.dispatchEvent(new view.contentWindow.MouseEvent("click", { bubbles: true }));
      setTimeout(() => {
        const soon = state();
        setTimeout(() => {
          const doc2 = view.contentDocument;
          const band = doc2.querySelector(".dashboard-cell-band");
          const cellsBefore = [...doc2.querySelectorAll(".dashboard-cell")]
            .map((c) => Math.round(c.getBoundingClientRect().left) + "," + Math.round(c.getBoundingClientRect().top));
          if (band !== undefined) {
            const win = view.contentWindow;
            const r = band.getBoundingClientRect();
            const start = { clientX: r.left + 40, clientY: r.top + 6, bubbles: true };
            const at = (kind, x, y) => band.dispatchEvent(
              new win.PointerEvent(kind, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, isPrimary: true, pointerId: 1, pointerType: "mouse" }));
            at("pointerdown", start.clientX, start.clientY);
            at("pointermove", start.clientX, start.clientY + 60);
            at("pointermove", start.clientX, start.clientY + 170);
            at("pointerup", start.clientX, start.clientY + 170);
          }
          setTimeout(() => {
            const cellsAfter = [...view.contentDocument.querySelectorAll(".dashboard-cell")]
              .map((c) => Math.round(c.getBoundingClientRect().left) + "," + Math.round(c.getBoundingClientRect().top));
            const save = view.contentDocument.querySelector('.command-bar button[aria-label*="Save"]');
            const canvas = view.contentDocument.querySelector(".dashboard-canvas");
            const boxes = [...view.contentDocument.querySelectorAll(".dashboard-cell")]
              .map((c) => Math.round(c.getBoundingClientRect().width));
            void fetch("/diag", { method: "POST", body: "canvas width=" +
              (canvas?.getBoundingClientRect().width ?? -1) + " scrollWidth=" + (canvas?.scrollWidth ?? -1) +
              " parent=" + Math.round(canvas?.parentElement?.getBoundingClientRect().width ?? -1) +
              " cells=" + JSON.stringify(boxes) + " window=" + view.contentWindow.innerWidth +
              " || drag band=" + String(band?.className) +
              " before=[" + cellsBefore.join(" ") + "] after=[" + cellsAfter.join(" ") + "]" +
              " saveAriaDisabled=" + (save?.getAttribute("aria-disabled") ?? "?") });
          }, 600);
          const doc2b = view.contentDocument;
          const said = [];
          for (const node of doc2.querySelectorAll('[class*="notice"], [role="status"], [role="alert"]')) {
            const words = (node.textContent ?? "").trim().slice(0, 160);
            if (words !== "") said.push(words);
          }
          void fetch("/diag", { method: "POST",
            body: "at 300ms " + soon + " || later " + state() + " || notices [" + said.join(" ; ") + "]" });
        }, 2000);
      }, 300);
    }, 9000);
  }

  // What the View said and what it drew, for anyone asking why the page is blank. Reached with ?diag.
  if (DIAGNOSTIC) {
    setTimeout(() => {
      const out = document.getElementById("diag");
      let inside = "no frame";
      try {
        const doc = view.contentDocument;
        const box = (selector) => {
          const found = doc.querySelector(selector);
          if (found === null) return selector + "=none";
          const r = found.getBoundingClientRect();
          return selector + "=" + Math.round(r.top) + "," + Math.round(r.height);
        };
        inside = "errs " + JSON.stringify(view.contentWindow.__errs ?? []) +
          " app " + (doc.getElementById("app")?.innerHTML.length ?? -1) + " bytes" +
          " " + ["#app", ".command-bar", ".document", ".document-view"].map(box).join(" ") +
          " scroll " + doc.documentElement.scrollHeight + ">" + doc.documentElement.clientHeight +
          " body " + doc.body.scrollHeight;
      } catch (error) { inside = "unreadable: " + error.message; }
      out.style.display = "block";
      out.textContent = "heard " + heard.join(", ") + " || inside " + inside;
      void fetch("/diag", { method: "POST", body: out.textContent });
    }, 12000);
  }
</script>
</body></html>
`;

createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  // Nothing here is versioned by name, so a browser keeping its own copy would be keeping a View
  // that may have been rebuilt underneath it.
  response.setHeader("cache-control", "no-store");

  if (request.method === "POST" && url.pathname === "/rpc") {
    let asked = "";
    for await (const chunk of request) asked += chunk;
    const said = JSON.parse(asked);
    if (said.method === "tools/call") {
      console.log("[rpc] " + String(said.params?.name) + " " + JSON.stringify(said.params?.arguments ?? {}));
    }
    const answered = (await ask(said.method, said.params ?? {})) ?? {};
    // Two things go on top of what came back, and both were learned the hard way.
    //
    // A server's answer says neither `jsonrpc` nor the id that was asked for: it carries the id of
    // *its own* numbering, which has nothing to do with the number the page used. Echo that back
    // and the View is handed an answer to a question it never asked, which a Bridge drops in
    // silence — so the first page after a start works, by coincidence of two counters counting, and
    // every page after it comes up blank with every layer above looking healthy.
    //
    // And a message that does not say `jsonrpc: "2.0"` is dropped by a protocol-minded reader
    // without a word, so the envelope is stated here rather than left to chance.
    const carried = { ...answered };
    delete carried.id;
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ jsonrpc: "2.0", id: said.id, ...carried }));
    return;
  }

  if (request.method === "POST" && url.pathname === "/diag") {
    let said = "";
    for await (const chunk of request) said += chunk;
    process.stdout.write(`[diag] ${said}\n`);
    response.writeHead(200);
    response.end("ok");
    return;
  }

  if (url.pathname === "/viewer.html") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(await readFile(VIEWER, "utf8"));
    return;
  }

  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(page(DOCUMENT));
}).listen(PORT, "127.0.0.1", () => {
  process.stdout.write(`preview host: ${serverName} serving ${DOCUMENT} from ${SPACE}\nopen http://127.0.0.1:${PORT}/\n`);
});

// On the way out, break this host's own mark before taking the server down: a preview that is
// killed mid-edit would otherwise leave `boards/.index.md.swp` standing, and a mark whose holder
// has gone away refuses every later Edit with "Their edit stands until it ends". Two such marks
// were found in the Space during this work, both left by preview runs rather than by anyone
// editing. Order matters — killing the server first made the release request land on a corpse,
// which was discovered by sending SIGINT and finding the file still there.
for (const stop of ["SIGINT", "SIGTERM"]) {
  process.on(stop, () => {
    void endOwnEdit().then(() => {
      server.kill();
      process.exit(0);
    });
  });
}
