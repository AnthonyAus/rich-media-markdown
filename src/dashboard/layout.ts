/**
 * What a `rich-media-dashboard` codeblock contains.
 *
 * The fence is the whole record: the layout is in the file and nowhere else, so it has to be read
 * from the file and written back to the file, and both halves of that live here. Nothing in this
 * module touches the DOM or the network, which is why the layout can be proved by reading a string
 * and writing one back.
 *
 * The YAML is a subset — nested mappings, a list of them, and scalars — parsed the way
 * `front-matter.ts` parses front matter: the shape is known, so the parser is small and says what
 * it cannot read rather than guessing. No dependency is taken for it.
 */

/** The language a dashboard is written in. Built-in, so it is never a mapped Codeblock App. */
export const DASHBOARD_LANGUAGE = "rich-media-dashboard";

/** A cell places an app, or a paragraph read from the Space. Never both, never neither. */
export interface DashboardCell {
  readonly id: string;
  /** An app cell names a Codeblock Language and, optionally, a candidate by name. */
  readonly lang?: string;
  readonly app?: string;
  /** A paragraph cell names a Document in the Space, and may name a section of it. */
  readonly doc?: string;
  /**
   * What an app cell draws: the Document whose text is handed to the app, the way a card hands
   * over its block's own text. Found by building a board — a cell naming an app and nothing to draw
   * is a cell that mounts a blank scene, and the fence is the place that says what is in it.
   */
  readonly source?: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface DashboardLayout {
  readonly version: number;
  /** Columns per row. A unit for writing coordinates, not a boundary. */
  readonly grid: number;
  /** Pixels the canvas takes before it scrolls inside. Absent means the cells' extent. */
  readonly height?: number;
  readonly cells: readonly DashboardCell[];
}

/** What is wrong, and where. Every fault names the cell or key it is wrong at. */
export interface DashboardFault {
  readonly message: string;
  readonly fix: string;
  /** The cell or key at fault, when the fault is about one of them. */
  readonly at?: string;
}

export type DashboardParse =
  | { readonly ok: true; readonly layout: DashboardLayout }
  | { readonly ok: false; readonly faults: readonly DashboardFault[] };

/** The columns a grid has when the fence does not say. */
export const DEFAULT_GRID = 12;
/** The only version this reads. */
export const SUPPORTED_VERSION = 1;

const ID = /^[a-z][a-z0-9-]*$/;

/** Keys the fence may hold, at the top and on a cell. Anything else is refused by name. */
const TOP_KEYS = new Set(["version", "grid", "height", "cells"]);
const CELL_KEYS = new Set(["id", "lang", "app", "doc", "source", "x", "y", "w", "h"]);

export function parseDashboard(source: string): DashboardParse {
  let lines: Line[];
  try {
    lines = lex(source);
    const root = parseBlock(lines, 0, lines[0]?.indent ?? 0).node;
    return validate(root);
  } catch (error) {
    if (error instanceof YamlFault) {
      return {
        ok: false,
        faults: [
          {
            message: `The dashboard's layout is not readable YAML: ${error.message}`,
            fix: "Read the fence's own text and correct the line it names.",
          },
        ],
      };
    }
    return {
      ok: false,
      faults: [
        {
          message: `The dashboard's layout could not be read: ${error instanceof Error ? error.message : String(error)}`,
          fix: "Read the fence's own text and correct it.",
        },
      ],
    };
  }
}

// ---- the subset ------------------------------------------------------------------------------

interface Line {
  readonly indent: number;
  readonly text: string;
  readonly number: number;
}

class YamlFault extends Error {
  constructor(message: string) {
    super(message);
    this.name = "YamlFault";
  }
}

type YamlNode =
  | { readonly kind: "map"; readonly entries: readonly (readonly [string, YamlNode])[] }
  | { readonly kind: "seq"; readonly items: readonly YamlNode[] }
  | { readonly kind: "scalar"; readonly value: string };

function lex(source: string): Line[] {
  const out: Line[] = [];
  const all = source.split("\n");
  for (let index = 0; index < all.length; index += 1) {
    const raw = (all[index] ?? "").replace(/\r$/, "");
    const trimmed = raw.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) continue;
    out.push({ indent: raw.length - raw.trimStart().length, text: trimmed, number: index + 1 });
  }
  if (out.length === 0) throw new YamlFault("the fence is empty");
  return out;
}

function parseBlock(lines: readonly Line[], start: number, indent: number): { node: YamlNode; next: number } {
  const first = lines[start];
  if (first !== undefined && first.text.startsWith("-")) return parseSeq(lines, start, indent);
  return parseMap(lines, start, indent);
}

