# Design

## Context

See proposal.md — Why. What shapes the approach:

- `Mode` is `"view" | "edit"` in two places (`src/edit/document.ts`, `src/shell/shell.ts`) and every
  safety rule hangs off it: a change is only writable in Edit Mode, the swap-file mark is taken on
  entering it, and the unsaved-changes warning fires when it is left.
- The rich surface is milkdown (`src/editor/edit.ts`). Its text is never asked for directly:
  `save()` runs `spliceSave`, which writes the file's own bytes for every block the edit did not
  touch and serialises only the blocks that changed (`src/editor/save-path.ts`).
- The editor is built when Edit is asked for and torn down when View is, precisely so that no second
  opinion about what the document looks like sits underneath the one being shown.
- Saving asks the shell's active editor for text (`saveCurrent` → `editorText()`), then hands it to
  `deps.save(path, text, expected)` — the read-check-write with the fingerprint captured at read.
- Cards are built from rendered DOM (`.card` wrappers the mounter finds), so mounting is a property
  of the rendered surface, not of the document.
- `add-vim-keys` is an active, unbuilt change that puts a keystroke controller over the open
  document. This change creates a second place the keyboard can be.

## Goals / Non-Goals

**Goals:**

- One piece of surface state, owned by the shell, that no safety rule has to know about.
- A hand-off between surfaces that is provably byte-neutral when nothing was edited.
- The seams named so `add-vim-keys` and a future highlighting pass have somewhere to attach.

**Non-Goals:**

- Syntax highlighting, minimaps, line numbers or linting in the verbatim surface.
- Any change to the write path, the fingerprint rule, the swap-file lock or the tools.
- Carrying a live document between surfaces: both surfaces read one text, neither mirrors the other
  while it is off screen.

## Decisions

### 1. The surface is state beside `Mode`, not a third mode

`Surface = "rich" | "verbatim"` lives in the shell (and in `src/edit/document.ts` only if the write
path ever needs to know, which v1 does not). `Mode` stays two-valued.

*Why:* Edit Mode means "the position where a change may be written" — the glossary's definition and
the whole of `source-editing`. Making it three-valued would push a rendering question into every
place that asks "may this be saved?" and would leave `"raw"` a mode with no way out except another
mode. Alternatives: widen `Mode` (rejected as above); store the surface on the editor object
(rejected — the editor does not exist while the verbatim surface is showing).

### 2. The text has one owner and two views of it

`Shell.text` stays the document. Each surface holds its own representation and receives the text at
the moment it is chosen:

- **rich → verbatim**: the shell asks the rich surface for the text a save would write, and shows
  that. It does *not* ask milkdown for a full serialisation.
- **verbatim → rich**: `editor.load(text)` re-parses, and the preserved-source layout is recomputed
  from the new text, so a later save splices against the text now on screen rather than a stale one.

*Alternatives:* keep milkdown mounted and hidden behind the field, reconciling continuously —
rejected, it buys nothing observable, costs a permanent reconciliation, and reproduces the problem
the current teardown exists to avoid. Share one mutable string with both surfaces — rejected, the
rich surface cannot own a string; it owns a document tree.

### 3. A crossing with nothing edited does not run the splice

`spliceSave` joins blocks with a blank line and ends a document with a newline. A document with no
trailing newline, or with unusual gaps between blocks, would therefore come out of a crossing
*different from itself* even with no edit made — a switch that quietly rewrote the file. So: when
the rich surface reports no change since it was loaded, the verbatim surface shows `Shell.text`
exactly; otherwise it shows the splice. Byte equality on a no-op crossing becomes a test.

### 4. The verbatim surface is our own field, and takes no dependency

A monospace editable area sized to the pane, styled from `viewer.html` like the rest of the chrome.
Not Monaco, not CodeMirror.

*Why:* the surface's v1 job is to show the file's bytes and let them be typed into, and the house
rule set by `add-vim-keys` is that an engine carrying semantics nobody asked for is refused.
Highlighting, if it is ever wanted, arrives as its own change against the seam in decision 5.

### 5. Two histories, one per surface, both dropped with edit mode

The shell holds a stack of previous texts for each surface, pushed as the person types and popped by
undo. Each stack dies when Edit Mode ends, which is what "undo does not survive a reload" already
means in `source-editing`. Undo in a surface never reaches into the other's stack, and a surface
with an empty stack says so rather than doing nothing.

