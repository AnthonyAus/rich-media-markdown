/**
 * Does one origin per mount buy the isolation `allow-same-origin` would otherwise cost — and what does it
 * take to have it?
 *
 * The objection to granting same-origin was never that scripts are dangerous, but that every app mounted here
 * shares one origin, so a card from one server stands on ground where a card from another leaves things. Each
 * mount on its own port means "same origin" only ever names itself. This frames two mounts on two origins and
 * answers by measurement: does each frame have an origin at all, can it keep something there, and can it read
 * its neighbour's files.
 *
 *     node prototype/per-mount-origin.mjs        # needs Chrome; the answer is a browser behaviour, not ours
 */
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { existsSync } from "node:fs";
import puppeteer from "/Users/anthonypfrunder/git/isometric mcp-app/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!existsSync(CHROME)) {
  console.log("no chrome");
  process.exit(1);
}

const SCRIPT = [
  "<script type=module>",
  "const answer = {};",
  // Does this frame have an origin, which is exactly what `allow-same-origin` decides?
  'answer.origin = (() => { try { return location.origin; } catch (e) { return "opaque (" + (e.name || e) + ")"; } })();',
  // Can it keep something? Same question, asked of storage rather than of the address bar.
  'answer.stored = (() => { try { localStorage.setItem("mine", NAME); return localStorage.getItem("mine"); } catch (e) { return "refused (" + (e.name || e) + ")"; } })();',
  // And can it read the other mount's files? Separate origins make this fail for CORS reasons.
  'answer.neighbour = await fetch("NEIGHBOUR/w/y").then(() => "readable").catch((e) => "refused (" + (e.name || e) + ")");',
  "parent.postMessage(answer, '*');",
  "</script>",
].join("\n");

/** Both addresses, filled in as they are learned; the handler reads them when a frame asks, not before. */
const origins = { one: "", two: "" };

async function mount(name, slot) {
  const other = slot === "one" ? "two" : "one";
  const started = performance.now();
  const server = createServer((_request, response) => {
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
    });
    // Written against whatever the neighbour's address is by now, so neither frame is told about itself.
    const body = SCRIPT.replace("NAME", JSON.stringify(`${name}-secret`)).replace(
      "NEIGHBOUR",
      origins[other],
    );
    response.end(`<!doctype html><meta charset=utf-8><p>${name}</p>${body}`);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        server,
        name,
        origin: `http://127.0.0.1:${server.address().port}`,
        costMs: Math.round(performance.now() - started),
      });
    });
  });
}

const first = await mount("app-one", "one");
origins.one = first.origin;
const second = await mount("app-two", "two");
origins.two = second.origin;

const hostBody =
  '<script>window.__collected=[];addEventListener("message",(e)=>window.__collected.push(e.data));</script>' +
  // The posture under test, named where it can be read: each frame keeps its own origin, nothing more.
  `<iframe sandbox="allow-scripts allow-same-origin" src="${first.origin}/w/x"></iframe>` +
    `<iframe sandbox="allow-scripts allow-same-origin" src="${second.origin}/w/y"></iframe>`;
const host = createServer((_q, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(`<!doctype html><meta charset=utf-8>${hostBody}`);
});
await new Promise((resolve) => host.listen(0, "127.0.0.1", resolve));
const hostOrigin = `http://127.0.0.1:${host.address().port}`;

console.log("[listeners]", JSON.stringify({ one: first.origin, two: second.origin, costEachMs: first.costMs }));

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();
  await page.goto(`${hostOrigin}/`, { waitUntil: "load" });
  await wait(1500);
  console.log("[answers]", JSON.stringify(await page.evaluate(() => window.__collected)));
} finally {
  await browser.close();
  for (const item of [first, second]) item.server.close();
  host.close();
  await wait(100);
}
process.exit(0);