function parseMap(lines: readonly Line[], start: number, indent: number): { node: YamlNode; next: number } {
  const entries: (readonly [string, YamlNode])[] = [];
  let index = start;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined || line.indent < indent) break;
    if (line.indent > indent) throw new YamlFault(`line ${line.number}: unexpected indentation`);
    const match = /^([^:]+):[ \t]*(.*)$/.exec(line.text);
    if (match === null) throw new YamlFault(`line ${line.number}: expected "key: value"`);
    const key = (match[1] ?? "").trim();
    const rest = (match[2] ?? "").trim();
    index += 1;
    if (rest.length > 0) {
      entries.push([key, { kind: "scalar", value: unquote(rest) }]);
      continue;
    }
    const next = lines[index];
    // A sequence may sit at the key's own indentation, which is how `cells:` is usually written.
    if (next !== undefined && (next.indent > indent || (next.indent === indent && next.text.startsWith("-")))) {
      const child = parseBlock(lines, index, next.indent);
      entries.push([key, child.node]);
      index = child.next;
    } else {
      entries.push([key, { kind: "scalar", value: "" }]);
    }
  }
  return { node: { kind: "map", entries }, next: index };
}

function parseSeq(lines: readonly Line[], start: number, indent: number): { node: YamlNode; next: number } {
  const items: YamlNode[] = [];
  let index = start;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined || line.indent !== indent || !line.text.startsWith("-")) break;
    const rest = line.text.slice(1).trim();
    if (rest.length === 0) throw new YamlFault(`line ${line.number}: an empty item`);
    // The item's own keys start on the dash line, so the dash becomes two spaces of indentation and
    // everything deeper than the sequence belongs to the item. This is why a cell can be written
    // with its keys under the dash and still read as one mapping.
    const scoped: Line[] = [{ indent: indent + 2, text: rest, number: line.number }];
    let cursor = index + 1;
    while (cursor < lines.length && (lines[cursor]?.indent ?? 0) > indent) {
      // Rebasing keeps the item's own keys and anything nested under them at the depth the file
      // gave them, measured from the dash rather than from the document.
      const line2 = lines[cursor]!;
      scoped.push({ ...line2, indent: line2.indent - indent + 2 });
      cursor += 1;
    }
    items.push(parseMap(scoped, 0, indent + 2).node);
    index = cursor;
  }
  return { node: { kind: "seq", items }, next: index };
}

function unquote(value: string): string {
  const quote = value[0];
  if ((quote === '"' || quote === "'") && value.endsWith(quote) && value.length > 1) {
    return value.slice(1, -1);
  }
  return value;
}

function mapOf(node: YamlNode | undefined): Record<string, YamlNode> {
  if (node === undefined || node.kind !== "map") return {};
  const out: Record<string, YamlNode> = {};
  for (const [key, value] of node.entries) out[key] = value;
  return out;
}

function text(value: YamlNode | undefined): string | undefined {
  if (value === undefined || value.kind !== "scalar") return undefined;
  return value.value;
}

function whole(value: YamlNode | undefined): number | undefined {
  const raw = text(value);
  if (raw === undefined || !/^[+-]?\d+$/.test(raw)) return undefined;
  return Number.parseInt(raw, 10);
}

// ---- what the fence may say ------------------------------------------------------------------

