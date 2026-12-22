import { JSDOM } from "jsdom";
import { mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfigForm } from "../src/config/form.js";
import { ConfigPanel, fromTextarea, toTextarea } from "../src/shell/config-panel.js";
import { Space } from "../src/space/space.js";

const dom = new JSDOM("<!doctype html><html><body><div id='app'></div></body></html>");
(globalThis as Record<string, unknown>)["document"] = dom.window.document;

let outside: string;
let root: string;
let personal: string;
let form: ConfigForm;

beforeEach(() => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "panel-test-")));
  root = path.join(outside, "space");
  mkdirSync(root);
  personal = path.join(outside, "personal.json");
  writeFileSync(personal, JSON.stringify({ servers: { iso: { command: "isometric" } } }));
  form = new ConfigForm(new Space({ root })).usePersonalFile(personal);
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

function panel() {
  // One panel at a time: a stale one from an earlier test would be read instead.
  const app = dom.window.document.getElementById("app")!;
  app.innerHTML = "";
  const element = dom.window.document.createElement("aside");
  app.appendChild(element);
  return new ConfigPanel({ panel: element, form });
}

const mappingsText = () =>
  (dom.window.document.querySelector<HTMLTextAreaElement>('[data-role="mappings"]')?.value ?? "").trim();

describe("the configuration panel", () => {
  it("draws what the file holds, with no state of its own", () => {
    const p = panel();
    p.draw();
    expect(mappingsText()).toBe("");

    writeFileSync(
      path.join(root, "markdown-mcp.json"),
      JSON.stringify({ mappings: { d2: [{ uri: "ui://d23d/scene", server: "iso" }] } }),
    );
    p.draw();
    expect(mappingsText()).toBe("d2\tui://d23d/scene\tiso");
  });

  it("shows a hand edit made after the panel was last drawn", () => {
    const p = panel();
    p.draw();
    writeFileSync(
      path.join(root, "markdown-mcp.json"),
      JSON.stringify({ mappings: { mermaid: [{ uri: "ui://m", server: "iso" }] } }),
    );
    p.draw();
    expect(mappingsText()).toContain("mermaid");
  });

  it("saves what it shows and nothing else", () => {
    const p = panel();
    p.draw();
    const area = dom.window.document.querySelector<HTMLTextAreaElement>('[data-role="mappings"]')!;
    area.value = "d2\tui://d23d/scene\tiso";
    (dom.window.document.querySelector('[data-role="save-configuration"]') as HTMLElement).click();

    const onDisk = JSON.parse(readFileSync(path.join(root, "markdown-mcp.json"), "utf8"));
    expect(onDisk.mappings.d2).toEqual([{ uri: "ui://d23d/scene", server: "iso" }]);
    expect(onDisk.servers).toBeUndefined();
  });

  it("refuses a save when the file changed since it was read", () => {
    const p = panel();
    p.draw();
    const area = dom.window.document.querySelector<HTMLTextAreaElement>('[data-role="mappings"]')!;
    area.value = "d2\tui://d23d/scene\tiso";
    // Someone else saves in the meantime.
    writeFileSync(
      path.join(root, "markdown-mcp.json"),
      JSON.stringify({ mappings: { mermaid: [{ uri: "ui://m", server: "iso" }] } }),
    );
    (dom.window.document.querySelector('[data-role="save-configuration"]') as HTMLElement).click();

    const onDisk = JSON.parse(readFileSync(path.join(root, "markdown-mcp.json"), "utf8"));
    expect(onDisk.mappings.d2).toBeUndefined();
    expect(onDisk.mappings.mermaid).toBeDefined();
  });

  it("says so when what was typed cannot be read", () => {
    const p = panel();
    p.draw();
    const area = dom.window.document.querySelector<HTMLTextAreaElement>('[data-role="mappings"]')!;
    area.value = "this is not a mapping";
    (dom.window.document.querySelector('[data-role="save-configuration"]') as HTMLElement).click();
    expect(dom.window.document.querySelector(".config-report")?.textContent).toContain("could not be read");
  });

  it("round-trips mappings through the text form", () => {
    const mappings = { d2: [{ uri: "ui://a", server: "one" }, { uri: "ui://b", server: "two" }] };
    expect(fromTextarea(toTextarea(mappings))).toEqual(mappings);
  });

  it("names the server it serves in the panel, and keeps secrets out of it", () => {
    const p = panel();
    p.draw();
    expect(dom.window.document.querySelector("p")?.textContent).toContain("markdown-mcp.json");
    expect(dom.window.document.querySelector("p")?.textContent).toContain("may be committed");
  });
});
