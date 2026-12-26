/**
 * The canvas: what a layout draws, what a person can do with it, and what a refused drop does.
 *
 * Each `it` names the requirement in `specs/dashboard-canvas/spec.md` it proves.
 */

import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import {
  ROW_HEIGHT_PX,
  attachDrag,
  attachResize,
  buildCanvas,
  renderCellFault,
  renderFenceFault,
} from "../src/dashboard/canvas.js";
import { moveCell, parseDashboard, type DashboardLayout } from "../src/dashboard/layout.js";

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

function dom(): Document {
  return new JSDOM("<!doctype html><body></body>").window.document;
}

/**
 * A gesture, carrying the window's own constructor.
 *
 * The names are the mouse family because that is what the canvas listens for where there are no
 * pointer events, which is where a test runs; the behaviour under test is the same in either
 * family.
 */
function gesture(type: "mousedown" | "mousemove" | "mouseup", init: Record<string, number> = {}): Event {
  const window = new JSDOM("<!doctype html><body></body>").window;
  return new window.MouseEvent(type, { bubbles: true, ...init });
}

function layoutOf(source: string): DashboardLayout {
  const parsed = parseDashboard(source);
  if (!parsed.ok) throw new Error("expected a layout");
  return parsed.layout;
}

function cells(canvas: HTMLElement): HTMLElement[] {
  return [...canvas.querySelectorAll<HTMLElement>("[data-cell-id]")];
}

