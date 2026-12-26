# Design: add-dashboard-canvas

## Context

Every prior change reserved room for a canvas and then refused to describe one: `add-space-and-storage`
notes that a dashboard "will need room in `space` for a canvas", and the map lists the canvas under
"not yet specified". T17 settled it in four rounds of grilling, and the shape that came out is
smaller than the word "dashboard" suggests.

Three things already built decide most of it. The configuration resolves a language to candidates
with a stable order (T03), so a cell naming a language needs no URI of its own. A card shows its
source first and reports five named failures (T07), so a cell inherits a contract rather than
getting a new one. And the write path preserves every byte it was not asked to change (T13), so
moving a cell is a splice and not a re-serialisation.

What T17 removed is as important as what it added: there is no dashboard variant, no focus state and
no monitor adaptation in this version.

## Goals

- A board that is a Document, with the layout in the file and nowhere else.
- Cells built from machinery that exists — mounting, consent, faults, the bus — not from parallel
  machinery beside it.
- A board that survives its own breakage: a bad fence reads as source, a bad cell reads as a fault,
  and the document is never worse for it.

## Non-Goals

- No monitor adaptation, no named alternative layouts, no reflow. "Adaptive" in T17 meant a board
  unreadable on a different display; the answer is that coordinates are grid units, so a display
  changes the pixels and not the file.
- No focus state. Expand is the only enlargement; vim keys and teach mode both name the dashboard as
  a surface that does not exist yet, so a focus concept would be designed for tickets unwritten.
- No editing of content from the canvas: no adding, removing, retitling or typing into a cell.
- No decision about how many frames a board may hold. `codeblock-app-hosting` says a card is torn
  down only when the document goes, and a cap would contradict it; the map's fog stands.

## Decisions

### The fence is the layout, and it is YAML

~~~markdown
```rich-media-dashboard
version: 1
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
~~~
```

| Key | Required | Meaning |
| --- | --- | --- |
| `version` | yes | `1`. An unknown version refuses the fence, naming it. |
| `grid` | no | Columns per row. Defaults to `12`. A unit for writing coordinates, not a boundary. |
| `height` | no | Pixels the canvas takes before it scrolls inside. Defaults to the extent of the cells. |
| `cells` | yes | At least one. |
| `cells[].id` | yes | Unique, `[a-z][a-z0-9-]*`. It is half of the cell's address. |
| `cells[].lang` | app cell | A Codeblock Language the configuration may know. |
| `cells[].app` | no | A candidate's name for that language. Absent means the first. |
| `cells[].doc` | paragraph cell | A path inside the Space, optionally `#section`. |
| `cells[].source` | no | An app cell's input: the path of the Document whose text is handed to the app. |
| `cells[].x`, `y` | yes | Non-negative integers, columns and rows from the canvas's top-left. |
| `cells[].w`, `h` | yes | Integers of at least one, in columns and rows. |

An unknown key is refused with the key and the cell named, because a layout that silently drops a
spelling mistake is a board that is quietly not what its author wrote — the same reasoning as a tool
refusing a stray argument.

`lang` and `doc` are mutually exclusive and one is required: a cell is one thing. `source` belongs
to an app cell and says what it draws — found while building a real board, where a cell naming the
isometric app and nothing to draw would have mounted a blank scene. T14 settled that a mounted app is
told what it was given, and a card hands over its block's own text; a cell's equivalent is a
Document, so the app is handed that file's text and the fence holds only its name.

### Coordinates are grid units, and the canvas grows

A cell at column 14 is not an error; the canvas reaches it and scrolls inside itself. Growth is
downward and rightward only — a negative coordinate is refused, naming the cell — because a board
that grows over its document is a board that eats the prose above it. `height` caps what is *shown*,
not what exists, so a tall cell scrolls inside the canvas exactly as a tall card scrolls inside
itself.

The grid width is a convention for writing coordinates, not a wall. It exists so that two people
hand-editing the same fence count the same way, and a board that outgrows it outgrows it honestly.

