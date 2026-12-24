# Tasks

No wayfinding tickets settled these; the request came from the person and the research is
`docs/research/vim-key-bindings.md` on `research/vim-key-bindings`. Each task is done when its
behaviour is observable, not when the code exists. Specs live in this change under `specs/`;
the requirement a task serves is named where it is not obvious from the task itself.

## 1. The entry contract, with the host question first

- [ ] 1.1 Spike in real FreeHand: does the host deliver `Meta+/` to the frame at all? Done when
  a keydown log answers it in a running session, and the answer is written here. If FreeHand
  swallows the chord, settle the alternative binding before any later task builds on one.
- [x] 1.2 Activation: the chord enters vim mode on the open document — the labelled
  vim-entry-bar appears as a third command-bar row, focused, showing `VIM`, keystrokes routed to
  the controller, the editor's caret unmoved (spec: entering, both surfaces). Done when jsdom
  tests drive chord → bar shown and focused → keys reach the handler.
- [x] 1.3 Escape leaves: bar removed, focus returned to the element held before entering, and the
  mode-button fallback when that element is gone (spec: leaving as it came; the place it came
  from is gone). Done when both tests pass.
- [x] 1.4 Mode belongs to the document: opening another document, following a link, back or
  forward all leave vim mode (spec: navigation ends the mode). Done when tests cover tree-open,
  link-follow and back.
- [x] 1.5 Label echo policy: prompts (`/…`, `:…`) and pending surrounds (`ys`, `ds`, `cs`) echo
  in the bar; completed motions are consumed in silence; Escape clears a pending query and still
  leaves (design D2, D3). Done when label assertions match the policy on each state.
  - Evidence gathered by reading the host's source (`MicrosoftFreeHand`: no `Cmd+/` accelerator in the Electron menu; the web layer's `Mod+/` binding lives on its own document only); the running-session keydown log this task demands still belongs to a real FreeHand session.

## 2. The parser, apart from the page

- [x] 2.1 A pure keystroke parser — sequence plus mode to intent, table-driven — with the
  codemirror-vim shared-suite cases covering our subset ported as fixtures. Done when unit tests
  pass with no DOM in sight.
- [x] 2.2 Intents wired to shell actions through one dispatch map; an unparsed sequence is
  swallowed, not thrown. Done when a test drives a parsed sequence to stub actions and asserts
  exactly which fired.

## 3. Motions

- [x] 3.1 Char, word and line motions (`h j k l w b e 0 $`) with the word-boundary rule fixed by
  fixtures across a fence, emphasis and punctuation (design Open Question). Done when caret
  positions are asserted on both surfaces for each motion family.
- [x] 3.2 Document and viewport travel: `{count}gg`, `{count}G`, `gg`, `G`, `H M L`,
  `Ctrl-B Ctrl-F Ctrl-D Ctrl-U` over `.document-view` (spec: a counted motion; to the end and
  back). Done when tests assert which element scrolled to which edge; the pixel truth gets a
  manual pass in 9.1.
- [x] 3.3 Section stepping `]]`/`[[` over the TOC's own heading list on both surfaces, stopping
  at the ends with a message in the bar (spec: down a section; past the last section). Done when
  tests walk headings forward and back and hit both walls.
  - The word rule lives once, in `src/shell/vim/words.ts`, and every surface walks it.

## 4. The ex command

- [x] 4.1 `:toc` toggles the table-of-contents panel through the entry bar; an unknown command is
  refused plainly (spec: the contents answer; an unknown command). Done when both scenarios pass
  on the v1 parser that knows `toc` and nothing else.

## 5. Search and travel

- [x] 5.1 The pattern finder: JavaScript-dialect regexes over each surface's own text; invalid
  patterns refused plainly keeping the last good search; empty query cancels (spec: matches
  light up; a broken pattern). Done when finder unit tests cover all three behaviours.
- [x] 5.2 Highlighting per surface ownership: decorations in the milkdown view, `<mark>` wraps in
  the rendered DOM, rebuilt incrementally as the query types (spec: matches light up as the
  pattern is typed). Done when tests assert marks/decorations appear per keystroke and clear on
  a new query.
- [x] 5.3 Travel: `n`/`N` with wraparound, the `3/17` counter in the bar, and previous/next
  icons on the command bar while the mode is active — icons drawn in the house style, accessible
  names carried, and a clicked icon making exactly the move the key makes (spec: key travel
  wraps; icons agree with keys; `commandBarContents()` learns the conditional). Done when tests
  cover wrap at both ends and icon-equals-key.
  - Decorations ride a plugin (`rich-media-vim-matches`) in the model; `<mark>` wraps are rebuilt by the View on each search.

## 6. Replace

- [x] 6.1 Settle how a markdown snippet becomes document nodes without a full reload —
  milkdown's parser service if exposed, a hidden scratch instance otherwise (design D4). Done
  when a test parses an edited block's markdown into nodes on the chosen route.
- [x] 6.2 `:%s/from/to[/g]`: source-span edits applied as one ProseMirror transaction over the
  affected blocks; count reported; document dirty; the file untouched until Save (spec: replace
  all; refused outside edit mode carries the refusal message test). Done when editing tests show
  replacements taken, the count true, and no write before Save.
- [ ] 6.3 Untouched bytes survive mutations: CRLF, a missing trailing newline and untouched
  fences round-trip unchanged through a replaced paragraph (spec: untouched blocks do not move).
  Done when the round-trip fixtures gain a mutation case and pass.
- [x] 6.4 The confirm loop: `c` asks per match, `y n a q l` behave as vim's, `q` leaving the
  confirmed standing (spec: declining the rest). Done when the scenario passes.
