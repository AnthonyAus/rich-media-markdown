/**
 * The icons the command bar is drawn with.
 *
 * They are the ones open-artifacts ships — lucide's, taken from the table it bundles into its
 * own shell — so two apps in the same rail do not argue about what an arrow means. The geometry
 * is copied rather than re-drawn: a hand-drawn arrow one degree out is worse than no arrow, and
 * a bar that borrows a neighbouring app's marks is at least consistent with it.
 *
 * Drawn as SVG elements rather than as markup, because the host sets a Content-Security-Policy on
 * what it serves and a parser handed a string is a second way in that policy has to allow for.
 */

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

/** One icon's shapes: an element name and its attributes. */
export type IconShape = readonly [tag: string, attributes: Record<string, string>];

export const ICONS = {
  folder: [
    ["path", { d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 8 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" }],
  ],
  "chevron-left": [
    ["path", { d: "m15 18-6-6 6-6" }],
  ],
  "chevron-right": [
    ["path", { d: "m9 18 6-6-6-6" }],
  ],
  "arrow-left": [
    ["path", { d: "m12 19-7-7 7-7" }],
    ["path", { d: "M19 12H5" }],
  ],
  house: [
    ["path", { d: "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" }],
    [
      "path",
      {
        d: "M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
      },
    ],
  ],
  "refresh-cw": [
    ["path", { d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" }],
    ["path", { d: "M21 3v5h-5" }],
    ["path", { d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" }],
    ["path", { d: "M8 16H3v5" }],
  ],
  save: [
    [
      "path",
      {
        d: "M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
      },
    ],
    ["path", { d: "M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" }],
    ["path", { d: "M7 3v4a1 1 0 0 0 1 1h7" }],
  ],
  list: [
    ["path", { d: "M3 5h.01" }],
    ["path", { d: "M3 12h.01" }],
    ["path", { d: "M3 19h.01" }],
    ["path", { d: "M8 5h13" }],
    ["path", { d: "M8 12h13" }],
    ["path", { d: "M8 19h13" }],
  ],
  "layout-grid": [
    ["rect", { width: "7", height: "7", x: "3", y: "3", rx: "1" }],
    ["rect", { width: "7", height: "7", x: "14", y: "3", rx: "1" }],
    ["rect", { width: "7", height: "7", x: "14", y: "14", rx: "1" }],
    ["rect", { width: "7", height: "7", x: "3", y: "14", rx: "1" }],
  ],
  presentation: [
    ["path", { d: "M2 3h20" }],
    ["path", { d: "M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3" }],
    ["path", { d: "m7 21 5-5 5 5" }],
  ],
  "message-square": [
    [
      "path",
      {
        d: "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",
      },
    ],
  ],
  x: [
    ["path", { d: "M18 6 6 18" }],
    ["path", { d: "m6 6 12 12" }],
  ],
  eye: [
    [
      "path",
      {
        d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
      },
    ],
    ["circle", { cx: "12", cy: "12", r: "3" }],
  ],
  code: [
    ["path", { d: "m16 18 6-6-6-6" }],
    ["path", { d: "m8 6-6 6 6 6" }],
  ],
  /**
   * A numbered list, drawn beside the bullet list the table does have: the same three lines, with a
   * one in front of them.
   */
  "list-ordered": [
    ["path", { d: "M11 6h10" }],
    ["path", { d: "M11 12h10" }],
    ["path", { d: "M11 18h10" }],
    ["path", { d: "M4 4h1.5v5" }],
    ["path", { d: "M3.5 9h3" }],
  ],
  /** A quoted block: the rule down the side and the words it holds. */
  quote: [
    ["path", { d: "M4 5v14" }],
    ["path", { d: "M9 8h11" }],
    ["path", { d: "M9 14h7" }],
  ],
  /** A link, drawn as two rings with the join between them: the table has none to borrow. */
  link: [
    ["circle", { cx: "8.5", cy: "15.5", r: "3.5" }],
    ["circle", { cx: "15.5", cy: "8.5", r: "3.5" }],
    ["path", { d: "M11 13l2-2" }],
  ],
  /**
   * A table, drawn as four cells: the borrowed table has none, and a table is the one mark here
   * that has to be recognisable at a glance because it opens a picker rather than acting.
   */
  table: [
    ["rect", { x: "3", y: "4", width: "18", height: "16", rx: "1" }],
    ["path", { d: "M3 10h18" }],
    ["path", { d: "M3 14h18" }],
    ["path", { d: "M9 4v16" }],
    ["path", { d: "M15 4v16" }],
  ],
  /** A row added below: the table with a line under it and the arrow going down. */
  "row-after": [
    ["path", { d: "M3 5h18" }],
    ["path", { d: "M3 11h18" }],
    ["path", { d: "M12 14v7" }],
    ["path", { d: "m9 18 3 3 3-3" }],
  ],
  "row-before": [
    ["path", { d: "M12 3v7" }],
    ["path", { d: "m9 7 3-3 3 3" }],
    ["path", { d: "M3 13h18" }],
    ["path", { d: "M3 19h18" }],
  ],
  "col-after": [
    ["path", { d: "M5 3v18" }],
    ["path", { d: "M11 3v18" }],
    ["path", { d: "M14 12h7" }],
    ["path", { d: "m18 9 3 3-3 3" }],
  ],
  "col-before": [
    ["path", { d: "M13 3v18" }],
    ["path", { d: "M19 3v18" }],
    ["path", { d: "M3 12h7" }],
    ["path", { d: "m6 9-3 3 3 3" }],
  ],
  "row-remove": [
    ["path", { d: "M3 5h18" }],
    ["path", { d: "M3 11h18" }],
    ["path", { d: "m9 15 6 6" }],
    ["path", { d: "m15 15-6 6" }],
  ],
  "col-remove": [
    ["path", { d: "M5 3v18" }],
    ["path", { d: "M11 3v18" }],
    ["path", { d: "m15 15 6 6" }],
    ["path", { d: "m21 15-6 6" }],
  ],
  /** A horizontal rule, which is what the control puts in. */
  minus: [["path", { d: "M3 12h18" }]],
  /**
   * The one mark here that open-artifacts does not ship — it has no pencil — so this one is
   * drawn rather than borrowed, in the same 24-unit box, the same stroke and the same round ends.
   */
  pencil: [
    ["path", { d: "M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" }],
  ],  /**
   * The other face of an **Editing Surface**. The verbatim side borrows the existing angle
   * brackets — the file's own characters, which is what they already say — so only this one is
   * drawn here: a letter under its rule, for the same document as rendered meaning. It does not
   * exist in open-artifacts' set, so it is drawn rather than borrowed from a mark that means
   * something else.
   */
  type: [
    ["path", { d: "M4 7V4h16v3" }],
    ["path", { d: "M9 20h6" }],
    ["path", { d: "M12 4v16" }],
  ],
} satisfies Record<string, readonly IconShape[]>;

export type IconName = keyof typeof ICONS;

/**
 * Put an icon in `host`, replacing whatever it held.
 *
 * Replacing rather than adding: a control that changes icon — the mode does — would otherwise
 * carry two of them, and the first one drawn would still be in the accessibility tree.
 */
export function drawIcon(host: HTMLElement, name: IconName): void {
  const shapes = ICONS[name];
  host.textContent = "";
  const svg = globalThis.document.createElementNS(SVG_NAMESPACE, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  // The control's own accessible name carries the meaning; an icon named as well is a name said
  // twice by a screen reader.
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const [tag, attributes] of shapes) {
    const shape = globalThis.document.createElementNS(SVG_NAMESPACE, tag);
    for (const [attribute, value] of Object.entries(attributes)) shape.setAttribute(attribute, value);
    svg.appendChild(shape);
  }
  host.appendChild(svg);
}