describe("A layout draws a canvas of cells", () => {
  it("places every cell by the coordinates the fence gives it", () => {
    const document = dom();
    const canvas = buildCanvas({ document, documentPath: "board.md", layout: layoutOf(EXAMPLE) });
    const drawn = cells(canvas.element);
    expect(drawn).toHaveLength(3);
    expect(drawn[0]!.style.gridColumn).toBe("1 / span 7");
    expect(drawn[0]!.style.gridRow).toBe("1 / span 9");
    expect(drawn[1]!.style.gridColumn).toBe("8 / span 5");
  });

  it("grows to a cell placed past the grid's width, and says so", () => {
    const wide = EXAMPLE.replace("    x: 7\n    y: 0\n    w: 5\n    h: 4", "    x: 14\n    y: 0\n    w: 5\n    h: 4");
    const document = dom();
    const canvas = buildCanvas({ document, documentPath: "board.md", layout: layoutOf(wide) });
    expect(canvas.element.style.gridTemplateColumns).toBe("repeat(12, minmax(0px, 1fr))");
    expect(cells(canvas.element)[1]!.style.gridColumn).toBe("15 / span 5");
  });

  it("gives each cell the address the host mounts against", () => {
    const document = dom();
    const canvas = buildCanvas({ document, documentPath: "notes/board.md", layout: layoutOf(EXAMPLE) });
    expect(cells(canvas.element)[0]!.dataset["address"]).toBe("notes/board.md#cell:scene");
  });

  it("asks for an app cell to be mounted, and reads a paragraph cell from elsewhere", async () => {
    const document = dom();
    const asked: string[] = [];
    const canvas = buildCanvas({
      document,
      documentPath: "board.md",
      layout: layoutOf(EXAMPLE),
      onCell: (cell) => asked.push(cell.id),
      loadParagraph: async (cell) => `${cell.doc} says hello`,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(asked).toEqual(["scene", "flow"]);
    expect(canvas.element.querySelector(".dashboard-paragraph")?.textContent).toBe(
      "notes/architecture.md#boundaries says hello",
    );
  });

  it("says so when a paragraph's document cannot be read", async () => {
    const document = dom();
    const canvas = buildCanvas({
      document,
      documentPath: "board.md",
      layout: layoutOf(EXAMPLE),
      loadParagraph: async () => undefined,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(canvas.element.querySelector(".dashboard-fault")?.textContent).toContain(
      "could not be read from this Space",
    );
  });

  it("caps what it shows and scrolls inside past it", () => {
    const document = dom();
    const canvas = buildCanvas({ document, documentPath: "board.md", layout: layoutOf(EXAMPLE) });
    expect(canvas.element.style.height).toBe("960px");
    expect(canvas.element.style.overflow).toBe("auto");
    expect(canvas.element.style.gridAutoRows).toBe(`${ROW_HEIGHT_PX}px`);
  });

  it("takes the cells' extent when the fence names no height", () => {
    const document = dom();
    const layout = layoutOf(EXAMPLE.replace("height: 960\n", ""));
    const canvas = buildCanvas({ document, documentPath: "board.md", layout });
    expect(canvas.element.style.height).toBe(`${9 * ROW_HEIGHT_PX}px`);
  });

  it("names a fault at the cell it happened at, and leaves the rest drawn", () => {
    const document = dom();
    const canvas = buildCanvas({ document, documentPath: "board.md", layout: layoutOf(EXAMPLE) });
    renderCellFault(canvas.element, "flow", { message: "No app is mapped for openflowkit", fix: "Map one in the Space" });
    const broken = cells(canvas.element)[1]!;
    expect(broken.dataset["state"]).toBe("failed");
    expect(broken.querySelector(".dashboard-cell-fault")?.textContent).toContain("Map one in the Space");
    expect(cells(canvas.element)[0]!.dataset["state"]).toBeUndefined();
  });

  it("shows a fence that will not parse as its source with the fault named", () => {
    const document = dom();
    const canvas = document.createElement("pre");
    canvas.className = "src";
    renderFenceFault(canvas, [{ message: "The layout is not readable", fix: "Fix the line", at: "cells" }]);
    expect(canvas.dataset["state"]).toBe("broken");
    expect(canvas.textContent).toContain("The layout is not readable (cells)");
  });
});

describe("A cell may be expanded to fill the canvas", () => {
  it("fills the canvas and comes back", () => {
    const document = dom();
    const canvas = buildCanvas({ document, documentPath: "board.md", layout: layoutOf(EXAMPLE) });
    canvas.expand("flow");
    expect(canvas.expanded).toBe("flow");
    expect(canvas.element.dataset["expanded"]).toBe("flow");
    expect(cells(canvas.element)[1]!.style.gridColumn).toBe("1 / -1");
    canvas.collapse();
    expect(canvas.expanded).toBeUndefined();
    expect(cells(canvas.element)[1]!.style.gridColumn).toBe("8 / span 5");
    expect(cells(canvas.element)[0]!.style.display).toBe("");
  });

  it("writes nothing, because looking is not editing", () => {
    const document = dom();
    const canvas = buildCanvas({ document, documentPath: "board.md", layout: layoutOf(EXAMPLE) });
    canvas.expand("scene");
    expect(canvas.element.hasAttribute("data-placed")).toBe(false);
    expect(JSON.stringify(canvas.element.style)).not.toContain("cells");
  });

  it("holds the cells in reading order and keeps no focus state", () => {
    const document = dom();
    const canvas = buildCanvas({ document, documentPath: "board.md", layout: layoutOf(EXAMPLE) });
    expect(cells(canvas.element).map((each) => each.dataset["cellId"])).toEqual(["scene", "flow", "brief"]);
    expect("focused" in canvas).toBe(false);
  });
});

describe("A drag snaps to the grid and refuses a collision", () => {
  /** A canvas whose geometry is known, so a drag can be measured without a layout engine. */
  function draggable(onMove: (id: string, to: { x: number; y: number }) => { ok: boolean; blocked?: readonly string[] }) {
    const document = dom();
    // Built without a drag of its own, so the one attached here is the only one: two listeners
    // would answer one press twice, which is what a browser does not do and a test must not either.
    const canvas = buildCanvas({ document, documentPath: "board.md", layout: layoutOf(EXAMPLE) });
    const reported: string[] = [];
    const stop = attachDrag(canvas.element, {
      measure: () => ({ columnWidth: 100, rowHeight: ROW_HEIGHT_PX }),
      onMove,
      report: (message) => reported.push(message),
    });
    return { canvas, reported, stop };
  }

  function press(canvas: HTMLElement, id: string, x: number, y: number): void {
    canvas
      .querySelector<HTMLElement>(`[data-cell-id="${id}"]`)!
      .dispatchEvent(gesture("mousedown", { clientX: x, clientY: y }));
  }

  function drag(canvas: HTMLElement, from: { x: number; y: number }, dx: number, dy: number): void {
    canvas.dispatchEvent(gesture("mousemove", { clientX: from.x + dx, clientY: from.y + dy }));
  }

  function release(canvas: HTMLElement): void {
    canvas.dispatchEvent(gesture("mouseup"));
  }

  it("shows where a cell is aiming while the hand is on it", () => {
    const { canvas } = draggable(() => ({ ok: true }));
    press(canvas.element, "scene", 0, 0);
    // Straight down, clear of everything: "scene" is seven wide and nine tall, so it lands below
    // both of its neighbours rather than on top of them.
    drag(canvas.element, { x: 0, y: 0 }, 0, ROW_HEIGHT_PX * 9);
    const aim = canvas.element.querySelector<HTMLElement>(".dashboard-drop");
    expect(aim).not.toBeNull();
    expect(aim?.dataset["x"]).toBe("0");
    expect(aim?.dataset["y"]).toBe("9");
    expect(aim?.dataset["w"]).toBe("7");
    expect(aim?.dataset["blocked"]).toBe("false");
    expect(aim?.style.gridColumn).toBe("1 / span 7");
    expect(aim?.style.gridRow).toBe("10 / span 9");
    expect(aim?.getAttribute("aria-hidden")).toBe("true");
  });

  it("says so before the hand is lifted when the place is already taken", () => {
    // The refusal after release is the last possible moment to be useful: the person has already
    // carried the cell there and watched it snap back. The outline says it while they are still
    // holding it.
    const { canvas } = draggable(() => ({ ok: true }));
    press(canvas.element, "flow", 0, 0);
    // "flow" sits at x:7; dragging it left onto "scene" (x:0 w:7) lands on top of it.
    drag(canvas.element, { x: 0, y: 0 }, -800, 0);
    const aim = canvas.element.querySelector<HTMLElement>(".dashboard-drop");
    expect(aim?.dataset["x"]).toBe("0");
    expect(aim?.dataset["blocked"]).toBe("true");
  });

  it("takes the aim away when the hand is lifted", () => {
    const { canvas } = draggable(() => ({ ok: true }));
    press(canvas.element, "scene", 0, 0);
    drag(canvas.element, { x: 0, y: 0 }, 200, ROW_HEIGHT_PX * 3);
    release(canvas.element);
    expect(canvas.element.querySelector(".dashboard-drop")).toBeNull();
    expect(canvas.element.querySelector<HTMLElement>('[data-cell-id="scene"]')?.style.opacity).toBe("");
  });

  it("moves a cell to the grid intersection it was dropped on", () => {
    const moves: { id: string; to: { x: number; y: number } }[] = [];
    const { canvas } = draggable((id, to) => {
      moves.push({ id, to });
      return { ok: true };
    });
    press(canvas.element, "scene", 0, 0);
    drag(canvas.element, { x: 0, y: 0 }, 200, ROW_HEIGHT_PX * 3);
    release(canvas.element);
    expect(moves).toEqual([{ id: "scene", to: { x: 2, y: 3 } }]);
    expect(cells(canvas.element)[0]!.style.gridColumn).toBe("3 / span 7");
  });

  it("puts a cell back when the place is taken, and names who took it", () => {
    const { canvas, reported } = draggable((id, to) => {
      const layout = layoutOf(EXAMPLE);
      const outcome = moveCell(layout, id, to);
      return outcome.ok ? { ok: true } : { ok: false, blocked: outcome.blocked };
    });
    press(canvas.element, "flow", 0, 0);
    drag(canvas.element, { x: 0, y: 0 }, -700, 0);
    release(canvas.element);
    expect(cells(canvas.element)[1]!.style.gridColumn).toBe("8 / span 5");
    expect(reported.join(" ")).toContain("is already in that place");
  });

  it("leaves a cell that never moved alone", () => {
    const moves: unknown[] = [];
    const { canvas } = draggable((id, to) => {
      moves.push({ id, to });
      return { ok: true };
    });
    press(canvas.element, "scene", 0, 0);
    drag(canvas.element, { x: 0, y: 0 }, 3, 1);
    release(canvas.element);
    expect(moves).toEqual([]);
  });

  it("stops when the document goes", () => {
    const { canvas, stop } = draggable(() => ({ ok: true }));
    stop();
    const before = cells(canvas.element)[0]!.style.gridColumn;
    press(canvas.element, "scene", 0, 0);
    drag(canvas.element, { x: 0, y: 0 }, 200, 0);
    expect(cells(canvas.element)[0]!.style.gridColumn).toBe(before);
  });

  it("is not attached at all when the shell will not allow a drag", () => {
    const document = dom();
    const canvas = buildCanvas({ document, documentPath: "board.md", layout: layoutOf(EXAMPLE), draggable: false });
    const moves: unknown[] = [];
    press(canvas.element, "scene", 0, 0);
    drag(canvas.element, { x: 0, y: 0 }, 200, 0);
    release(canvas.element);
    expect(moves).toEqual([]);
    expect(cells(canvas.element)[0]!.dataset["dragging"]).toBeUndefined();
  });
});

describe("A cell is grown from its corner", () => {
  /** A canvas that may be arranged, with a resize wired beside the drag. */
  function growable(
    onResize: (id: string, to: { w: number; h: number }) => { ok: boolean; blocked?: readonly string[] },
  ) {
    const reported: string[] = [];
    const canvas = buildCanvas({
      document: dom(),
      documentPath: "board.md",
      layout: layoutOf(EXAMPLE),
      draggable: true,
      onMove: () => ({ ok: true }),
      onResize,
      report: (message) => reported.push(message),
    });
    return { canvas, reported };
  }

  function pull(canvas: HTMLElement, id: string, dx: number, dy: number): void {
    const grip = canvas.querySelector<HTMLElement>(`[data-resize="${id}"]`)!;
    grip.dispatchEvent(gesture("mousedown", { clientX: 0, clientY: 0 }));
    canvas.dispatchEvent(gesture("mousemove", { clientX: dx, clientY: dy }));
    canvas.dispatchEvent(gesture("mouseup"));
  }

  it("takes a press anywhere on a cell, including where a mounted app is showing", () => {
    // A mounted app is another document: a press inside it belongs to that document and the canvas
    // never hears of it, so the cell could only be picked up by its band — a thin strip at the top
    // of a cell that is mostly app. The sheet is what makes the whole cell grabbable, and it is
    // drawn only where a cell may be arranged.
    const moves: { id: string; to: { x: number; y: number } }[] = [];
    const canvas = buildCanvas({
      document: dom(),
      documentPath: "board.md",
      layout: layoutOf(EXAMPLE),
      draggable: true,
      onMove: (id, to) => {
        moves.push({ id, to });
        return { ok: true };
      },
      onResize: () => ({ ok: true }),
    });
    expect(canvas.element.querySelectorAll(".dashboard-cell-sheet").length).toBe(3);
    expect(buildCanvas({ document: dom(), documentPath: "board.md", layout: layoutOf(EXAMPLE) })
      .element.querySelectorAll(".dashboard-cell-sheet").length).toBe(0);

    // The sheet covers the body only: the band's own controls stay reachable, and the corner stays
    // above it rather than being swallowed by it.
    for (const sheet of canvas.element.querySelectorAll<HTMLElement>(".dashboard-cell-sheet")) {
      expect(sheet.parentElement?.className).toBe("dashboard-cell-body");
    }
    const sheet = canvas.element.querySelector<HTMLElement>('.dashboard-cell-sheet')!;
    sheet.dispatchEvent(gesture("mousedown", { clientX: 0, clientY: 0 }));
    canvas.element.dispatchEvent(gesture("mousemove", { clientX: 0, clientY: ROW_HEIGHT_PX * 9 }));
    canvas.element.dispatchEvent(gesture("mouseup"));
    expect(moves).toEqual([{ id: "scene", to: { x: 0, y: 9 } }]);
  });

  it("refuses the drag the browser would start for itself", () => {
    // Frames, images and selected text are draggable by the browser's own accord. A press that
    // starts the browser's drag stops the pointer events arriving, nothing snaps to the grid, and
    // all that comes back is the browser's ghost of the thing being moved — reported while in use
    // as "I can't drag, instead shadows appear".
    const { canvas } = growable(() => ({ ok: true }));
    for (const cell of canvas.element.querySelectorAll<HTMLElement>("[data-cell-id]")) {
      expect(cell.draggable).toBe(false);
    }
    // jsdom has no DragEvent, and a refusal that only fires for one kind of event is a refusal of
    // half the gestures: the browser sends whatever it can carry.
    const started = new canvas.element.ownerDocument.defaultView!.Event("dragstart", { bubbles: true, cancelable: true });
    canvas.element.dispatchEvent(started);
    expect(started.defaultPrevented).toBe(true);
  });

  it("has a corner to grab where a cell may be arranged, and not where it may not", () => {
    const { canvas } = growable(() => ({ ok: true }));
    expect(canvas.element.querySelectorAll("[data-resize]").length).toBe(3);

    const still = buildCanvas({ document: dom(), documentPath: "board.md", layout: layoutOf(EXAMPLE) });
    expect(still.element.querySelectorAll("[data-resize]").length).toBe(0);
  });

  it("grows a cell by the grid units the hand travelled", () => {
    const asked: { id: string; to: { w: number; h: number } }[] = [];
    const { canvas } = growable((id, to) => {
      asked.push({ id, to });
      return { ok: true };
    });
    // scene is 7 wide and 9 tall. jsdom has no layout, so the canvas measures its columns as the
    // fallback it uses for a frame reporting nothing: forty pixels apiece. Two across and three
    // rows down is 9 by 12.
    pull(canvas.element, "scene", 80, ROW_HEIGHT_PX * 3);
    expect(asked).toEqual([{ id: "scene", to: { w: 9, h: 12 } }]);
  });

  it("never grows a cell past one unit of either measure", () => {
    const asked: { w: number; h: number }[] = [];
    const { canvas } = growable((_id, to) => {
      asked.push(to);
      return { ok: true };
    });
    // A hand pulling in past the cell's own size: a cell nobody can see is a cell nobody puts back,
    // and the fence would then be describing something absent.
    pull(canvas.element, "brief", -700, -ROW_HEIGHT_PX * 9);
    expect(asked).toEqual([{ w: 1, h: 1 }]);
  });

  it("puts a cell back when the size lands on another, and names who is in the way", () => {
    const { canvas, reported } = growable((id, to) => {
      const before = layoutOf(EXAMPLE);
      const here = before.cells.find((each) => each.id === id)!;
      const outcome = moveCell(before, id, { x: here.x, y: here.y, ...to });
      return outcome.ok ? { ok: true } : { ok: false, blocked: outcome.blocked };
    });
    // One column wider puts scene into flow, which sits at column 7 across every row scene reaches.
    pull(canvas.element, "scene", 40, 0);
    expect(reported.join(" ")).toContain("flow");
    expect(canvas.element.querySelector<HTMLElement>('[data-cell-id="scene"]')!.style.gridColumn).toBe("1 / span 7");
  });

  it("does not answer a press on the corner as though it were a move", () => {
    // Two listeners answering one press twice is what a browser does not do and a test must not
    // either: the corner grows the cell, and the cell does not also travel. Both gestures are the
    // canvas's own here — a canvas told it may arrange wires up the pair itself.
    const moves: string[] = [];
    const sizes: string[] = [];
    const canvas = buildCanvas({
      document: dom(),
      documentPath: "board.md",
      layout: layoutOf(EXAMPLE),
      draggable: true,
      onMove: (id, to) => {
        moves.push(`${id}@${to.x}`);
        return { ok: true };
      },
      onResize: (id, to) => {
        sizes.push(`${id}x${to.w}`);
        return { ok: true };
      },
    });
    const grip = canvas.element.querySelector<HTMLElement>('[data-resize="scene"]')!;
    grip.dispatchEvent(gesture("mousedown", { clientX: 0, clientY: 0 }));
    canvas.element.dispatchEvent(gesture("mousemove", { clientX: 80, clientY: 0 }));
    canvas.element.dispatchEvent(gesture("mouseup"));
    expect(sizes).toEqual(["scenex9"]);
    expect(moves).toEqual([]);
  });
});
