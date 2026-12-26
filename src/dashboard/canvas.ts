/**
 * The canvas a `rich-media-dashboard` fence draws.
 *
 * A cell is placed by its coordinates and nothing else: the geometry is CSS grid with the grid's
 * own columns, so a cell's position is the fence's numbers and not a measurement taken at
 * runtime. That is what lets the file stay the record — redraw it on any monitor and the same
 * coordinates land the same way, because pixels are never in the fence.
 *
 * Dragging lives here and nowhere else in the dashboard, and it only runs when the shell says the
 * document is in Edit Mode on the Rich Surface. A release is reported, never applied: the caller
 * decides whether the place is free, and this module puts the cell back when it is not.
 */

import type { DashboardCell, DashboardFault, DashboardLayout } from "./layout.js";

/** Pixels one row unit is. A row unit is not a screen's row; it is the fence's own measure. */
export const ROW_HEIGHT_PX = 32;

export interface CanvasDeps {
  readonly document: Document;
  /** The document this canvas sits in, which is half of every cell's address. */
  readonly documentPath: string;
  readonly layout: DashboardLayout;
  /** Called for each cell that can mount an app, with the element to mount into. */
  onCell?(cell: DashboardCell, slot: HTMLElement): void;
  /** Called for each paragraph cell, which reads its words from the Space. */
  loadParagraph?(cell: DashboardCell, slot: HTMLElement): Promise<string | undefined>;
  /** Whether a cell may be picked up. The shell answers from the mode and the surface. */
  draggable?: boolean;
  /** Report a move. Refusing means the cell goes back where it was. */
  onMove?(id: string, to: { x: number; y: number }): { ok: boolean; blocked?: readonly string[] };
  /**
   * Report a new size. The same bargain as `onMove`: the caller owns the layout and the file, and
   * a refusal puts the cell back the way it was rather than leaving a half-grown one on screen.
   */
  onResize?(id: string, to: { w: number; h: number }): { ok: boolean; blocked?: readonly string[] };
  /** Say why a drop was refused, in words the person can act on. */
  report?(message: string): void;
}

export interface Canvas {
  readonly element: HTMLElement;
  /** The cell showing whole, when one is. */
  expanded?: string | undefined;
  collapse(): void;
  expand(id: string): void;
  /**
   * Move a cell to a place, without a hand having dragged it.
   *
   * The shell owns the arrangement and the file; the canvas is what the person is looking at. A
   * move that arrives from anywhere — a drag, another surface, a test — has to land in both, or
   * the board on screen and the board in the fence disagree.
   */
  place(id: string, to: { x: number; y: number; w?: number; h?: number }): void;
  detach(): void;
}