function validate(root: YamlNode): DashboardParse {
  const faults: DashboardFault[] = [];
  const top = mapOf(root);
  if (root.kind !== "map") {
    return {
      ok: false,
      faults: [
        {
          message: "The dashboard's layout is not a mapping of keys",
          fix: "Write `version`, `grid`, `height` and `cells` as `key: value` lines.",
        },
      ],
    };
  }
  for (const key of Object.keys(top)) {
    if (!TOP_KEYS.has(key)) {
      faults.push({
        message: `"${key}" is not a key a dashboard fence holds`,
        fix: `Remove it, or use one of ${[...TOP_KEYS].join(", ")}.`,
        at: key,
      });
    }
  }
  const version = whole(top["version"]);
  if (version === undefined) {
    faults.push({ message: "The fence does not say its `version`", fix: `Add \`version: ${SUPPORTED_VERSION}\`.` });
  } else if (version !== SUPPORTED_VERSION) {
    faults.push({
      message: `Version ${version} is not a layout this reads`,
      fix: `Write \`version: ${SUPPORTED_VERSION}\`.`,
      at: "version",
    });
  }
  const gridNode = top["grid"];
  const grid = gridNode === undefined ? DEFAULT_GRID : whole(gridNode);
  if (gridNode !== undefined && grid === undefined) {
    faults.push({ message: "`grid` is not a whole number of columns", fix: "Write `grid: 12`.", at: "grid" });
  } else if (grid !== undefined && grid < 1) {
    faults.push({ message: "`grid` has to be at least one column", fix: "Write `grid: 12`.", at: "grid" });
  }
  const heightNode = top["height"];
  let height: number | undefined;
  if (heightNode !== undefined) {
    height = whole(heightNode);
    if (height === undefined || height < 1) {
      faults.push({ message: "`height` is not a positive number of pixels", fix: "Remove it, or write `height: 960`.", at: "height" });
    }
  }
  const cellsNode = top["cells"];
  if (cellsNode === undefined || cellsNode.kind !== "seq" || cellsNode.items.length === 0) {
    faults.push({ message: "The fence lists no cells", fix: "Give `cells` at least one cell." });
  }
  const seen = new Set<string>();
  const cells: DashboardCell[] = [];
  if (cellsNode !== undefined && cellsNode.kind === "seq") {
    for (const item of cellsNode.items) {
      const cell = mapOf(item);
      const at = text(cell["id"]) ?? "a cell";
      for (const key of Object.keys(cell)) {
        if (!CELL_KEYS.has(key)) {
          faults.push({
            message: `"${key}" is not a key a cell holds`,
            fix: `Remove it, or use one of ${[...CELL_KEYS].join(", ")}.`,
            at,
          });
        }
      }
      const id = text(cell["id"]);
      if (id === undefined || !ID.test(id)) {
        faults.push({
          message: `A cell has no usable id${id === undefined ? "" : ` ("${id}")`}`,
          fix: "Give every cell an id of lower-case letters, digits and dashes, starting with a letter.",
        });
        continue;
      }
      if (seen.has(id)) {
        faults.push({ message: `Two cells are both called "${id}"`, fix: "Give one of them another id.", at: id });
        continue;
      }
      seen.add(id);
      const lang = text(cell["lang"]);
      const app = text(cell["app"]);
      const doc = text(cell["doc"]);
      const source = text(cell["source"]);
      if (source !== undefined && lang === undefined) {
        faults.push({
          message: `The cell "${id}" says what to draw without saying what draws it`,
          fix: "A `source` belongs to an app cell: give it a `lang`, or drop it.",
          at: id,
        });
      }
      if ((lang === undefined) === (doc === undefined)) {
        faults.push({
          message: `The cell "${id}" names neither an app nor a document, or names both`,
          fix: "Give it either `lang` with an optional `app`, or `doc`.",
          at: id,
        });
        continue;
      }
      const x = whole(cell["x"]);
      const y = whole(cell["y"]);
      const w = whole(cell["w"]);
      const h = whole(cell["h"]);
      for (const [key, value] of [["x", x], ["y", y], ["w", w], ["h", h]] as const) {
        if (value === undefined) {
          faults.push({ message: `The cell "${id}" does not say \`${key}\``, fix: `Write \`${key}: 0\` on it.`, at: id });
        } else if (value < 0) {
          faults.push({
            message: `The cell "${id}" is placed at ${key} ${value}, which is outside the canvas`,
            fix: "A canvas grows down and right, so every coordinate is zero or more.",
            at: id,
          });
        }
      }
      if ((w ?? 0) < 1 || (h ?? 0) < 1) {
        faults.push({
          message: `The cell "${id}" is ${w ?? 0} by ${h ?? 0}, and a cell holds nothing at that size`,
          fix: "Give it a width and a height of at least one.",
          at: id,
        });
        continue;
      }
      cells.push({
        id,
        ...(lang === undefined ? {} : { lang }),
        ...(app === undefined ? {} : { app }),
        ...(doc === undefined ? {} : { doc }),
        ...(source === undefined || lang === undefined ? {} : { source }),
        x: x ?? 0,
        y: y ?? 0,
        w: w ?? 1,
        h: h ?? 1,
      });
    }
  }
  // Overlap is the one rule that would make a renderer invent z-order and hit-testing, so it is
  // refused here instead, naming both cells that collided.
  for (let a = 0; a < cells.length; a += 1) {
    for (let b = a + 1; b < cells.length; b += 1) {
      const first = cells[a]!;
      const second = cells[b]!;
      if (!overlaps(first, second)) continue;
      faults.push({
        message: `The cells "${first.id}" and "${second.id}" are placed over one another`,
        fix: "Move one of them: two cells may not overlap.",
        at: first.id,
      });
    }
  }
  if (faults.length > 0 || grid === undefined) return { ok: false, faults };
  return { ok: true, layout: { version: SUPPORTED_VERSION, grid, ...(height === undefined ? {} : { height }), cells } };
}

function overlaps(a: DashboardCell, b: DashboardCell): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Where a drop would land, and who is in the way. Empty means the place is free. */
export function collisions(layout: DashboardLayout, cell: DashboardCell): readonly string[] {
  return layout.cells.filter((other) => other.id !== cell.id && overlaps(other, cell)).map((other) => other.id);
}

