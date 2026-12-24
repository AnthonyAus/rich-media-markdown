# Spec Delta

## Purpose

A `rich-media-dashboard` codeblock is a **Dashboard**: a set of **Cells** placed on a grid, each one
a mounted app or a paragraph read from the Space, with the layout held in the fence itself. This
capability is what the fence contains, what a cell is and how it is addressed, what the canvas owes
the person who arranges it, and what each failure looks like when a board cannot be drawn.

## ADDED Requirements

### Requirement: A dashboard is a codeblock with a layout in it

A codeblock whose language is `rich-media-dashboard` SHALL be rendered as a canvas: cells placed on
a grid, sized and positioned by the coordinates the fence gives them. The fence SHALL be the whole of
the layout's record — no placement is held beside it in configuration, in a sidecar file or in the
session alone. A dashboard SHALL NOT require a mode, a launch flag or a second server: it is rendered
by the ordinary viewer wherever the fence appears.

#### Scenario: A document holding a dashboard

- **WHEN** a Document containing a `rich-media-dashboard` codeblock is opened
- **THEN** the canvas is drawn from the fence's coordinates, with the fence's own text as its source

#### Scenario: A dashboard in a document with prose

- **WHEN** the same fence appears in a Document that also holds paragraphs and other codeblocks
- **THEN** the canvas is drawn in the document's flow at that position and the rest of the document
  is unaffected

#### Scenario: A second variant

- **WHEN** a person looks for a dashboard variant of the server to start
- **THEN** there is none, because the board is a fence and the one server renders it

### Requirement: A cell names an app or a document, never both

Each cell SHALL name exactly one thing. An app cell SHALL name a Codeblock Language and, optionally,
one of that language's candidates by the name the configuration gives it; with no candidate named, the
configuration's first for that language is used, as it is for any card. A paragraph cell SHALL name a
Document inside the Space and may name a section of it, and SHALL be rendered from the file rather
than from text held in the fence.

#### Scenario: A cell naming a candidate

- **WHEN** a cell names a language and a candidate that the configuration offers
- **THEN** that app is the one mounted for the cell

#### Scenario: A cell naming no candidate

- **WHEN** an app cell names a language with several candidates and names none
- **THEN** the configuration's first candidate for that language is mounted

#### Scenario: A paragraph cell

- **WHEN** a cell names `notes/architecture.md#boundaries`
- **THEN** the words under that section are read from the Space and shown read-only, and the fence
  holds no copy of them

### Requirement: Cells are placed on a grid and never overlap

Coordinates SHALL be integers in grid units: `x` and `w` count columns, `y` and `h` count rows, and
the grid's width is named in the fence and defaults to twelve. No two cells SHALL overlap, and
empty space SHALL be allowed. A canvas SHALL grow to the right and downward to reach its outermost
cell and SHALL scroll inside itself past that. Coordinates SHALL NOT be pixels, so a change of
monitor size or density changes nothing in the file.

#### Scenario: A cell past the twelfth column

- **WHEN** a cell is placed at a column beyond the grid's width
- **THEN** the canvas grows to reach it and scrolls inside itself, rather than refusing the cell

#### Scenario: Two cells colliding

- **WHEN** the fence places two cells over one another
- **THEN** the fence is refused with both cell ids named, and no cell is drawn

#### Scenario: The same board on another monitor

- **WHEN** a board is opened on a display of a different size or density
- **THEN** its coordinates are unchanged, because they name grid units and not pixels

### Requirement: A cell is a codeblock as far as the host is concerned

Every cell SHALL have an address of its own — the Document's path followed by `#cell:` and the cell's
id — and that address SHALL be what the host mounts, consents for, reports a fault against, and
carries as an event's `codeblock`. One cell's failure SHALL NOT stop the others, and a cell SHALL
show its source until its app is mounted, as any card does.

#### Scenario: An event from a cell

- **WHEN** an app mounted in a cell publishes an event
- **THEN** the event names that cell's address as the codeblock that sent it, not the fence's

#### Scenario: Consent for a board

- **WHEN** a person grants access to a server whose app a cell mounts
- **THEN** every cell backed by that server is granted, once, as it is for any card