/** Draw a layout. Every cell carries its address, which is what the host mounts against. */
export function buildCanvas(deps: CanvasDeps): Canvas {
  const doc = deps.document;
  const canvas = doc.createElement("div");
  canvas.className = "dashboard-canvas";
  canvas.dataset["grid"] = String(deps.layout.grid);
  canvas.dataset["cells"] = String(deps.layout.cells.length);
  const rows = extentRows(deps.layout);
  const height = deps.layout.height ?? rows * ROW_HEIGHT_PX;
  canvas.style.display = "grid";
  canvas.style.gridTemplateColumns = `repeat(${deps.layout.grid}, minmax(0, 1fr))`;
  canvas.style.gridAutoRows = `${ROW_HEIGHT_PX}px`;
  canvas.style.height = `${Math.max(height, ROW_HEIGHT_PX)}px`;
  canvas.style.overflow = "auto";
  canvas.style.position = "relative";

  const cells = new Map<string, HTMLElement>();
  for (const cell of deps.layout.cells) {
    const element = doc.createElement("section");
    element.className = "dashboard-cell";
    element.dataset["cellId"] = cell.id;
    element.dataset["address"] = cellAddress(deps.documentPath, cell.id);
    element.dataset["kind"] = cell.doc !== undefined ? "paragraph" : "app";
    element.style.gridColumn = `${cell.x + 1} / span ${cell.w}`;
    element.style.gridRow = `${cell.y + 1} / span ${cell.h}`;
    element.style.minWidth = "0";
    element.style.minHeight = "0";
    element.style.overflow = "hidden";
    element.style.position = "relative";
    if (deps.draggable === true && deps.onResize !== undefined) giveAGrip(element, cell.id, doc);
    // A cell under the hand is not content to be carried off by the browser. Frames, images and
    // selected text are draggable by the browser's own accord, and a press on one starts the
    // browser's drag: the pointer events stop arriving, nothing snaps to the grid, and all that
    // comes back is the browser's own ghost of the thing being moved. Seen while using a board —
    // "I can't drag, instead shadows appear".
    element.draggable = false;

    const band = doc.createElement("div");
    band.className = "dashboard-cell-band";
    const label = doc.createElement("span");
    label.className = "dashboard-cell-name";
    label.textContent = cell.doc !== undefined ? cell.doc : (cell.app ?? cell.lang ?? cell.id);
    band.appendChild(label);
    const expand = doc.createElement("button");
    expand.type = "button";
    expand.className = "dashboard-cell-expand";
    expand.textContent = "⤢";
    expand.setAttribute("aria-label", `Expand ${cell.id}`);
    expand.addEventListener("click", () => void controller.expand(cell.id));
    band.appendChild(expand);
    element.appendChild(band);

    const slot = doc.createElement("div");
    slot.className = "dashboard-cell-body";
    element.appendChild(slot);

    // Where a cell may be arranged, a sheet of nothing over the body: a mounted app is another
    // document, and a press inside it belongs to that document — the canvas never hears of it, so
    // the cell cannot be picked up by touching what it is showing. The sheet takes the press and
    // gives the drag back, and it is drawn only in Edit Mode: a scene you are meant to look at and
    // turn is left alone, while a board being arranged can be picked up anywhere.
    if (deps.draggable === true && deps.onMove !== undefined) {
      const sheet = doc.createElement("div");
      sheet.className = "dashboard-cell-sheet";
      sheet.setAttribute("aria-hidden", "true");
      sheet.style.position = "absolute";
      sheet.style.inset = "0";
      sheet.style.cursor = "grab";
      // Into the body and not over the whole cell: the band holds the cell's name and the control
      // that shows it whole, and a sheet across those would take the press meant for them.
      slot.style.position = "relative";
      slot.appendChild(sheet);
    }
    canvas.appendChild(element);
    cells.set(cell.id, element);

    // Wiping a slot by its `textContent` takes everything in it, the sheet that makes the cell
    // grabbable included — so a paragraph cell arrived with a body that could not be picked up,
    // and the count of grabbable cells was one short of the board. Found by a test that counted.
    const clearSlot = (): void => {
      for (const child of [...slot.children]) {
        if (!child.classList.contains("dashboard-cell-sheet")) child.remove();
      }
    };

    if (cell.doc !== undefined) {
      clearSlot();
      slot.append("…");
      void deps.loadParagraph?.(cell, slot).then((words) => {
        if (words === undefined) {
          say(doc, slot, "That document could not be read from this Space.", "fault");
          return;
        }
        clearSlot();
        const pre = doc.createElement("pre");
        pre.className = "dashboard-paragraph";
        pre.textContent = words;
        slot.appendChild(pre);
      });
    } else {
      deps.onCell?.(cell, slot);
    }
  }

  const controller: Canvas = {
    element: canvas,
    expanded: undefined,
    collapse() {
      if (controller.expanded === undefined) return;
      for (const [id, element] of cells) {
        const cell = deps.layout.cells.find((each) => each.id === id);
        if (cell === undefined) continue;
        // Put back by the fence's own numbers rather than by clearing what was set: clearing would
        // take the cell's placement with it, and a board with one cell nowhere is worse than one
        // that was never expanded.
        place(element, cell);
      }
      delete canvas.dataset["expanded"];
      controller.expanded = undefined;
      canvas.style.height = `${Math.max(height, ROW_HEIGHT_PX)}px`;
    },
    expand(id: string) {
      const cell = deps.layout.cells.find((each) => each.id === id);
      const shown = cells.get(id);
      if (cell === undefined || shown === undefined) return;
      controller.collapse();
      controller.expanded = id;
      canvas.dataset["expanded"] = id;
      // Filling the canvas is a way of looking, not a change to the file, so nothing here writes.
      shown.style.gridColumn = "1 / -1";
      shown.style.gridRow = `1 / span ${Math.max(cell.h, 4)}`;
      for (const [other, element] of cells) if (other !== id) element.style.display = "none";
      canvas.style.height = "auto";
    },
    place(id: string, to: { x: number; y: number; w?: number; h?: number }) {
      const element = cells.get(id);
      const cell = deps.layout.cells.find((each) => each.id === id);
      if (element === undefined || cell === undefined) return;
      const w = to.w ?? cell.w;
      const h = to.h ?? cell.h;
      element.style.gridColumn = `${to.x + 1} / span ${w}`;
      element.style.gridRow = `${to.y + 1} / span ${h}`;
      element.dataset["placedAt"] = `${to.x},${to.y}`;
    },
    detach() {
      stop?.();
      for (const each of stops) each();
    },
  };

  let stop: (() => void) | undefined;
  const stops: (() => void)[] = [];
  if (deps.draggable === true && deps.onResize !== undefined) {
    stops.push(
      attachResize(canvas, {
        measure: () => ({
          columnWidth: (canvas.clientWidth || deps.layout.grid * 40) / deps.layout.grid,
          rowHeight: ROW_HEIGHT_PX,
        }),
        onResize: deps.onResize,
        report: deps.report,
      }),
    );
  }
  if (deps.draggable === true && deps.onMove !== undefined) {
    stop = attachDrag(canvas, {
      measure: () => ({
        columnWidth: (canvas.clientWidth || deps.layout.grid * 40) / deps.layout.grid,
        rowHeight: ROW_HEIGHT_PX,
      }),
      onMove: deps.onMove,
      report: deps.report,
    });
  }
  return controller;
}

