# Proposal: add-dashboard-canvas

## Why

A `rich-media-dashboard` fence has been named since the shape arrived and left unmapped ever since:
every proposal so far reserved room for a canvas and then refused to say what the canvas is. That
fog is now lifted, and what came out of it is smaller than the name suggested. A dashboard is not a
product, a mode or a second server — it is **a codeblock with a layout in it**. The fence carries
both the configuration and the storage, like every other fence, and the ordinary viewer renders it
because one of its languages is ours rather than someone's.

What that buys is a board inside a document: cells placed freely on a grid, each one a mounted app
or a paragraph read from elsewhere in the Space, dragged into balance by a person in Edit Mode and
remembered in the file when they save. It also retires a decision the map has been carrying.
`rich-media {markdown|dashboard} mcp` was two variants of one codebase; with the dashboard a fence,
there is nothing for a second variant to do, and an alias that starts the same server and renders
the same viewer is a name people type and are then surprised by.

## What Changes

- **`rich-media-dashboard` becomes a built-in renderer.** A Document holding one is parsed as a
  layout: a grid of named cells, each placed at integer coordinates, none overlapping another.
- **A cell is either an app or a paragraph.** An app cell names a Codeblock Language and, optionally,
  a candidate by name, resolved through the same configuration a card uses; a paragraph cell names a
  Document in the Space, optionally down to a section, and renders read-only from the file.
- **A cell is a codeblock as far as the host is concerned.** It has its own address —
  `board.md#cell:scene` — and that is what mounting, consent, the failure states and the Event Bus's
  `codeblock` field carry. One broken cell never takes the board down.
- **The canvas is read-only as to content and writable as to placement.** No cell is added, removed
  or typed into from the board; cells move and resize in Edit Mode and nowhere else, and a move or
  resize marks the Document dirty for the person to save.
- **A document holding a board has no rich editor.** Edit Mode shows the rendered Document with its
  canvas movable and Save on the bar, because milkdown's editor owns its DOM and takes a canvas out
  of it. The words around a board are changed through the surface that shows the Document's own
  text.
- **A write is a splice into that fence's body.** Every other byte of the Document is preserved, the
  same rule T13 holds for a single fence; the document is not re-serialised to move a cell.
- **A fence that will not parse degrades whole.** Its YAML is shown as source with the fault named;
  a fence that parses but names something broken refuses only the cell that is broken.
- **Saving warns rather than refuses.** A save over a Document whose dashboard fence is broken is
  allowed, with the parse error and what to fix beside it, so a person mid-repair is never trapped.
- **The second variant is retired.** One server, one UI resource, one tool surface. Nothing in the
  protocol, the configuration or an installed server changes.

## Capabilities

### New Capabilities

- `dashboard-canvas`: what a `rich-media-dashboard` fence contains, how a cell is placed and
  addressed, what the canvas owes the person who arranges it, and what each failure looks like.

### Modified Capabilities

None. Every requirement this touches — source-first cards, consent per server, byte fidelity, save
only on request — already says what the canvas needs, and the cell is built out of those pieces
rather than out of edits to them.

## Impact

- **Renderer** (`src/shell/renderer.ts`, `src/mount/`): a parser for the fence's YAML, the geometry
  it produces, and a canvas surface that places cells by address instead of appending them in flow.
- **Shell** (`src/shell/shell.ts`): the canvas read-only in View, draggable in Edit Mode's Rich
  Surface, dirty marking on a drop, and expand — a cell filling the canvas and a way back.
- **Write path** (`src/edit/document.ts`, `src/editor/save-path.ts`): a splice that replaces one
  fence's body and touches nothing else, plus the save-time syntax warning that does not block.
- **Bus** (`src/bus/`): an event from a cell names the cell, not the fence. No new message, no new
  field; the value of an existing one becomes finer.
- **Vocabulary** (`GLOSSARY.md`): *Dashboard* stops meaning a variant and starts meaning the fence;
  *Canvas*, *Cell* and *Cell Address* enter it.
- **The map** (`openspec/MAP.md`): the two-variants line is retired, T17 moves out of "left unmapped"
  into "decisions so far", and the canvas question in "not yet specified" narrows to what this change
  deliberately left open — monitor adaptation, and how many frames a board may hold.
- **Guidance** (`src/skill/guidance.ts`): a line about the board, published only once it exists.
- **Depends on `add-editing-surfaces-toggle`, but not for the canvas.** Rendering, cells, faults and
  expand need nothing from it. Only dragging does, because "Edit Mode's Rich Surface" is that
  change's vocabulary — so the tasks are ordered so a board can ship and be arranged later.
- Not breaking. No tool is added or changed, no configuration key moves, no protocol message changes,
  and no runtime dependency is taken: the layout is YAML the server already parses.