#### Scenario: One broken cell among working ones

- **WHEN** one cell's app errors and the rest are healthy
- **THEN** that cell says what failed and how to fix it, and the other cells stay drawn

### Requirement: A dashboard fence that will not parse shows its source whole

A fence whose layout cannot be understood SHALL be shown as its own source with the fault named —
what is wrong and which cell or key it is wrong at — and SHALL NOT draw a partial board. A fence
that parses but names something that cannot be used SHALL refuse only the cell at fault, leaving the
rest of the board drawn.

#### Scenario: Malformed layout

- **WHEN** the fence's text is not a layout we can read
- **THEN** its source is shown with the parse fault named, and nothing else in the Document changes

#### Scenario: A cell naming an app nobody mapped

- **WHEN** a cell names a language the configuration has no candidate for
- **THEN** that cell says no app is mapped and what to do about it, and the other cells draw

#### Scenario: A paragraph cell pointing outside the Space

- **WHEN** a cell names a Document the Space refuses
- **THEN** that cell names the refusal, and the board is still drawn

### Requirement: A board is read-only as to content and writable as to placement

The canvas SHALL NOT be a way to add, remove, retitle or retype a cell; those are edits to the fence
and are made in the Document's text. What the canvas SHALL allow is moving and resizing cells, and
only while the document is in Edit Mode on the Rich Surface. A move or resize SHALL mark the
Document dirty and SHALL NOT write anything by itself; Save is the person's to press, and a Document
that cannot be written keeps the arrangement for the session and says plainly that it is not
recorded.

#### Scenario: Dragging in view

- **WHEN** a person presses on a cell while the document is not in Edit Mode
- **THEN** the cell does not move, because nothing could be written

#### Scenario: Dragging in the rich surface of edit mode

- **WHEN** a person drags a cell in Edit Mode on the Rich Surface and then saves
- **THEN** the fence's coordinates say where it now sits and every other byte of the Document is
  unchanged

#### Scenario: Dragging in the verbatim surface

- **WHEN** a document is being edited through the Verbatim Surface
- **THEN** the fence is text and its coordinates are changed by typing, as any fence's are

#### Scenario: An unwritable document

- **WHEN** a cell is moved in a Document that cannot be written
- **THEN** the board holds the new arrangement, says it is not recorded, and writes nothing

### Requirement: A drop snaps to the grid and refuses a collision

A dragged or resized cell SHALL snap to the nearest grid intersection on release, and a drop that
would overlap another cell SHALL be refused: the cell returns to where it was and the canvas names
the two cells that collided. A cell that is not mounted yet SHALL move like any other, and undo in
the Rich Surface SHALL take a move or resize back.

#### Scenario: A drop between intersections

- **WHEN** a cell is released between two grid lines
- **THEN** it settles on the nearer intersection and its coordinates in the fence are that place

#### Scenario: A drop onto another cell

- **WHEN** a release would place a cell over one already there
- **THEN** the cell returns to its origin and the canvas names both cells

#### Scenario: Undoing a move

- **WHEN** a person undoes after moving a cell
- **THEN** the cell is back where it was and the fence's coordinates say so

### Requirement: A cell may be expanded to fill the canvas

A cell SHALL be expandable to fill the canvas with a way back, and expanding SHALL NOT write
anything. There SHALL be no separate notion of a focused cell in this version: cells are reached in
reading order and one may be enlarged.

#### Scenario: Expanding a cell

- **WHEN** a person expands a cell
- **THEN** it fills the canvas at its natural size and can be returned to the board

#### Scenario: Expanding writes nothing

- **WHEN** a cell is expanded and then collapsed
- **THEN** the Document is no more changed than before

### Requirement: A broken layout warns at save and does not block it

A save over a Document whose dashboard fence cannot be parsed SHALL warn the person with the fault
and what to fix, and SHALL still write. A repair in progress is not a reason to hold a person's
other edits.

#### Scenario: Saving a document with a broken board

- **WHEN** a person saves a Document whose dashboard fence will not parse
- **THEN** they are told what is wrong and where, and the save goes ahead

#### Scenario: Going back to fix it

- **WHEN** the warning is shown
- **THEN** the person may instead return to editing and correct the fence