function place(element: HTMLElement, cell: DashboardCell): void {
  element.style.gridColumn = `${cell.x + 1} / span ${cell.w}`;
  element.style.gridRow = `${cell.y + 1} / span ${cell.h}`;
  element.style.display = "";
}

function extentRows(layout: DashboardLayout): number {
  return layout.cells.reduce((tallest, cell) => Math.max(tallest, cell.y + cell.h), 0);
}

function cellAddress(documentPath: string, id: string): string {
  return `${documentPath}#cell:${id}`;
}

function say(doc: Document, into: HTMLElement, message: string, className: string): void {
  const note = doc.createElement("p");
  note.className = `dashboard-${className}`;
  note.textContent = message;
  into.appendChild(note);
}

/** A cell's fault, at the size it happens: what broke and what to do about it. */
export function renderCellFault(canvas: HTMLElement, id: string, fault: DashboardFault): void {
  const cell = canvas.querySelector<HTMLElement>(`[data-cell-id="${id}"]`);
  if (cell === null) return;
  cell.dataset["state"] = "failed";
  const note = canvas.ownerDocument.createElement("p");
  note.className = "dashboard-cell-fault";
  note.textContent = `${fault.message} — ${fault.fix}`;
  cell.querySelector(".dashboard-cell-body")?.appendChild(note);
}

/** A fence that will not parse: its own text, and what is wrong with it. */
export function renderFenceFault(canvas: HTMLElement, faults: readonly DashboardFault[]): void {
  canvas.dataset["state"] = "broken";
  for (const fault of faults) {
    const note = canvas.ownerDocument.createElement("p");
    note.className = "dashboard-fault";
    note.textContent = fault.at === undefined ? fault.message : `${fault.message} (${fault.at})`;
    canvas.appendChild(note);
  }
}

export interface DragDeps {
  measure(): { columnWidth: number; rowHeight: number };
  onMove(id: string, to: { x: number; y: number }): { ok: boolean; blocked?: readonly string[] };
  /** Say why a place is taken. Absent means the refusal is silent. */
  report?: ((message: string) => void) | undefined;
  /**
   * Which family of gestures to listen for. Detected by default: pointer events where the host has
   * them, and the mouse events everywhere else, because listening for both would answer one press
   * twice and a cell that jumps under the hand is worse than a cell that ignores it.
   */
  events?: { down: string; move: string; up: string };
}

/**
 * Pick a cell up and put it down again.
 *
 * A release is reported to the caller, which owns the layout and the file: this module moves what
 * is on screen and no further, so a refused drop is a cell that goes back rather than a document
 * that was changed and then argued about. Returns the thing that stops it, which the canvas calls
 * when the document goes.
 */
