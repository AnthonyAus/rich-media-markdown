# Design

## Context

Motivation is in proposal.md. What shapes the approach, from the code as it stands:

- The command bar (`src/shell/shell.ts`) already stacks a second, mode-scoped row (`.format-bar`,
  edit mode only) under its controls. A vim row is the same pattern again, and `viewer.html`
  already carries the CSS discipline for rows that must actually hide.
- Editing is a milkdown session created on entering Edit and torn down on leaving
  (`src/editor/edit.ts`). It keeps a `BlockLayout` — the file's text plus every top-level
  block's span — and `spliceSave` (`src/editor/save-path.ts`) writes untouched blocks back as
  their original bytes, comparing what a block *says*, not node identity. Undo is ProseMirror's
  `prosemirror-history` plugin (`src/editor/history.ts`), bound to Alt/Ctrl-Z.
- The View renders through `src/shell/renderer.ts`, which collects headings into
  `RenderedDocument.headings` — the same list the TOC panel shows.
- No keyboard layer exists today except menu-Escape and undo; Cmd chords are free. Whether a
  host delivers `Meta+/` to the frame is unverified — MAP's FreeHand lessons say verify in the
  real host, not in a fixture.
- The skill is a directory of files with digests computed from served bytes
  (`src/skill/files.ts`); guidance tests assert that named files exist.
- Research: `docs/research/vim-key-bindings.md` on `research/vim-key-bindings`. Its option
  survey (engines, bridges, precedents) is not repeated here.

## Goals / Non-Goals

**Goals:**

- The requested subset — enter/exit contract, motions with counts, heading stepping, in-document
  search and replace with key-and-icon travel, `:toc`, surrounds — with vim's muscle memory
  intact where the subset overlaps it.
- Mutations that keep the byte-fidelity promise and one undo step each.
- A keystroke parser that is testable without a DOM, because parsing and acting are different
  concerns and only one of them needs a browser.

**Non-Goals:**

- Insert mode, macros, registers, marks, jump lists, operators beyond replace and surround.
- Cross-document or Space-wide search — that stays the Storage's tools, per MAP.
- The dashboard variant, narrow layouts, remappable keys, and any configuration surface: vim
  mode has no settings in v1.
- Characterwise/linewise visual selection as an editing mode in itself; selections appear only
  where a surround asks for one.

## Decisions

### D1 — Own keystroke controller; no vim engine dependency

`@replit/codemirror-vim-core` targets a CodeMirror-5-style interface; adopting it means a CM5↔
ProseMirror bridge carrying registers, macros and insert mode nobody asked for, plus a licence
check before anything else. What we take instead: its shared vim test suite as a behavioural
oracle for the subset built here — pick cases covering our motions, search and surround and port
them as fixtures. Alternative considered: full engine behind an adapter — rejected on surface
area and fidelity ignorance, per the research verdict.

### D2 — The entry bar owns the keyboard; one router feeds a pure parser

While vim mode is active, a window-level `keydown` listener routes every key to the controller
before the editor sees it; the vim-entry-bar is a focused, read-only display line in a third
command-bar row echoing prompt state (`VIM`, `/query`, `:cmd`, pending `ys`/`ds`/`cs`) and the
travel counter. Echo policy: prompts and counts echo, completed motions are consumed in silence,
as vim's own command line behaves. Keys parsed by a table-driven, pure module (sequence + mode →
intent), mirroring codemirror-vim's input-state machinery minus its CodeMirror bindings; the
shell maps intents to actions. Activation is `Meta+/`; **first task spikes whether FreeHand
delivers the chord to the frame** — if it swallows it, the binding is revisited before anything
is built on it (the entry contract above is binding-agnostic).

### D3 — Escape is one key out, diverging from vim on purpose

Vanilla vim cancels a partial command with the first Escape and leaves on a second. This spec
makes Escape always leave vim mode, clearing any pending query or command. One key out is a
contract a person can trust mid-confusion; the divergence is written into the skill reference so
nobody discovers it by accident.

### D4 — Mutations are per-block transactions built from source edits

A replace or surround computes the affected block spans from the `BlockLayout`, applies plain
text edits to those spans' source strings, re-parses the edited blocks' markdown into document
nodes, and applies the result as a **single ProseMirror transaction spanning the affected
blocks**. Rationale: untouched blocks stay literally identical in the model, so `spliceSave`'s
said-comparison keeps writing their original bytes; the transaction passes through
`prosemirror-history`, so one mutation is one undo step for free — the alternatives both lose
something. Rejected: raw character surgery (`tr.insertText` is not reparsed markdown; `**`
becomes asterisks, deletions strand markers) and full `setMarkdown` reloads (the history stack
dies with the session, and reload cost lands on every keystroke-sized operation). The one
mechanism left open: how a markdown snippet becomes nodes without a full parse — milkdown's
parser service if it exposes one, a hidden scratch instance otherwise. That choice changes no
spec and no task shape, so it belongs to the first mutation task, not to this document.

