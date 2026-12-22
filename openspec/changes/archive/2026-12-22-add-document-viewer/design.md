# Design

## Context

T16 found that milkdown's `code_block` node has one attribute, `language`: its parse
reads only mdast's `lang` and its serialise writes only `lang`, so an info string's
attributes are dropped on the way through. T18 answered it by composing our own
`code_block` schema in place of the preset's, keeping `language` semantics identical and
adding `meta`. That is the load-bearing piece of this change; everything else is a
shell.

## Goals / Non-Goals

**Goals:**
- A document on screen that a person can move through by tree, by link and by URL.
- A round trip that loses nothing the file said about itself.
- A shell small enough that FreeHand's chat-centric workbench stays out of it.

**Non-Goals:**
- No mounting of apps over codeblocks; the card, the previews origin and the sandbox
  are `add-codeblock-apps`.
- No writing. Edit mode appears here as a mode; the save path is `add-source-editing`.
- No comment mini-chat. The affordance is in the bar; what it does is T19, unmapped.
- No theming, narrow layouts or accessibility work beyond what the shell needs to be
  usable. That is recorded as fog.

## Decisions

**Compose our own `code_block` node rather than patch the preset's.** The preset's
`composed/schema.ts` bundles its node definition, so a second `code_block` in the same
editor collides. Composing in place of it keeps `language` behaving exactly as before —
CodeMirror's view, the language picker and the preview panel all keep working — and adds
`meta` beside it. The alternative, forking the preset, means owning it.

**Keep `preserveSource` on for blocks we do not model.** An unknown language's source
is preserved verbatim rather than reconstructed, which is the only honest reading of
something we cannot parse.

**One document, with history, rather than tabs.** Tabs mean several documents held dirty
at once, and the write path then has to reason about which of them a staleness refusal
applies to. One document with back and forward matches how the Space is navigated.

**The mode toggle lives in the bar with the save state, because they are the same
question.** Whether a document can be saved and whether it is being edited are one
thought, and separating them into two places would let them disagree.

**No search in the bar.** T09 left search to the tools and skills that already operate
on the Storage. A search box here would be a second way to do something already done,
and the first one to fall out of date.

**The empty Space is a diagnostic.** The first thing a person does is point the
application at a directory, so the first screen should say what that directory can do —
which languages have apps, which servers answer. It doubles as the load-time report T03
promised.

## Risks / Trade-offs

- **We own code block fidelity across milkdown versions.** Named in T18 and unavoidable:
  when a milkdown release changes what a code block does, the change is ours to make.
  The mitigation is that the round-trip requirement above is testable, so a regression
  arrives as a failing test rather than a quiet loss.
- **The comment affordance sits in the bar with nothing behind it** until T19 is
  resolved. Shipping an icon that does nothing is worse than omitting it, so the bar
  should carry it only once it can be exercised, or carry it disabled with a stated
  reason.
- **The editor's serialiser normalises line endings.** Found while building the code
  block: milkdown writes LF whatever the document held, so a round trip re-flows a CRLF
  file. The write path must therefore preserve the file's own endings around whatever
  changed rather than round-tripping the document — which is what T13's byte-fidelity
  requirement was for.
- **Crepe is an assembly candidate, not a decision.** T16 named it as where milkdown's
  pieces come together; if it turns out to impose a chrome we cannot live with, the
  fallback is assembling the plugins directly, which costs more and changes nothing
  above.
