# Tasks

Every task came from T17, resolved 2026-12-23; each names the requirement in
`specs/dashboard-canvas/spec.md` or the decision in `design.md` that settles it. A task is done when
its behaviour is observable, not when the code exists.

Tasks 1 to 6 need nothing from `add-editing-surfaces-toggle` and ship a readable, expandable board.
Tasks 7 and 8 are the drag, and they wait on that change's vocabulary.

## 1. Vocabulary and the fence

- [ ] 1.1 Settle the vocabulary in `GLOSSARY.md`: **Dashboard** stops meaning a variant of the
  server and means a Document holding a `rich-media-dashboard` fence; **Canvas**, **Cell** and
  **Cell Address** enter it; *board* and *panel* are refused as names for the canvas. Done when
  reading `GLOSSARY.md` yields all four and no existing entry calls the dashboard a variant.
- [ ] 1.2 Parse a fence into a layout: `version`, `grid`, `height`, `cells`, and a cell's `id`,
  `lang`/`app`, `doc`, `x`, `y`, `w`, `h`, with the defaults in `design.md`. Done when
  `test/dashboard-layout.test.ts` reads the design's example fence into five coordinates and a
  candidate name, and a fence with no `grid` reads as twelve columns.
- [ ] 1.3 Refuse a layout that is not one, naming what and where: unreadable YAML, an unknown
  `version`, a duplicate or malformed `id`, a missing or both `lang`/`doc`, an unknown key, a
  negative coordinate, `w` or `h` below one. Done when each of those yields a fault naming the key
  or cell and no cell is placed.

## 2. The canvas

- [ ] 2.1 Draw a parsed layout: a cell per entry, positioned and sized from its coordinates in grid
  units, the canvas reaching its outermost cell rightward and downward. Done when a test places two
  cells and a test places one at column 14 and asserts the canvas reached it.
- [ ] 2.2 Refuse an overlapping layout whole, naming both cell ids, and show the fence's source
  beside the fault. Done when a test with two colliding cells draws nothing and names both.
- [ ] 2.3 Cap what the canvas shows at `height`, defaulting to the cells' extent, and scroll inside
  past it. Done when a cell taller than the cap scrolls inside the canvas and the document still
  scrolls the canvas as one block.
- [ ] 2.4 Show the fence's own source for a layout that will not parse, with the fault named. Done
  when a malformed fence reads as text with its error and nothing else in the document changes.

## 3. Cells that are apps and cells that are words

- [ ] 3.1 Resolve an app cell through the configuration by language and candidate name, first
  candidate when none is named. Done when a test asserts the resolved candidate is the one mounted,
  and that an unnamed cell mounts the configuration's first.
- [ ] 3.2 Mount a cell over its own address — `<path>#cell:<id>` — through the existing card
  machinery, on scroll, with consent asked once per server. Done when a test shows two cells on one
  server take one grant, and an unmounted cell's source is readable.
- [ ] 3.3 Render a paragraph cell from the Space, honouring `#section`, read-only. Done when a test
  resolves `notes/architecture.md#boundaries` to that section's words and shows no copy in the fence.
- [ ] 3.4 Report a fault at the level it happened: a per-cell fault for an unmapped language, an
  unreachable server, an unreadable resource, an errored app and a refused `doc:`, leaving the other
  cells drawn. Done when a test breaks one of five and asserts the rest still draw.
- [ ] 3.5 Carry a cell's address as an event's `codeblock`. Done when an event published by an app in
  a cell names `board.md#cell:scene` and a second cell receives it.

## 4. What a person can do with a board

- [ ] 4.1 Expand a cell to fill the canvas with a way back, writing nothing. Done when expanding and
  collapsing leaves the document no more changed than before.
- [ ] 4.2 Reach cells in reading order and add no focus state. Done when a test walks the cells in
  order and no focus property exists in the canvas's state.
- [ ] 4.3 Refuse a drag outside Edit Mode's Rich Surface. Done when pressing a cell in View moves
  nothing, and when the same press in the Verbatim Surface does nothing either.

## 5. Moving and resizing

- [ ] 5.1 Move and resize a cell in Edit Mode's Rich Surface, snapping to the grid on release. Done
  when a release between two lines settles on the nearer intersection and the coordinates say so.
- [ ] 5.2 Refuse a drop that would collide: the cell returns to its origin and the canvas names both
  cells. Done when a test drops onto an occupied place and asserts the return and the naming.
- [ ] 5.3 Mark the document dirty on a drop and write nothing until Save. Done when a test drops,
  asserts dirty, and asserts no write until save is pressed.
- [ ] 5.4 Splice the new coordinates into that fence's body on save, preserving every other byte.
  Done when `test/round-trip.test.ts` shows a saved move changing only the fence's body, including
  in a document with CRLF endings and no trailing newline.
- [ ] 5.5 Hold an arrangement in an unwritable document for the session and say it is not recorded;
  refuse the write when the file moved underneath, per T04. Done when a test does both.
- [ ] 5.6 Undo a move or resize in the Rich Surface, and let it stay undone across no surface switch.
  Done when a test undoes and asserts the coordinates return.
- [ ] 5.7 Warn at save over a broken fence, naming the fault, and write anyway. Done when a test
  saves a document with a malformed fence and asserts both the warning and the write.

## 6. The retired variant

- [ ] 6.1 Retire the dashboard variant in `openspec/MAP.md`, `README.md` and `src/skill/guidance.ts`:
  one server, one UI resource, one tool surface. Done when no published text offers
  `rich-media dashboard mcp` and the map's decision line says why it went.
- [ ] 6.2 Narrow the map's "not yet specified": the canvas question now names only monitor
  adaptation and the frame cap. Done when reading that section yields neither a settled question.

## 7. Verification

- [ ] 7.1 `openspec validate --all` passes and `npm test` is green. Done when both are run at the end
  and reported, with the dashboard's own cases named among them.
- [ ] 7.2 A board is checked in a real host: a document holding the design's example fence, mounted
  cells, one deliberately broken cell, an expand, and a drag that survives a save and a reload. Done
  when the person has seen it, as T08's chooser was.
