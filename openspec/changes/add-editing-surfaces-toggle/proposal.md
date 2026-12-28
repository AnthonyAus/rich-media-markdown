# Proposal: add-editing-surfaces-toggle

## Why

Edit Mode has exactly one surface, and it is milkdown's rich editor. That is right for prose and
wrong for three ordinary things a person does while writing markdown: repair a codeblock's info
string by hand, work inside a long fence without the editor re-serialising anything above or below
it, and paste markdown whose shape milkdown's grammar will reinterpret — nested lists, tables,
front matter, a span of raw HTML. For each of those the honest surface is the file's own text, and
today there is no way to reach it: **Edit** means milkdown and **View** means nothing is written,
so the person either leaves Edit and edits the file elsewhere, or fights the rich surface into a
shape it will not hold.

The pieces for the second surface already exist and are already trusted. The write path preserves
every byte that was not changed (`src/edit/document.ts`, `src/editor/save-path.ts`), the swap-file
lock belongs to Edit Mode rather than to any one way of editing, and Save is the only door to a
write. What is missing is the surface itself and the control that moves a person between the two
without losing the words they have already typed.

## What Changes

- The command bar gains a **surface toggle**, reachable only in Edit Mode, moving between the
  **Rich Surface** (milkdown, as today) and the **Verbatim Surface** (the document's own text in
  an editable field). Outside Edit Mode it is not on screen: it has nothing to choose between.
- Toggling never loses an edit. The text on screen is the document, and crossing over hands it to
  the other surface: Rich → Verbatim writes back through the existing splice path, so blocks the
  edit did not touch keep their own bytes; Verbatim → Rich parses the text as it stands.
- A save made from the Verbatim Surface writes exactly those bytes. The splice path is not
  consulted, so byte fidelity stops being something to check after the fact and becomes a property
  of where the words were typed.
- No card mounts over a fence in the Verbatim Surface — a fence there is text. Leaving for the
  Rich Surface mounts cards again under the rules already specified.
- Each surface keeps its own session history. Undo does not cross a switch, and the control says
  so plainly rather than promising a merge nobody built.
- Unchanged: the swap-file edit mark is held across a switch, dirty marking, the unsaved-changes
  warning, Abort, reload and the `_note_edit` offer all behave as they do now.
- Not breaking. No tool is added or changed, no configuration key moves, no protocol message
  changes, and no runtime dependency is taken: the Verbatim Surface is our own editable field, not
  Monaco or CodeMirror.

## Capabilities

### New Capabilities

- `editing-surfaces`: Edit Mode's two ways of showing and changing a Document — which surface is
  active, what crossing between them owes the person's words, what each surface may and may not do
  to the document, and how undo, cards and the edit mark relate to them.

### Modified Capabilities

- `document-viewer`: the command bar's "five things and no search" requirement gains the surface
  toggle, which the bar carries while a document is in Edit Mode and drops when it is not — the
  same transient-chrome shape `add-vim-keys` gave the entry bar. Space search stays off the bar.

## Impact

- **Shell** (`src/shell/shell.ts`, `src/ui/viewer.html`): a second surface built and torn down
  beside milkdown's, the toggle button and its label convention, and styling for a full-width
  monospace editing pane. `Mode` stays `"view" | "edit"`; the surface is a separate piece of state
  so Edit Mode keeps its meaning.
- **Editor** (`src/editor/`): a new surface module holding the field, its caret and its history;
  the rich side keeps `spliceSave` and needs no change beyond handing its text over on demand.
- **Vocabulary** (`GLOSSARY.md`): *Editing Surface*, *Rich Surface* and *Verbatim Surface* enter
  the glossary. "Source mode" is refused there as a name for Edit Mode, and `source-editing`
  already names the write path, so the new pair avoids both.
- **Guidance** (`src/skill/guidance.ts`): the "Editing" section gains a line about the two
  surfaces, keeping the rule that published guidance names only things that exist.
- **Tests**: new `test/editing-surfaces.test.ts`; `test/command-bar.test.ts` gains the toggle among
  what the bar holds; round-trip cases join `test/round-trip.test.ts` to prove a switch in both
  directions changes no byte the person did not change.
- **Coordination, not conflict**: `add-vim-keys` puts a keystroke controller over the open
  document. It must learn which surface holds the keyboard before its bindings run over this
  toggle; that work belongs to that change and is named here only so the seam is visible.
