/**
 * What a `rich-media-dashboard` fence contains, and what happens when it does not.
 *
 * Each `it` names the requirement in `specs/dashboard-canvas/spec.md` it proves, so a failure here
 * says which promise broke rather than which line did.
 */

import { describe, expect, it } from "vitest";

import {
  DASHBOARD_LANGUAGE,
  cellAddress,
  collisions,
  findFences,
  moveCell,
  parseDashboard,
  serialiseLayout,
  spliceBody,
  type DashboardLayout,
} from "../src/dashboard/layout.js";

/** The layout `design.md` shows, and the one every test here starts from. */
const EXAMPLE = `version: 1
grid: 12
height: 960
cells:
  - id: scene
    lang: d2
    app: isometric
    x: 0
    y: 0
    w: 7
    h: 9
  - id: flow
    lang: openflowkit
    x: 7
    y: 0
    w: 5
    h: 4
  - id: brief
    doc: notes/architecture.md#boundaries
    x: 7
    y: 4
    w: 5
    h: 5
`;

function layoutOf(source: string): DashboardLayout {
  const parsed = parseDashboard(source);
  if (!parsed.ok) throw new Error(`expected a layout, got ${JSON.stringify(parsed.faults)}`);
  return parsed.layout;
}

function faultsOf(source: string): string[] {
  const parsed = parseDashboard(source);
  if (parsed.ok) throw new Error("expected the fence to be refused");
  return parsed.faults.map((fault) => fault.message);
}

describe("A dashboard is a codeblock with a layout in it", () => {
  it("reads the design's example into its cells and their coordinates", () => {
    const layout = layoutOf(EXAMPLE);
    expect(layout.cells).toHaveLength(3);
    expect(layout.cells[0]).toMatchObject({ id: "scene", lang: "d2", app: "isometric", x: 0, y: 0, w: 7, h: 9 });
    expect(layout.cells[2]).toMatchObject({ id: "brief", doc: "notes/architecture.md#boundaries" });
  });

  it("reads a fence that does not name its grid as twelve columns", () => {
    const layout = layoutOf("version: 1\ncells:\n  - id: a\n    lang: d2\n    x: 0\n    y: 0\n    w: 1\n    h: 1\n");
    expect(layout.grid).toBe(12);
  });

  it("gives every cell an address of the document and the cell within it", () => {
    expect(cellAddress("board.md", "scene")).toBe("board.md#cell:scene");
  });

  it("is the language the viewer looks for", () => {
    expect(DASHBOARD_LANGUAGE).toBe("rich-media-dashboard");
  });
});

describe("A cell names an app or a document, never both", () => {
  it("takes a candidate by the name the configuration gives it", () => {
    const layout = layoutOf(EXAMPLE);
    expect(layout.cells[1]).toMatchObject({ lang: "openflowkit" });
    expect(layout.cells[1]).not.toHaveProperty("app");
    const unnamed = layoutOf(EXAMPLE.replace("    app: isometric\n", ""));
    expect(unnamed.cells[0]).toMatchObject({ lang: "d2" });
    expect(unnamed.cells[0]).not.toHaveProperty("app");
  });

  it("refuses a cell that names neither, or both", () => {
    const base = "version: 1\ncells:\n  - id: a\n";
    expect(faultsOf(`${base}    x: 0\n    y: 0\n    w: 1\n    h: 1\n`)).toContainEqual(
      expect.stringContaining("names neither an app nor a document"),
    );
    expect(
      faultsOf(`${base}    lang: d2\n    doc: notes/one.md\n    x: 0\n    y: 0\n    w: 1\n    h: 1\n`),
    ).toContainEqual(expect.stringContaining("names neither an app nor a document"));
  });
});