*Alternative:* one history over the text — impossible to do honestly, because the rich surface's undo
is ProseMirror's transaction history over a tree, not over strings, and merging the two would mean
replaying transactions the other surface never saw.

### 6. Cards go with the surface; grants do not

No `.card` wrapper is built while the verbatim surface shows, so the mounter sees nothing to mount.
Returning to the rich surface rebuilds them through the existing render-and-mount path, with lazy
mounting on scroll as it works today. Crossing does not add an `_unmount_codeblock_app` call and does
not double up a grant: a frame's grant belongs to the document and the mount, not to the surface
showing it.

### 7. Comments belong to the rendered surface

Comment placement points at rendered nodes. While the verbatim surface shows, arming it says plainly
that a comment needs the rendered surface and arms nothing; crossing to the rich surface turns
placement back on. Comment threads already on the document are untouched by a crossing.

### 8. Caret and place are remembered per surface, not mapped across

Each surface restores the caret offset and scroll it last had for this document within the session,
defaulting to the start. Mapping a caret between a ProseMirror position and a character offset is
work this change does not need, and a mapping that is nearly right is worse than an honest reset.

### 9. Label, icon and shape of the control

Named for what a click will do, the convention the mode and comment buttons already follow:
"Show the document's own text" while rich is showing, "Show the document rendered" while verbatim
shows. One icon pair added to `src/shell/icons.ts`; a `data-surface` attribute on the bar and the
button so styling and tests can see which is active, matching `data-mode`. Shown only in Edit Mode,
in the same row, beside Save and Abort.

## Risks / Trade-offs

- **A crossing looks free and is not** → decision 3 removes the no-op case; `test/round-trip.test.ts`
  gains a case asserting byte equality across both crossings on a CRLF document with no trailing
  newline, and a case where an edit was made before crossing.
- **Two undo histories feel broken to someone who expects one** → the limit is stated on the control
  rather than discovered, and the spec makes silence a failure.
- **Tearing cards down on every crossing chatters the previews origin** → grants are neither released
  nor duplicated, and lazy mounting already defers the work; a document holding several cards is the
  measurement to make by hand before calling it done.
- **`add-vim-keys` bindings fire inside the new surface** → the controller must ask which surface has
  the keyboard before it acts. Neither change is built yet, so whoever lands second wires the check;
  recorded here so the seam is not invisible to either.
- **A very large document in a plain field** → a textarea handles megabytes; virtualisation is named
  in the map as a cost-at-scale question and stays there.
- **An editable area is not a byte-preserving buffer** → decision 10: endings are remembered and
  put back, and a document mixing them is told plainly rather than quietly rewritten.
- **The vocabulary** — *Verbatim Surface* is chosen because "source mode" is refused as a name for
  Edit Mode in `GLOSSARY.md` and `source-editing` already names the write path. If the person prefers
  another word, the specs and glossary follow it; nothing structural depends on it.

## Migration Plan

Additive and reversible: remove the control and the field, and Edit Mode is exactly what it is today.
No file, configuration or protocol change, so nothing to migrate and no rollout window. Landing it
before `add-vim-keys` is preferable only because the keystroke check is then written once against a
surface that exists.

### 10. What the field does to a document's line endings

An editable area folds `\r\n` into `\n` as a matter of course — every browser does it — so the
surface remembers how the document wrote its lines and puts them back on the way out. A document
that mixes both cannot be put back, because nothing remembers which line was which, and it is told
so when it is opened here rather than at the moment of saving.

*Alternative:* render the text outside an editable area and keep a caret of our own — rejected, it
rebuilds an editor to avoid one rule of the platform we are already using everywhere else.

### 11. Cards belong to the rendered document, on both surfaces

Fences stay source while a document is being edited, whichever surface is showing: milkdown renders
them as a `pre`, the verbatim surface as text, and neither builds the `.card` the mounter looks for.
Answered by decision rather than discovered late — the first draft of the spec promised cards
re-mounting on the rich surface, which edit mode has never done.

## Open Questions

- Whether the toggle earns a keyboard chord, and which one, given `add-vim-keys` reserves `Meta+/`
  and the ex commands. Deferred: the specs say nothing about how the choice is caused beyond "chosen
  from the command bar".
- Whether syntax highlighting is wanted often enough to be its own change. Deferred: it is a layer
  over the field, not a change to it.
- Whether a document's surface should be remembered past the session, which would mean a config key
  and a Space-side default. Deferred, and deliberately excluded here so the v1 answer stays in
  session.
