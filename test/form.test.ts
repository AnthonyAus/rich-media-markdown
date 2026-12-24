import { mkdirSync, mkdtempSync, realpathSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { StaleWrite } from "../src/io/atomic.js";
import { ConfigForm } from "../src/config/form.js";
import { SecretInSpace } from "../src/config/config.js";
import { Space } from "../src/space/space.js";

let outside: string;
let root: string;
let personal: string;
let space: Space;
let form: ConfigForm;

beforeEach(() => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "form-test-")));
  root = path.join(outside, "space");
  mkdirSync(root);
  personal = path.join(outside, "personal.json");
  writeFileSync(personal, JSON.stringify({ servers: { iso: { command: "isometric" } } }));
  space = new Space({ root });
  form = new ConfigForm(space).usePersonalFile(personal);
});

afterEach(() => {
  rmSync(outside, { recursive: true, force: true });
});

const candidate = { uri: "ui://d23d/scene", server: "iso" };

describe("the configuration form", () => {
  it("shows what the file holds, merging both files", () => {
    const { configuration } = form.show();
    expect(configuration.servers["iso"]).toBeDefined();
    expect(configuration.mappings["d2"]).toBeUndefined();
  });

  it("shows a hand edit made after the last show", () => {
    form.show();
    writeFileSync(
      path.join(root, "markdown-mcp.json"),
      JSON.stringify({ mappings: { d2: [candidate] } }),
    );
    const { configuration } = form.show();
    expect(configuration.mappings["d2"]).toEqual([candidate]);
  });

  it("writes what it shows and nothing else", () => {
    const snapshot = form.show();
    form.save({ servers: snapshot.configuration.servers, mappings: { d2: [candidate] } }, snapshot.expected);
    const onDisk = JSON.parse(readFileSync(path.join(root, "markdown-mcp.json"), "utf8"));
    expect(onDisk.mappings.d2).toEqual([candidate]);
    // Servers are the person's: they are not copied into a file that may be committed.
    expect(onDisk.servers).toBeUndefined();
    expect(form.show().configuration.mappings["d2"]).toEqual([candidate]);
  });

  it("refuses a save when the file changed since it was read", () => {
    const snapshot = form.show();
    writeFileSync(
      path.join(root, "markdown-mcp.json"),
      JSON.stringify({ mappings: { mermaid: [{ uri: "ui://m", server: "iso" }] } }),
    );
    expect(() =>
      form.save(
        { servers: snapshot.configuration.servers, mappings: { d2: [candidate] } },
        snapshot.expected,
      ),
    ).toThrow(StaleWrite);
    // The hand edit is still there: the save was refused, not absorbed.
    const after = JSON.parse(readFileSync(path.join(root, "markdown-mcp.json"), "utf8"));
    expect(after.mappings.d2).toBeUndefined();
  });

  it("cannot write a secret into the Space, because it writes only mappings", () => {
    const snapshot = form.show();
    form.save(
      {
        servers: { iso: { kind: "command", command: "x", args: [], env: { API_TOKEN: "s" }, cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false } },
        mappings: { d2: [candidate] },
      },
      snapshot.expected,
    );
    const onDisk = JSON.parse(readFileSync(path.join(root, "markdown-mcp.json"), "utf8"));
    expect(JSON.stringify(onDisk)).not.toContain("API_TOKEN");
    expect(onDisk.servers).toBeUndefined();
  });

  it("refuses a secret hiding anywhere else in what it is about to write", () => {
    const snapshot = form.show();
    const tainted = {
      ...snapshot.configuration,
      mappings: { d2: [{ uri: "ui://d23d/scene", server: "iso", token: "s" } as never] },
    };
    expect(() => form.save(tainted, snapshot.expected)).toThrow(SecretInSpace);
    expect(() => form.save(tainted, snapshot.expected)).toThrow(/may be committed/);
  });
});