describe("A fence that is not a layout is refused, by name", () => {
  it("says when the text is not readable YAML, and which line", () => {
    const faults = faultsOf("version: 1\ncells:\n\t- id: a\n  bad line here\n");
    expect(faults.join(" ")).toContain("not readable YAML");
  });

  it("refuses an empty fence", () => {
    expect(faultsOf("\n\n")).toContainEqual(expect.stringContaining("the fence is empty"));
  });

  it("refuses a version this does not read", () => {
    expect(faultsOf(EXAMPLE.replace("version: 1", "version: 2"))).toContainEqual(
      expect.stringContaining("not a layout this reads"),
    );
  });

  it("refuses a fence that says no version at all", () => {
    expect(faultsOf(EXAMPLE.replace("version: 1\n", ""))).toContainEqual(
      expect.stringContaining("does not say its `version`"),
    );
  });

  it("refuses two cells with one id", () => {
    const twice = EXAMPLE.replace(/  - id: flow[\s\S]*$/, "  - id: scene\n    lang: d2\n    x: 7\n    y: 0\n    w: 5\n    h: 4\n");
    expect(faultsOf(twice)).toContainEqual(expect.stringContaining(`Two cells are both called "scene"`));
  });

  it("refuses an id that is not an id", () => {
    expect(faultsOf(EXAMPLE.replace("id: scene", "id: Scene!"))).toContainEqual(
      expect.stringContaining("no usable id"),
    );
  });

  it("refuses a key a cell does not hold, by name", () => {
    expect(faultsOf(EXAMPLE.replace("    app: isometric", "    colour: blue"))).toContainEqual(
      expect.stringContaining('"colour" is not a key a cell holds'),
    );
  });

  it("refuses a key the fence does not hold, by name", () => {
    expect(faultsOf(`layout: board\n${EXAMPLE}`)).toContainEqual(
      expect.stringContaining('"layout" is not a key a dashboard fence holds'),
    );
  });

  it("refuses a coordinate outside the canvas", () => {
    expect(faultsOf(EXAMPLE.replace("    x: 7", "    x: -1"))).toContainEqual(
      expect.stringContaining("outside the canvas"),
    );
  });

  it("refuses a cell that holds nothing", () => {
    expect(faultsOf(EXAMPLE.replace("    w: 7", "    w: 0"))).toContainEqual(
      expect.stringContaining("a cell holds nothing at that size"),
    );
  });

  it("refuses a grid that is not a whole number of columns", () => {
    expect(faultsOf(EXAMPLE.replace("grid: 12", "grid: wide"))).toContainEqual(
      expect.stringContaining("not a whole number of columns"),
    );
  });
});

describe("A cell says what it draws", () => {
  const DRAWN = EXAMPLE.replace("    app: isometric\n", "    app: isometric\n    source: diagrams/scene.d2\n");

  it("names the document whose text the app is handed", () => {
    const layout = layoutOf(DRAWN);
    expect(layout.cells[0]).toMatchObject({ lang: "d2", app: "isometric", source: "diagrams/scene.d2" });
  });

  it("leaves a cell that names nothing to draw with nothing", () => {
    expect(layoutOf(EXAMPLE).cells[0]).not.toHaveProperty("source");
  });

  it("refuses a cell that says what to draw without saying what draws it", () => {
    const naked = "version: 1\ncells:\n  - id: a\n    source: diagrams/scene.d2\n    x: 0\n    y: 0\n    w: 1\n    h: 1\n";
    expect(faultsOf(naked)).toContainEqual(expect.stringContaining("without saying what draws it"));
  });

  it("writes it back where it was read", () => {
    const layout = layoutOf(DRAWN);
    const written = serialiseLayout(layout);
    expect(written).toContain("    source: diagrams/scene.d2");
    expect(layoutOf(written)).toEqual(layout);
  });
});

describe("Cells are placed on a grid and never overlap", () => {
  it("refuses two cells over one another, naming both", () => {
    const colliding = EXAMPLE.replace("  - id: flow\n    lang: openflowkit\n    x: 7\n    y: 0\n    w: 5\n    h: 4\n", "  - id: flow\n    lang: openflowkit\n    x: 0\n    y: 4\n    w: 5\n    h: 4\n");
    const faults = faultsOf(colliding);
    expect(faults.join(" ")).toContain('"scene" and "flow"');
    expect(faults.join(" ")).toContain("placed over one another");
  });

  it("allows empty space between cells", () => {
    const gappy = EXAMPLE.replace("    x: 7\n    y: 4\n    w: 5\n    h: 5", "    x: 9\n    y: 9\n    w: 3\n    h: 3");
    expect(parseDashboard(gappy).ok).toBe(true);
  });

  it("says who is in the way of a place", () => {
    const layout = layoutOf(EXAMPLE);
    const scene = layout.cells[0]!;
    expect(collisions(layout, { ...scene, x: 7, y: 0 })).toEqual(["flow", "brief"]);
    expect(collisions(layout, { ...scene, x: 20, y: 20 })).toEqual([]);
  });
});