### A cell is a codeblock

The address is `<document path>#cell:<id>`. Everything that already keys on a codeblock keeps
working with it: mounting on scroll, the consent grant per server, the five failure states, T08's
absence of a chooser on a single candidate, and the `codeblock` field an event must carry. Making a
cell anonymous instead would have forced a second identity into the bus and a second consent story
beside the first.

### The canvas is read-only as to content, writable as to placement

Dragging lives in Edit Mode and nowhere else: View Mode writes nothing at all, and the Verbatim
Surface shows a fence as text, so its coordinates are typed like any fence's.

**A document holding a board has no rich editor.** This was decided on 2026-12-23 while implementing,
and it is the one place the design met the code rather than the other way round. Entering Edit Mode
replaces the pane with milkdown's editor, and ProseMirror re-renders the DOM it owns: a canvas
appended into a fence's `<pre>` is drawn and then removed, which was checked twice, once with the
draw deferred past the editor's load. Fighting that with a `MutationObserver` would be a canvas
maintained by an observer against the thing that removes it.

So a document holding a dashboard is shown through the rendered Document in Edit Mode — cells that
move, Save on the bar — and its prose is changed through the Verbatim Surface. `Shell.arrange(id, to)`
is the seam a surface calls, so the canvas and anything else that can arrange a cell reach the same
write path. A drop marks the Document dirty and stops there. T11's rule holds — nothing is
written until someone says save — and T04's read-check-write refusal and its honest "not recorded"
apply unchanged to an unwritable Document.

The write is a splice into that fence's body: the parser locates the fence, the body between its
fences is replaced, and every other byte is untouched. Re-serialising the document through the
editor to move a cell would risk exactly the byte damage T13 was filed about, for a change of four
numbers.

Undo is the Rich Surface's session history, so a move is undoable and does not cross a surface
switch — the rule undo already has.

### Failure is named at the level it happened at

| Fault | Scope | Says |
| --- | --- | --- |
| Fence is not readable YAML | whole fence, source shown | the parse error and the line |
| Unknown `version`, duplicate or malformed `id`, a cell over another, a negative coordinate, an unknown key | whole fence, source shown | what is wrong and which cell or key |
| A language with no candidate | that cell | no app is mapped, and the fix |
| A `doc:` the Space refuses | that cell | the refusal and the path |
| Server unreachable, resource unreadable, app errored, app takes no input | that cell | the existing card fault for it |

The split is not tidiness. A fence that will not parse means no cell's placement can be trusted, so
drawing half of it would be drawing a fiction; a cell that parses but names something broken has a
placement we can trust and a thing we cannot fetch.

### Saving warns and does not block

A save over a broken fence names the fault and writes anyway. The alternative — refusing until the
YAML is right — holds a person's unrelated edits hostage to a board they are mid-repair, and the
Verbatim Surface is where the repair happens. The warning is beside the save control, not in place
of it.

## Risks

- **A board is the first place two apps share a canvas.** Consent per server means granting a server
  once draws several cells at once; that is the rule already chosen, and a person should see it is
  the rule rather than discover it.
- **YAML in a fence invites hand-editing**, which is the point, and also invites the collision
  refusals above. They name the cell, so the repair is local.
- **Coordination, not conflict: `add-editing-surfaces-toggle`.** That change says Edit Mode's rich
  surface is milkdown's. A document holding a board is the exception, and it is this change's to
  own: the exception is one sentence in that change's proposal when it is archived, not a second
  rule. Everything else about the two surfaces is untouched, and the Verbatim Surface behaves the
  same over a board as over any document.

## Migration

None. No configuration key moves, no document format changes, and a `rich-media-dashboard` fence in
an existing Space today renders as an unmapped-language codeblock — which is to say, as its source,
which is what this change draws first anyway.

## Open Questions

- What a second named layout would cost, now that the schema has a `version` to hang it on.
- How many frames a board may hold before memory binds. Untouched here on purpose: a cap would
  contradict "a card is torn down only when the document goes".