export function attachDrag(canvas: HTMLElement, deps: DragDeps): () => void {
  // Where the pointer was last seen, because a release is measured from the press and not from
  // `movementX`: a cross-origin frame or a host's own gesture can swallow that, and a cell that
  // stops following the hand reads as a cell that cannot be moved.
  let held:
    | {
        id: string;
        element: HTMLElement;
        from: { x: number; y: number };
        at: { x: number; y: number };
        lastX: number;
        lastY: number;
      }
    | undefined;

  // Where the hand is aiming, drawn while the hand is on it.
  //
  // The cell follows the pointer, so what the person cannot see is the part that matters: whether
  // the place under it is free. Without that, the only feedback about a blocked place is the
  // refusal *after* release — a cell that snaps back once you let go and says why afterwards has
  // already made you do the work it was going to refuse. The outline is drawn from the cells as
  // they stand on screen rather than from the layout, because a move lands on the screen first.
  let outline: HTMLElement | undefined;

  const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  const taken = (id: string, at: { x: number; y: number }, size: { w: number; h: number }): boolean => {
    for (const element of canvas.querySelectorAll<HTMLElement>("[data-cell-id]")) {
      if (element === held?.element || element.dataset["cellId"] === id) continue;
      if (element.closest(".dashboard-drop") !== null) continue;
      if (overlaps({ x: at.x, y: at.y, w: size.w, h: size.h }, read(element))) return true;
    }
    return false;
  };

  const drawTarget = (id: string, at: { x: number; y: number }, size: { w: number; h: number }): void => {
    if (outline === undefined) {
      outline = held?.element.ownerDocument.createElement("div") ?? canvas.ownerDocument.createElement("div");
      outline.className = "dashboard-drop";
      outline.setAttribute("aria-hidden", "true");
      outline.style.pointerEvents = "none";
      outline.style.borderRadius = "6px";
      outline.style.display = "grid";
      canvas.appendChild(outline);
    }
    const blocked = taken(id, at, size);
    outline.dataset["cellId"] = id;
    outline.dataset["x"] = String(at.x);
    outline.dataset["y"] = String(at.y);
    outline.dataset["w"] = String(size.w);
    outline.dataset["h"] = String(size.h);
    outline.dataset["blocked"] = String(blocked);
    outline.style.gridColumn = `${at.x + 1} / span ${size.w}`;
    outline.style.gridRow = `${at.y + 1} / span ${size.h}`;
    // Free is a suggestion and taken is a warning, and the difference is drawn rather than told:
    // the same marks in two weights read as two answers without a word being spent.
    outline.style.border = blocked
      ? "2px dotted color-mix(in srgb, currentColor 80%, transparent)"
      : "2px dotted color-mix(in srgb, currentColor 35%, transparent)";
    outline.style.background = blocked
      ? "color-mix(in srgb, currentColor 8%, transparent)"
      : "transparent";
  };

  const eraseTarget = (): void => {
    outline?.remove();
    outline = undefined;
  };

  const down = (event: Event): void => {
    const point = event as MouseEvent;
    // A press that began on the corner is a change of size, and answering it here as well would
    // move the cell and grow it at once — one gesture, two opinions about what was meant.
    if ((point.target as HTMLElement | null)?.closest("[data-resize]") !== null) return;
    const cell = (point.target as HTMLElement | null)?.closest<HTMLElement>("[data-cell-id]");
    if (cell === null || cell === undefined) return;
    const id = cell.dataset["cellId"];
    if (id === undefined) return;
    const from = read(cell);
    held = { id, element: cell, from, at: from, lastX: point.clientX, lastY: point.clientY };
    cell.dataset["dragging"] = "true";
  };

  const move = (event: Event): void => {
    if (held === undefined) return;
    const point = event as MouseEvent;
    const { columnWidth, rowHeight } = deps.measure();
    const columns = columnWidth > 0 ? Math.round((point.clientX - held.lastX) / columnWidth) : 0;
    const rows = rowHeight > 0 ? Math.round((point.clientY - held.lastY) / rowHeight) : 0;
    held.lastX = point.clientX;
    held.lastY = point.clientY;
    if (columns === 0 && rows === 0) return;
    // Snap to the grid as the hand moves, not only on release: a cell that drifts between lines
    // while it is dragged reads as a cell the person cannot place.
    const at = {
      x: Math.max(0, held.at.x + columns),
      y: Math.max(0, held.at.y + rows),
    };
    held.at = at;
    const size = read(held.element);
    held.element.style.gridColumn = `${at.x + 1} / span ${size.w}`;
    held.element.style.gridRow = `${at.y + 1} / span ${size.h}`;
    drawTarget(held.id, at, size);
    held.element.style.opacity = "0.6";
  };

  const up = (): void => {
    if (held === undefined) return;
    const { id, element, from, at } = held;
    held = undefined;
    delete element.dataset["dragging"];
    eraseTarget();
    element.style.opacity = "";
    if (at.x === from.x && at.y === from.y) return;
    const outcome = deps.onMove(id, at);
    if (!outcome.ok) {
      const size = read(element);
      element.style.gridColumn = `${from.x + 1} / span ${size.w}`;
      element.style.gridRow = `${from.y + 1} / span ${size.h}`;
      const blocked = outcome.blocked ?? [];
      deps.report?.(
        blocked.length > 0
          ? `"${id}" cannot go there: "${blocked.join('" and "')}" is already in that place.`
          : `"${id}" could not be moved.`,
      );
      return;
    }
    element.dataset["placedAt"] = `${at.x},${at.y}`;
  };

  const events =
    deps.events ??
    (typeof globalThis.PointerEvent === "function"
      ? { down: "pointerdown", move: "pointermove", up: "pointerup" }
      : { down: "mousedown", move: "mousemove", up: "mouseup" });
  const pointerDown = events.down;
  const pointerMove = events.move;
  const pointerUp = events.up;
  canvas.addEventListener(pointerDown, down);
  canvas.addEventListener(pointerMove, move);
  canvas.addEventListener(pointerUp, up);
  // The browser's own drag is refused at the canvas as well as on each cell, because a press that
  // starts inside a mounted frame still belongs to that frame's document and can begin one anyway.
  const refuse = (event: Event): void => {
    event.preventDefault();
  };
  canvas.addEventListener("dragstart", refuse);

  return () => {
    eraseTarget();
    canvas.removeEventListener("dragstart", refuse);
    canvas.removeEventListener(pointerDown, down);
    canvas.removeEventListener(pointerMove, move);
    canvas.removeEventListener(pointerUp, up);
  };
}

