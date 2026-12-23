# vim-keys Specification

## Purpose

Vim-style keyboard control of one open document: entering and leaving vim mode through the
command bar's entry line, motions with counts, in-document search and replace, the ex command
`:toc`, and surround editing — together with the guidance the server publishes about them.

## ADDED Requirements

### Requirement: A chord enters vim mode for the current document

The interface SHALL enter vim mode when the activation chord (`Meta+/`) is pressed while a
document is open. On entering, a **vim-entry-bar** SHALL appear in the command bar, labelled
with the mode it is in, SHALL take focus, and SHALL route keystrokes to vim mode. Its label
SHALL echo what it awaits: the mode name when idle, the partial command while a search (`/…`,
`?…`) or ex command (`:…`) or pending surround (`ys`, `ds`, `cs`) is being typed.

#### Scenario: Entering from the View

- **WHEN** a document is open in the View and the activation chord is pressed
- **THEN** the vim-entry-bar is shown in the command bar, focused, labelled with the mode
- **AND** keystrokes reach vim mode rather than the browser

#### Scenario: Entering from Edit

- **WHEN** the document is open in edit mode and the activation chord is pressed
- **THEN** the vim-entry-bar appears above the format bar and takes the keyboard
- **AND** the editor's caret stays where it was

### Requirement: Escape leaves vim mode and returns focus

The interface SHALL leave vim mode when `Escape` is pressed: the vim-entry-bar SHALL disappear
and focus SHALL return to the element that had it before vim mode was entered. If that element
no longer exists, focus SHALL fall back to the mode button and the exit SHALL still happen.

#### Scenario: Leaving as it came

- **WHEN** vim mode is active and `Escape` is pressed
- **THEN** the vim-entry-bar is removed
- **AND** the element focused before entering has focus again

#### Scenario: The place it came from is gone

- **WHEN** vim mode is left and the previously focused element has since been torn down
- **THEN** focus lands on the mode button rather than nowhere
- **AND** vim mode is off either way

### Requirement: Vim mode belongs to one document

Vim mode SHALL be scoped to the document it was entered on. Opening another document, following
a link, or moving back or forward SHALL leave vim mode and remove the vim-entry-bar.

#### Scenario: Navigation ends the mode

- **WHEN** vim mode is active and the person follows a link to another document
- **THEN** vim mode is off and the vim-entry-bar is gone in the new document

### Requirement: Motions move the caret and the viewport

In vim mode the interface SHALL honour vim motions over the document's text: character
(`h j k l`), word (`w b e`) and line (`0 $`) movement, viewport top/middle/bottom (`H M L`),
page and half-page down and up (`Ctrl-F Ctrl-B Ctrl-D Ctrl-U`), and top and end of document
(`gg G`, with `{count}gg` and `{count}G`). Motions SHALL work in both the View and edit mode,
scrolling the document pane, and a leading count SHALL repeat a motion.

#### Scenario: A counted motion

- **WHEN** `10j` is typed in vim mode
- **THEN** the caret moves down ten lines

#### Scenario: To the end and back

- **WHEN** `G` is typed, then `gg`
- **THEN** the viewport is at the document's end, then at its top

### Requirement: Sections are stepped through

The interface SHALL map `]]` to the next heading section and `[[` to the previous one, walking
the document's headings — the same list the table of contents is built from. Stepping SHALL stop
at the first or last section rather than wrapping.

#### Scenario: Down a section

- **WHEN** `]]` is typed from inside a section
- **THEN** the caret and viewport move to the start of the next heading

#### Scenario: Past the last section

- **WHEN** `]]` is typed while already in the last section
- **THEN** nothing moves, and the entry bar says there is no next section

### Requirement: Search finds matches in the current document

The interface SHALL search the current document with `/` forward and `?` backward. A query is a
regular expression in vim's magic mode by default; an invalid pattern SHALL be said plainly and
leave the previous search intact. Matches SHALL be highlighted while the query is typed and
after it is committed, and held as ordered ranges. An empty query SHALL cancel without error.

#### Scenario: Matches light up as the pattern is typed

- **WHEN** `/sea` is typed
- **THEN** every match of `sea` in the document is highlighted before the query is committed

#### Scenario: A broken pattern

- **WHEN** `/[unclosed` is committed
- **THEN** the entry bar says the pattern is invalid
- **AND** the last good search's highlights and position remain

### Requirement: Results are travelled by key and by icon

With matches held, `n` and `N` SHALL move to the next and previous result, wrapping at either
end. The vim-entry-bar SHALL show the position (`3/17`) while travelling, and the command bar
SHALL show previous and next result icons — reachable by pointer as well as key — for as long as
vim mode is active.

#### Scenario: Key travel wraps

- **WHEN** `N` is pressed on the first result
- **THEN** the caret lands on the last result