describe("Writing a move back", () => {
  it("writes the layout the way it was read, changing only what moved", () => {
    const layout = layoutOf(EXAMPLE);
    const moved = moveCell(layout, "flow", { x: 0, y: 9 });
    if (!moved.ok) throw new Error("the move should have been free");
    expect(moved.text).toContain("  - id: flow\n    lang: openflowkit\n    x: 0\n    y: 9\n");
    expect(moved.text).toContain("  - id: scene\n    lang: d2\n    app: isometric\n    x: 0\n    y: 0\n    w: 7\n    h: 9\n");
    expect(parseDashboard(moved.text).ok).toBe(true);
  });

  it("refuses a move onto another cell and names it", () => {
    const layout = layoutOf(EXAMPLE);
    const refused = moveCell(layout, "scene", { x: 7, y: 0 });
    if (refused.ok) throw new Error("the move should have been refused");
    expect(refused.blocked).toEqual(["flow", "brief"]);
  });

  it("leaves every other line of the fence as it was", () => {
    const layout = layoutOf(EXAMPLE);
    const moved = moveCell(layout, "brief", { x: 0, y: 9 });
    if (!moved.ok) throw new Error("the move should have been free");
    const before = EXAMPLE.split("\n").length;
    const after = moved.text.split("\n").length;
    expect(after).toBe(before);
  });
});

describe("A move is spliced into the fence and nowhere else", () => {
  const DOCUMENT = [
    "# Board",
    "",
    "Some prose above.",
    "",
    "```rich-media-dashboard",
    EXAMPLE.trimEnd(),
    "```",
    "",
    "```d2",
    "A -> B",
    "```",
    "",
    "Tail with no newline at end",
  ].join("\n");

  it("finds the dashboard's body and no other fence's", () => {
    const fences = findFences(DOCUMENT);
    expect(fences).toHaveLength(1);
    expect(fences[0]!.index).toBe(0);
    const body = DOCUMENT.slice(fences[0]!.bodyStart, fences[0]!.bodyEnd);
    expect(body.startsWith("version: 1")).toBe(true);
    expect(body).not.toContain("```");
  });

  it("replaces the body and keeps every other byte", () => {
    const fences = findFences(DOCUMENT);
    const range = fences[0]!;
    const layout = layoutOf(EXAMPLE);
    const moved = moveCell(layout, "flow", { x: 0, y: 9 });
    if (!moved.ok) throw new Error("the move should have been free");
    const written = spliceBody(DOCUMENT, range, moved.text);
    expect(written).toContain("# Board");
    expect(written).toContain("Some prose above.");
    expect(written).toContain("```d2\nA -> B\n```");
    expect(written.endsWith("Tail with no newline at end")).toBe(true);
    expect(written).not.toBe(DOCUMENT);
  });

  it("keeps a document's own line endings and its missing final newline", () => {
    const crlf = DOCUMENT.replaceAll("\n", "\r\n").replace(/\r\n$/, "");
    const fences = findFences(crlf);
    expect(fences).toHaveLength(1);
    const written = spliceBody(crlf, fences[0]!, "version: 1\ngrid: 12\ncells:\n  - id: scene\n    lang: d2\n    x: 1\n    y: 0\n    w: 7\n    h: 9\n");
    expect(written).toContain("Some prose above.\r\n");
    expect(written.endsWith("Tail with no newline at end")).toBe(true);
    expect(written).toContain("```d2\r\nA -> B\r\n```");
  });

  it("writes the same body twice and gets the same document", () => {
    const layout = layoutOf(EXAMPLE);
    const moved = moveCell(layout, "flow", { x: 0, y: 9 });
    if (!moved.ok) throw new Error("the move should have been free");
    const once = spliceBody(DOCUMENT, findFences(DOCUMENT)[0]!, moved.text);
    const again = spliceBody(once, findFences(once)[0]!, moved.text);
    expect(again).toBe(once);
  });
});

describe("serialiseLayout is the fence's own text", () => {
  it("reads back what it wrote", () => {
    const layout = layoutOf(EXAMPLE);
    expect(parseDashboard(serialiseLayout(layout))).toMatchObject({ ok: true });
    expect(layoutOf(serialiseLayout(layout))).toEqual(layout);
  });
});