function read(element: HTMLElement): { x: number; y: number; w: number; h: number } {
  const column = /^(\d+) \/ span (\d+)$/.exec(element.style.gridColumn || "");
  const row = /^(\d+) \/ span (\d+)$/.exec(element.style.gridRow || "");
  return {
    x: column ? Number.parseInt(column[1]!, 10) - 1 : 0,
    y: row ? Number.parseInt(row[1]!, 10) - 1 : 0,
    w: column ? Number.parseInt(column[2]!, 10) : 1,
    h: row ? Number.parseInt(row[2]!, 10) : 1,
  };
}

/**
 * The corner a cell is grown from.
 *
 * Drawn only where a cell may be arranged, because a handle that cannot do anything is a promise
 * the board does not keep. It carries no name of its own: the fence is the record of what a cell
 * measures, and a screen reader asking what this is should hear the cell rather than a corner.
 */
function giveAGrip(element: HTMLElement, id: string, doc: Document): void {
  const grip = doc.createElement("div");
  grip.className = "dashboard-cell-grip";
  grip.dataset["resize"] = id;
  grip.setAttribute("aria-hidden", "true");
  element.style.position = "relative";
  grip.style.position = "absolute";
  grip.style.insetInlineEnd = "0";
  grip.style.insetBlockEnd = "0";
  grip.style.inlineSize = "16px";
  grip.style.blockSize = "16px";
  grip.style.cursor = "nwse-resize";
  // Growing while the page scrolls would scroll instead: the gesture belongs to the cell.
  grip.style.touchAction = "none";
  grip.style.opacity = "0.5";
  // Above the sheet that covers a cell's body while it may be arranged: the corner of the body is
  // where both live, and a resize hidden under a grab is a resize nobody can find.
  grip.style.zIndex = "1";
  grip.style.background =
    "linear-gradient(135deg, transparent 0 40%, currentColor 40% 50%, transparent 50% 60%," +
    " currentColor 60% 70%, transparent 70%)";
  element.appendChild(grip);
}