/** The height a canvas reaches, in rows, before `height` caps what is shown. */
export function extentRows(layout: DashboardLayout): number {
  return layout.cells.reduce((tallest, cell) => Math.max(tallest, cell.y + cell.h), 0);
}

export function extentColumns(layout: DashboardLayout): number {
  return layout.cells.reduce((widest, cell) => Math.max(widest, cell.x + cell.w), 0);
}

// ---- writing it back -------------------------------------------------------------------------

/**
 * The fence's own text, written the way the fence was read: keys in the order the schema names
 * them, two spaces an indent, nothing else. A move changes four numbers and the file should show
 * four numbers changed.
 */
export function serialiseLayout(layout: DashboardLayout): string {
  const lines: string[] = [`version: ${layout.version}`, `grid: ${layout.grid}`];
  if (layout.height !== undefined) lines.push(`height: ${layout.height}`);
  lines.push("cells:");
  for (const cell of layout.cells) {
    lines.push(`  - id: ${cell.id}`);
    if (cell.doc !== undefined) lines.push(`    doc: ${cell.doc}`);
    if (cell.lang !== undefined) lines.push(`    lang: ${cell.lang}`);
    if (cell.app !== undefined) lines.push(`    app: ${cell.app}`);
    if (cell.source !== undefined) lines.push(`    source: ${cell.source}`);
    lines.push(`    x: ${cell.x}`, `    y: ${cell.y}`, `    w: ${cell.w}`, `    h: ${cell.h}`);
  }
  return `${lines.join("\n")}\n`;
}

/** Move one cell and write the layout back, refusing a place another cell is already in. */
export function moveCell(
  layout: DashboardLayout,
  id: string,
  to: { x: number; y: number; w?: number; h?: number },
): { ok: true; layout: DashboardLayout; text: string } | { ok: false; blocked: readonly string[] } {
  const cell = layout.cells.find((each) => each.id === id);
  if (cell === undefined) return { ok: false, blocked: [] };
  const moved: DashboardCell = {
    ...cell,
    x: to.x,
    y: to.y,
    w: to.w ?? cell.w,
    h: to.h ?? cell.h,
  };
  const blocked = collisions(layout, moved);
  if (blocked.length > 0) return { ok: false, blocked };
  const next: DashboardLayout = {
    ...layout,
    cells: layout.cells.map((each) => (each.id === id ? moved : each)),
  };
  return { ok: true, layout: next, text: serialiseLayout(next) };
}

// ---- the fence itself -------------------------------------------------------------------------

export interface FenceRange {
  /** Index of this fence among the document's fences, counting from zero. */
  readonly index: number;
  /** Where the body starts and ends, in the document's own text. */
  readonly bodyStart: number;
  readonly bodyEnd: number;
}

/**
 * Every `rich-media-dashboard` fence in the document, and where each one's body sits.
 *
 * Found by scanning rather than by asking an editor, because a move is written by splicing the
 * body and nothing else — the same reasoning `save-path.ts` gives for a block a person did not
 * touch. The info string's own line and its closing fence are the boundaries, so a body is
 * replaced and the ticks around it are the file's.
 */
export function findFences(text: string): readonly FenceRange[] {
  const out: FenceRange[] = [];
  const lines = text.split("\n");
  let offset = 0;
  let index = 0;
  let inside = false;
  let openAt = 0;
  let ordinal = 0;
  for (const line of lines) {
    const start = offset;
    offset += line.length + 1;
    const fence = /^(\s*)```(\S*)[ \t]*(.*)$/.exec(line.replace(/\r$/, ""));
    if (fence === null) continue;
    if (!inside) {
      if ((fence[2] ?? "") !== DASHBOARD_LANGUAGE) continue;
      inside = true;
      openAt = offset;
      ordinal += 1;
      continue;
    }
    inside = false;
    // The body is what sits between the two lines, without either line's own newline.
    out.push({ index: ordinal - 1, bodyStart: openAt, bodyEnd: Math.max(openAt, start) });
  }
  return out;
}

/**
 * Replace one dashboard fence's body, keeping every other byte of the document.
 *
 * The body takes the file's own line endings and keeps the newline that separates it from the
 * closing ticks: a splice that wrote `h: 5` against the fence below it would be a change nobody
 * made, in a document nobody asked to have re-flowed.
 */
export function spliceBody(text: string, range: FenceRange, body: string): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = body.replace(/\r?\n$/, "").split(/\r?\n/);
  const before = text.slice(0, range.bodyStart);
  const after = text.slice(range.bodyEnd);
  return `${before}${lines.join(eol)}${eol}${after}`;
}

/** A cell's address: the document it sits in, and the cell within it. */
export function cellAddress(documentPath: string, id: string): string {
  return `${documentPath}#cell:${id}`;
}