### D5 — Search highlights differ by surface because DOM ownership differs

In edit mode the view owns its DOM, so matches are ProseMirror decorations (a `DecorationSet`
plugin state); hand-wrapping `<mark>` elements there would desync from the model. In the View we
own the rendered DOM, so matches are `<mark>` wraps rebuilt per committed query, and travel is
scroll-into-view over stored ranges. Both surfaces extract text independently (editor:
`textBetween` over block ranges; View: text nodes of `.document-view`) and produce the same
observable: ordered ranges, a counter, `n`/`N` with wraparound. Patterns are JavaScript regular
expressions in vim-magic spirit; the reference file will say plainly that the dialect is
JavaScript's, because pretending otherwise is the drift this repo keeps getting burned by.

### D6 — Heading stepping keys are `]]` and `[[`

Vim core has no heading motion, so the keys are ours to choose. `]]`/`[[` read as "next/previous
structural thing" to anyone arriving from other markdown tooling, cannot collide with a motion in
our subset, and walk the same heading list the TOC uses (View: `RenderedDocument.headings`;
edit: heading nodes in order). Stepping stops at the ends with a message in the bar rather than
wrapping — wrapping sections would read as a bug faster than as a feature. Alternatives noted in
research: `[h`/`]h`, org-mode's `C-c n/p`.

### D7 — The mode matrix follows the write rule

Navigation, search, travel and `:toc` work in both surfaces. Replace and surround exist only in
edit mode; committed elsewhere they are refused with a reason in the entry bar. This is the
repo's own rule — nothing writes outside edit mode — extended rather than bent. Vim mode is
scoped to its document and dies on navigation, teardown, or mode switching that removes the
element focus would return to (D2's fallback covers the focus half).

### D8 — Surrounds detect pairs in source, protect links, copy tpope's tables

Detection parses the source edges around the covered range (inline marks, link syntax, fence
open/close lines, quote and list prefixes); wrapping and unwrapping are edits to those edges, so
the same D4 transaction carries them. Spacing variants follow vim-surround's table verbatim so
muscle memory transfers. One deliberate departure: changing a link's surround to a non-link
wrapper drops its URL silently in tpope-land; here it is refused with an explanation, because
losing a target is data loss and this build refuses data loss.

### D9 — Furniture: two icons, one row, and glossary words

The icon set gains previous/next-result glyphs drawn in the house style (accessible name on the
control, `aria-hidden` glyph). The command-bar contents list grows the vim controls only while
the mode is active — `commandBarContents()` and its test learn the conditional. GLOSSARY.md gains
**Vim Mode** and **Vim Entry Bar** on merge of this change, per the domain-modeling habit.

### D10 — The skill teaches in two steps

Main SKILL.md gains ~10 lines: what the chord does, what leaves, one line per family, pointing
down. `references/vim.md` joins `skillFiles()` with the full cheat-sheet and limits (edit-mode
mutations, JavaScript regex dialect, one document, Escape divergence). Digests and sizes come
free from the existing manifest builder; the guidance-drift tests gain the new filename so a
rename cannot strand a pointer.

## Risks / Trade-offs

- [Host swallows `Meta+/` before the iframe sees it] → Spike in task one, in real FreeHand,
  before any other task depends on the chord; the entry contract is chord-agnostic so a
  different binding slots in without redesign.
- [JS regex dialect surprises vim hands] → Say so in the reference file; invalid patterns are
  refused plainly and keep the last good search, so a wrong guess costs a message, not state.
- [Caret lands somewhere odd after a mutation shifts its block] → Recompute the caret from the
  edited block's offsets after each transaction; pin with tests that mutate and re-read position.
- [jsdom reports zero-height viewports, so page/H/M/L look broken in tests] → Tests assert the
  scroll intent (which element, which edge), not pixels; pixel truth is a manual pass in FreeHand.
- [Per-block re-parse is slower than character ops on huge documents] → Accepted for v1: the
  operation count is human-scale; measure before optimising, and D4's transaction shape leaves
  room to widen later.
- [Escape-always-leaves breaks vim second-thought flows] → Deliberate (D3); documented in the
  skill so it reads as a decision, not a defect.

## Migration Plan

Additive only: no tool, configuration key or stored byte changes, so rollback is removing the
mode's wiring — nothing to unwind in a Space. Deploy is the usual build; the FreeHand spike rides
alongside it.

## Open Questions

- Whether highlights persist after a committed query until a clear action (a `:nohl`-equivalent)
  — deferrable either way; v1 ships persistent-until-new-query.
- Word-boundary rules for `w`/`b`/`e` across fences and emphasis — settled in the motions task
  by test fixtures; the spec promises vim-like motion, not a dictionary.
- How far visual selection grows past surrounds (`S` wrappers and friends) — a later change
  reopens it without touching these specs.
