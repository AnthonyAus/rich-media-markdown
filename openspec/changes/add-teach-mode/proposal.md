# Proposal: add-teach-mode

## Why

The interface has depth — a command bar, Edit and View modes, comments asked of highlighted
words, a chooser on every card, keys that open a context menu — and today the only ways to learn
it are to read the skill or to poke at things until something answers. A person looking at the
View cannot ask it to *show* them anything. But the two channels a person already speaks through
are in place: the comment thread on a document, and the harness prompt with this app in context.
Teach mode turns "show me how to…" or "teach me how to…" from either of them into a performed
walkthrough: a cursor badged **teach** moves to each step's target, the target flashes before it
is acted on, and a flash card says plainly what is happening. The person discovers the interface
by watching it work and being told, in one line, why.

It is bound to this app first, but the player is script-driven and recipes are data: what rich
media teaches is a catalogue, not the machinery. A dashboard or any later surface reuses the same
player by supplying its own targets and recipes.

## What Changes

- A **teach request** is a record on the Space's machine state, like an offer or a comment: the
  agent files one with a new `teach` tool after confirming intent, and an open View claims it,
  performs it, and reports the outcome. Requests wait on a board; nothing pushes into a frame.
- A new server tool family around that board: `teach` (file a request, validated against the
  recipe catalogue), `pending_teach` / `take_teach` / `complete_teach` (list, claim, report), and
  `list_teach_recipes` (the catalogue an agent picks a task from).
- A **recipe catalogue** ships with the server: named scripts of steps. Each step targets a
  command-bar icon, a keybinding, or a region of the document; carries a flash card; and says
  whether the step is performed for real or only demonstrated. The first five recipes cover the
  comment thread, saving, the codeblock chooser, the table of contents, and the context-menu keys.
- The View gains a **teach player**: a cursor badged `teach` that travels between targets, a
  flash on the target before it is clicked, popup flash cards beside each step, step progress,
  and an exit that is always available (Escape or the card's Exit). While a session runs the
  player holds the pointer; the session never marks the document dirty and never saves.
- Every session **opens fullscreen first** when the host offers it — the walkthrough deserves the
  whole window — riding the display-mode channel the shell already holds; a host without
  fullscreen teaches in the mode it has. Leaving fullscreen afterwards is the person's: the
  session ends without touching the display mode.
- **Keybinding steps** show the keys as pressed — the chord drawn as key caps with a one-line
  description — instead of a cursor move, and dispatch the keys to the surface when the recipe
  marks them performable.
- The **skill** carries the teaching contract: when a person asks "show me how" or "teach me how"
  — in a comment thread or from the harness prompt — confirm what they want, then file the
  request. A new `references/teach.md` lists the catalogue; SKILL.md gains a short section
  pointing down to it, the way the vim change will do for its cheat-sheet.
- Not breaking: no existing tool changes, no configuration key moves, no protocol message changes,
  and no runtime dependency is taken.

## Capabilities

### New Capabilities

- `teach-mode`: teaching requests filed from a comment thread or the harness prompt, the recipe
  catalogue they name, the board they wait on, and the performed walkthrough in the View —
  fullscreen first when the host offers it, badged cursor, target flash, flash cards, keybinding
  chords, and the no-write guarantee.

### Modified Capabilities

None. The command bar holds what it holds; the teach player is an overlay above it. The guidance
mechanism is unchanged — the skill gains content, not a new way of being served.

## Impact

- `src/server/`: a teach board beside the comment board (`.markdown-mcp/teach.jsonl`, same
  queue discipline), the five tools registered in `createServer`, and the recipe catalogue.
- `src/skill/`: `guidance.ts` gains the teaching section; `files.ts` serves the new
  `references/teach.md`, with the manifest computed from the bytes served as always.
- `src/ui/`: the player module (generic: script in, surface adapter out), its overlay chrome, and
  the wiring in `entry.ts` — polling for requests beside the comment poll, the mounting call's
  arguments checked for a request at boot so a cold mount teaches too, and the session's
  fullscreen request riding the display-mode channel the shell already holds.
- `test/`: board and tool tests, player tests over a fake surface, and the load-bearing-name test
  extended to the new tools the skill names.
- No new dependencies; no changes to the previews origin, the bus, or the write path.
