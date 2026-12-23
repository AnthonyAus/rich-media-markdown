# Proposal: add-vim-keys

## Why

A person editing a Space wants vim's hands on the keys: search and replace inside the
document they are reading, movement by motion rather than by mouse, and surrounds — without
leaving the View. Today the command bar has no keyboard layer at all, and the one place search
lives is deliberately elsewhere (the Storage's tools), so nothing serves in-document editing
ergonomics. This adds them, scoped to one document at a time.

The shape was researched before proposing; findings live on `research/vim-key-bindings` at
`docs/research/vim-key-bindings.md`. Its verdict guides this change: build our own keystroke
controller sized to the requested subset, and take no vim engine as a dependency — an engine
would carry semantics nobody asked for across a CodeMirror-shaped interface this editor is not.

## What Changes

- `Meta+/` enters **vim mode** for the current document: a labelled **vim-entry-bar** appears in
  the command bar, takes focus, and accepts keystrokes. `Escape` leaves: the bar disappears and
  focus returns to where it was. Vim mode dies when the document changes.
- **Motions with counts**: line, word and char movement, viewport top/middle/bottom, page and
  half-page up/down, top/end of document (`gg`/`G`), and stepping through heading sections.
- **In-document search** `/` and `?`: regex like vim's magic mode, incremental highlighting,
  `n`/`N` to travel results with wraparound, the counter in the entry bar and prev/next icons on
  the command bar so keys and mouse agree. Invalid patterns are said plainly.
- **Replace within the current document**: `:%s/from/to[/g][c]` — all occurrences with `g`, vim's
  y/n/a/q/l confirm loop with `c` — reporting a count, marking the document dirty, and writing
  only through the existing explicit Save. Mutations exist only in edit mode; in the View those
  commands say to enter Edit first.
- **`:toc`** toggles the table-of-contents panel through the same entry bar — the first command
  of a minimal ex-command parser.
- **Surround editing** after tpope/vim-surround's grammar (`ys{motion}{chars}`, `ds{char}`,
  `cs{old}{new}`) over a wrapper table that means something in markdown: inline marks, links,
  fences, quotes and lists. A surround change that would drop a link's URL is refused and said,
  not done silently.
- Every mutation rides the byte-fidelity save path: untouched blocks keep their bytes, and each
  mutation is one undoable step.
- The **skill documents vim keys with progressive discovery**: the main SKILL.md gains a short
  section pointing down to a new `references/vim.md` carrying the full cheat-sheet and limits.
- The `document-viewer` command-bar requirement is amended: the bar may hold vim-mode-scoped
  controls while active, and still holds no Space search.

Not breaking: no tool is added or changed, no configuration key moves, and no behaviour outside
vim mode alters.

## Capabilities

### New Capabilities

- `vim-keys`: vim-style keyboard control of one open document — entering and leaving vim mode,
  motions, in-document search and replace, the ex command `:toc`, and surround editing, together
  with the guidance the server publishes about them.

### Modified Capabilities

- `document-viewer`: the command bar's "five things and no search" requirement gains the
  vim-mode exception — an entry bar row and result-navigation controls appear while vim mode is
  active and are gone when it is not. Space search stays off the bar, unchanged.

## Impact

- **Interface code** (`src/shell/`): the shell grows the entry bar row, the activation contract
  and focus record/restore; `viewer.html` carries the row's styling; the icon set gains the
  prev/next-match glyphs. A new keystroke module (parser, actions, search, surround) sits beside
  the shell rather than inside milkdown.
- **Editor interaction** (`src/editor/`): mutations route through the preserved-source layout and
  the splice-save path already built; undo must survive a reload introduced by a mutation.
- **Skill** (`src/skill/`): main-skill text gains the pointer; a new reference file joins the
  served files and its digest, so the guidance tests gain a case.
- **No new runtime dependencies.** The bespoke controller is deliberate; `@replit/codemirror-vim-core`
  is rejected as a dependency but its shared vim test suite is named in design.md as a behavioural
  oracle for the subset built here.
- **Host risk, spiked first**: whether a host delivers `Meta+/` to the frame at all. If FreeHand
  swallows the chord, the activation binding is revisited before anything else is built on it.