#### Scenario: Icons agree with keys

- **WHEN** the next-result icon is pressed
- **THEN** the same move `n` would make has happened, and the counter has advanced

### Requirement: Replace works within the current document

The interface SHALL replace matches of a pattern in the current document through
`:%s/from/to/flags`: every match with `g`, the first match per line without it, and vim's
confirm loop (`y n a q l`) with `c`. Replacement SHALL report the count made. Replacing SHALL
mark the document dirty and SHALL write nothing until the person saves. Outside edit mode these
commands SHALL be refused with an explanation that edit mode comes first — never silently.

#### Scenario: Replace all

- **WHEN** `:%s/cat/dog/g` is committed in edit mode
- **THEN** every match has been replaced, the count is reported, and the document is dirty
- **AND** the file on disk is unchanged until Save is pressed

#### Scenario: Declining the rest

- **WHEN** a confirming replacement is answered `q`
- **THEN** replacements already confirmed stand, and the rest are left alone

#### Scenario: Refused outside edit mode

- **WHEN** `:%s/cat/dog/g` is committed in the View
- **THEN** the entry bar says mutations need edit mode, and nothing has changed

### Requirement: :toc shows and hides the contents

The vim-entry-bar SHALL accept `:` commands, and `:toc` SHALL toggle the table-of-contents
panel. An unknown command SHALL be refused plainly; the v1 parser knows `toc` and nothing else.

#### Scenario: The contents answer

- **WHEN** `:toc` is committed
- **THEN** the table-of-contents panel toggles, whether it was open or shut

#### Scenario: An unknown command

- **WHEN** `:wq` is committed
- **THEN** the entry bar says the command is not known, and nothing else happens

### Requirement: Surrounds add, delete and change pairs

The interface SHALL implement the surround grammar over the text a motion covers:
`ys{motion}{chars}` adds a pair, `ds{char}` deletes the pair around the caret, and
`cs{old}{new}` changes one pair for another, with the line-wise form `yss` and visual selection
where a selection is wanted. Changing the surround of a link to a non-link wrapper SHALL be
refused with an explanation rather than dropping the target.

#### Scenario: Adding around a word

- **WHEN** `ysiw*` is typed with the caret on a word
- **THEN** that word is wrapped in `*` pairs and reads as emphasis

#### Scenario: Deleting a pair

- **WHEN** `ds"` is typed inside a quoted phrase
- **THEN** the quote characters are gone and the words stand

#### Scenario: A link keeps its target or is refused

- **WHEN** `cs[(**` is asked of a markdown link
- **THEN** the link is left intact and the entry bar says why

### Requirement: Surround wrappers mean what they mean in markdown

The wrappers a surround can use SHALL be the pairs markdown gives meaning to: inline marks
(`` ` ``, `*`, `**`, `~~`), links (`[]()`), fenced code, quotes and lists. Spacing variants
(`{` beside `{ `) SHALL follow vim-surround's table.

#### Scenario: A fence wraps the block

- **WHEN** `yss` followed by a fence character is typed on a paragraph
- **THEN** the paragraph stands between fence lines and renders as code

#### Scenario: Variants keep their spacing

- **WHEN** a brace variant differing only in spacing is chosen
- **THEN** the pair lands spaced or unspaced exactly as vim-surround's table prescribes

### Requirement: Mutations keep the file's own bytes and one undo step

A replacement or surround SHALL leave every block of the document it did not touch byte for byte
as it was stored — line endings, fences and indentation included — because mutations ride the
same save path a person's edit rides. Each mutation SHALL be a single undoable step: one undo
SHALL restore the text exactly as it was before the mutation.

#### Scenario: Untouched blocks do not move

- **WHEN** a replacement changes one paragraph of a document with CRLF line endings and fenced
  code blocks
- **THEN** saving writes the edited paragraph changed and every other byte as it was

#### Scenario: One undo, whole mutation

- **WHEN** `:%s/cat/dog/g` has run and a single undo follows
- **THEN** every replaced occurrence is back and nothing else moved

### Requirement: The skill teaches vim keys progressively

The server's skill SHALL document vim keys in two steps: the main SKILL.md carries a short
section stating what the activation chord does, what leaves vim mode, and where the detail
lives; a reference file behind it carries the full cheat-sheet — motions, search and replace,
`:toc`, surrounds — including the limits (mutations only in edit mode, one document at a time).
The reference SHALL be listed in the skill's manifest, and the guidance SHALL name only files
and commands that exist.

#### Scenario: A client discovers the detail

- **WHEN** a client lists or reads the skill
- **THEN** SKILL.md's vim section names the reference file, and the reference is served with its
  digest and size in the manifest

#### Scenario: The cheat-sheet says its limits

- **WHEN** the vim reference is read
- **THEN** it states that mutations need edit mode and that search covers the current document