export interface ResizeDeps {
  measure(): { columnWidth: number; rowHeight: number };
  /** Report the new size. Refusing means the cell goes back the way it was. */
  onResize(id: string, to: { w: number; h: number }): { ok: boolean; blocked?: readonly string[] };
  /** Say why a size was refused, in words the person can act on. */
  report?: ((message: string) => void) | undefined;
  /**
   * Which family of gestures to listen for. Detected by default, for the reason `DragDeps` gives:
   * listening for both pointer and mouse would answer one press twice.
   */
  events?: { down: string; move: string; up: string };
}

/**
 * Grow or shrink a cell from its corner, in the fence's own units.
 *
 * Measured from the press rather than from `movementX`, for the reason `attachDrag` gives: a frame
 * or a host's own gesture can swallow that, and a cell that stops following the hand reads as one
 * that cannot be resized. Rows are `ROW_HEIGHT_PX` and columns are whatever the canvas has made
 * them, so the numbers that arrive are grid units and never pixels — the fence stays the record.
 *
 * A size is a release, not a series of writes: nothing reaches the document until the hand lifts,
 * and a refusal puts the cell back rather than leaving a half-grown one on screen.
 */
export function attachResize(canvas: HTMLElement, deps: ResizeDeps): () => void {
  let held:
    | {
        id: string;
        element: HTMLElement;
        from: { x: number; y: number; w: number; h: number };
        at: { w: number; h: number };
        lastX: number;
        lastY: number;
      }
    | undefined;

  const events =
    deps.events ??
    (typeof globalThis.PointerEvent === "function"
      ? { down: "pointerdown", move: "pointermove", up: "pointerup" }
      : { down: "mousedown", move: "mousemove", up: "mouseup" });

  const down = (event: Event): void => {
    const point = event as MouseEvent;
    const grip = (point.target as HTMLElement | null)?.closest<HTMLElement>("[data-resize]");
    const cell = grip?.closest<HTMLElement>("[data-cell-id]");
    if (grip === null || grip === undefined || cell === null || cell === undefined) return;
    const id = grip.dataset["resize"];
    if (id === undefined) return;
    held = { id, element: cell, from: read(cell), at: read(cell), lastX: point.clientX, lastY: point.clientY };
    cell.dataset["resizing"] = "true";
    point.preventDefault();
  };

  const move = (event: Event): void => {
    if (held === undefined) return;
    const point = event as MouseEvent;
    const { columnWidth, rowHeight } = deps.measure();
    const columns = columnWidth > 0 ? Math.round((point.clientX - held.lastX) / columnWidth) : 0;
    const rows = rowHeight > 0 ? Math.round((point.clientY - held.lastY) / rowHeight) : 0;
    held.lastX = point.clientX;
    held.lastY = point.clientY;
    // A cell is never smaller than one unit of either: a cell you cannot see is a cell nobody can
    // put back, and the fence would then be describing something absent.
    const at = {
      w: Math.max(1, held.from.w + columns),
      h: Math.max(1, held.from.h + rows),
    };
    if (at.w === held.at.w && at.h === held.at.h) return;
    held.at = at;
    held.element.style.gridColumn = `${held.from.x + 1} / span ${at.w}`;
    held.element.style.gridRow = `${held.from.y + 1} / span ${at.h}`;
  };

  const up = (): void => {
    if (held === undefined) return;
    const { id, element, from, at } = held;
    held = undefined;
    delete element.dataset["resizing"];
    const answer = deps.onResize(id, { w: at.w, h: at.h });
    if (answer.ok) return;
    element.style.gridColumn = `${from.x + 1} / span ${from.w}`;
    element.style.gridRow = `${from.y + 1} / span ${from.h}`;
    const blocked = answer.blocked ?? [];
    deps.report?.(
      blocked.length > 0
        ? `"${id}" cannot be that size: "${blocked.join('" and "')}" is in the way.`
        : `"${id}" could not be resized.`,
    );
  };

  canvas.addEventListener(events.down, down);
  canvas.addEventListener(events.move, move);
  canvas.addEventListener(events.up, up);
  return () => {
    canvas.removeEventListener(events.down, down);
    canvas.removeEventListener(events.move, move);
    canvas.removeEventListener(events.up, up);
  };
}