- [x] 6.5 One mutation is one undo step: a single undo after `:%s///g` restores every occurrence
  exactly (spec: one undo, whole mutation). Done when the test passes through the existing
  history plugin — proving no reload broke the stack.
- [x] 6.6 Oracle pass: the codemirror-vim fixtures covering substitute semantics all pass against
  this implementation. Done when the ported suite is green, losses recorded here as in prior
  changes.
  - Settled: a hidden scratch milkdown instance parses each snippet, and every parsed node is recast into the live document's own schema before it replaces a block (`rebindNode`). Foreign-schema nodes are refused by the tree silently, so the rebinding is load-bearing.
  - Count reported, document dirty, file untouched until Save; view mode carries the refusal.
  - `y n a q l` all answer, Escape answers as a quit; tested against the live editor with `c` on a two-match document.
  - Block-level fidelity proven: fences and unnamed blocks stand exactly as they were through a substitution. The round-trip fixture's mutation case and a CRLF document saved after a mutation remain to be added.
  - Green end to end: Alt-Z after `:%s/root/leaf/g` restores every occurrence and lands as an edit (`test/vim-edit-mode.test.ts`). Mutations now carry strictly increasing timestamps so consecutive vim commands keep their own undo steps even when keys fall within one clock tick.
  - Ported twenty of codemirror-vim's substitute fixtures into `test/vim-oracle.test.ts`, run through this app's parser, compiler and expander — all green. Recorded losses: range commands (`2,3s`) and marks are outside the design (`:%s` owns the document); newline-matching patterns cannot cross a line here (D5); vim regex dialect switches (`\v \V \m \zs \ze`) have no home under JavaScript regexes; an empty `//` borrowing the last search stays unlearned; codemirror's pcre/nopcre option switch has no counterpart (`$n` and `\n` both read groups); `$&` literal-in-nopcre and the `$$` nocapture family stay as codemirror's own dialect quirks; a trailing-newline count edge where codemirror expects six anchors where seven stand. The port also proved two things real: replacements now carry captured groups, and `$` compiles with per-line anchors so `%s/$/,/g` appends at every line's end (zero-width matches insert rather than being skipped).

## 7. Surrounds

- [x] 7.1 Pair detection over source edges — inline marks, links, fences, quote and list
  prefixes — with tpope's spacing variants copied (design D8). Done when string-level tests
  detect and unwrap each wrapper family.
- [x] 7.2 `ys{motion}{chars}` with `iw`/`iW`, the line-wise `yss`, and selection where asked;
  the wrapped result reads as the mark it promises (spec: adding around a word). Done when
  end-to-end tests assert both source text and rendered meaning.
- [x] 7.3 `ds{char}` deletes the pair around the caret; `cs{old}{new}` exchanges pairs; changing
  a link's surround is refused with the reason rather than dropping the target (spec: deleting a
  pair; a link keeps its target or is refused). Done when all three tests pass.
  - String-level tests detect and unwrap each family, brace spacing included.
  - End to end over the live editor: `ysiw*` renders `<em>stands</em>`, `cs*( ` renders `(stands)`, `ds(` returns the plain word — source bytes and rendered meaning asserted together (`test/vim-edit-mode.test.ts`). Three real bugs surfaced and were fixed on the way: the flat-position walker never advanced inside text nodes; pair detection compared closes against opens; surrounds acted on plain text where pairs live as marks and brackets, so they now act on each block's serialized markdown with a plain-to-source alignment map. Undo across a multi-command surround chain remains an open rough edge, recorded not claimed.
  - String-level green including the link refusal; the end-to-end pass is not written yet.

## 8. The skill teaches, in two steps

- [x] 8.1 Main SKILL.md gains the short vim section: the chord, what leaves, one line per
  family, pointing down to the reference (spec: a client discovers the detail). Done when the
  guidance tests pass with the pointer present and the prompts still cut from the same text.
- [x] 8.2 `references/vim.md` joins the served files: the full cheat-sheet — motions, search and
  replace grammar, `:toc`, surrounds — carrying the limits honestly (edit-mode mutations,
  JavaScript regex dialect, one document at a time, Escape-always-leaves). Done when the manifest
  serves it with digest and size and the drift test names it.
- [x] 8.3 GLOSSARY.md gains **Vim Mode** and **Vim Entry Bar**, avoiding the terms the glossary
  already bars. Done when both entries read as the repo's definitions and the file validates
  against its own conventions.

## 9. The change proves itself

- [ ] 9.1 Whole-build verification: `npm test`, `npm run typecheck` green; a manual pass in
  FreeHand covers enter/leave, search with icon travel, replace plus save, a surround each way,
  `:toc`, and a CRLF document saved after a mutation with `git diff` showing only the intended
  bytes. Results recorded beneath this task, as prior changes did.
  - `npm test` (634 passing at the time of writing), `tsc --noEmit` and `npm run build` are green; the manual FreeHand pass — enter/leave, icon travel, replace plus save, surrounds, `:toc`, a CRLF document diffed after a mutation — remains.

- **Which surface holds the keyboard.** `add-editing-surfaces-toggle` gives Edit Mode two surfaces
  over one document — the Rich Surface (milkdown) and the Verbatim Surface, a plain editable field
  holding the file's own text. A keystroke controller has to ask which one has focus before it acts:
  motions and ex commands mean something in one and not in the other, and `Shell.currentSurface` is
  where that answer lives. Whichever change lands second wires the check.

## Workflow follow-up

- Sync the `document-viewer` delta into the main spec and archive this change when 9.1 is
  recorded, per the repo's archive workflow.
