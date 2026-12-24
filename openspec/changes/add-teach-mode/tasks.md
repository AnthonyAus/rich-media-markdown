# Tasks

No wayfinding tickets settled these; the request came from the person and the design is
`design.md` in this change. Each task is done when its behaviour is observable, not when the code
exists. Specs live in this change under `specs/teach-mode/`; the requirement a task serves is
named where it is not obvious from the task itself.

## 1. The host question first

- [ ] 1.1 Spike in real FreeHand: three host questions, answered in a running session and written
  here. (a) What does the host do when the `teach` tool (a tool declaring `_meta.ui`) is called
  while a View is already open on the asked document — a second card, an update to the first, or
  nothing new? (b) Are synthetic key events dispatched from inside a frame delivered to that
  frame's own listeners, so a performable chord opens the context menu? (c) Does a fullscreen
  request from the View — `ui/request-display-mode`, the channel the bar's control already rides —
  land mid-session, and what does the host answer it with? Done when all three are answered; if any
  answer forces a design change, stop and settle it before group 2.

## 2. The board, the catalogue and the tools

- [ ] 2.1 A teach board at `.markdown-mcp/teach.jsonl` with the queue discipline the offers and
  comments keep: add, list oldest-first (filterable by document), take that marks the claimant,
  complete that removes (spec: requests wait on a board beside the documents). Done when tests
  cover add, list order, document filter, take-once under two claimants, complete-removes, and a
  corrupt line named rather than overwritten.
- [ ] 2.2 The script types and their validation in `src/teach/script.ts`: step kinds (icon, keys,
  region), target, flash card, perform-or-demonstrate, chord for key steps, validated with the
  zod strictness the server uses (spec: the player is script-driven). Done when tests accept well-
  formed scripts and refuse an unknown target, a missing card, and a key step without a chord.
- [ ] 2.3 The five recipes as data in `src/teach/recipes.ts` — asking a comment, saving work,
  choosing a codeblock app, reading with the table of contents, opening the context menu by its
  keys — each step's flash card written and every writing action marked demonstrate; the two open
  recipe questions in the design (the chooser toggles for real; "your turn" waits) settled here and
  the answers written into the design (spec: the v1 catalogue covers the surfaces that exist).
  Done when a test walks every recipe's steps and each target resolves against the surface
  registry the View holds — the test fails on a renamed icon or a moved chord.
- [ ] 2.4 The no-write guarantee as a test of the catalogue itself: no step marked perform has an
  action in the write set (save, configuration change, mount, unmount). Done when the test fails
  on a deliberately mis-marked recipe and passes on the five.
- [ ] 2.5 The `teach` tool: file a request naming a catalogue task, optionally the document and a
  note; refuse an unknown task as Invalid params naming the known tasks; declare `_meta.ui` like
  the other tools (spec: a teach request is filed by name). Done when tests cover a filed request
  coming back with its id and the refusal filing nothing.
- [ ] 2.6 `pending_teach`, `take_teach` and `complete_teach` around the board, mirroring the
  offers' naming: list filtered by document, claim handing back the record and its script with the
  claimant marked, completion reporting the outcome and removing the request (spec: an open View
  claims a waiting request). Done when tests cover the claim-once rule and that a completed
  request never appears again.
- [ ] 2.7 `list_teach_recipes` returning each recipe's name, description and step count (spec: the
  catalogue is served and the skill carries the contract). Done when a test shows the catalogue
  matches the recipes the player is given.

## 3. The skill carries the contract

- [ ] 3.1 A "Teaching the interface" section in the skill body: the trigger asks ("show me how
  to…", "teach me how to…"), the rule that confirmation comes first — on the thread or in the
  chat — and only then the request is filed, how to file it, and a pointer down to
  `references/teach.md` (spec: the skill carries the contract). Done when the guidance test
  asserts the section exists and names the `teach` tool.
- [ ] 3.2 `references/teach.md` served from the skill files: the catalogue with what each recipe
  teaches and what it needs, the manifest computed from the bytes served as always (spec: the
  catalogue is served). Done when `skills/list` and `skills/get` show the new file with its digest
  and size, and the load-bearing-name test — extended so every tool the skill names is one the
  server registers — passes.

## 4. The player, apart from the page

- [ ] 4.1 The player core over a stand-in surface: the cursor badged **teach** travels to each
  target, the target flashes before its action fires, the flash card shows the step and its place
  in the script, and a demonstrated step flashes and explains without firing (spec: the
  walkthrough travels by a badged cursor; a keybinding step shows the chord). Done when jsdom
  tests over the stand-in assert travel → flash → action order, the progress text, and that a
  demonstrated step's action never fires.
- [ ] 4.2 Chord steps: a performable chord is dispatched to the surface as key events and the
  surface responds; a demonstrated chord stays a picture; either way the popup shows the key caps
  with the one-line description (spec: a keybinding step shows the chord). Done when tests assert
  the dispatched events reach the surface's own handler and that the demonstrated case dispatches
  nothing.
- [ ] 4.3 Leaving: Escape or the card's Exit ends the session at once, restores what the session
  changed or opened — panels, and the mode if it switched — and reports the outcome through the
  wiring's callback; the display mode is not restored. Escape during a session is the session's,
  and the next Escape behaves as it would have (spec: the person can leave at any time). Done when
  tests cover exit mid-session, restore-on-exit, the display mode left as the host has it, and
  Escape precedence over comment-mode's Escape.
- [ ] 4.4 Opening the window: at session start the player asks the adapter for fullscreen through
  the display-mode channel, waits for the host's answer, and performs in the mode the host ended
  in — a host with no fullscreen, or one that refuses, teaches in the mode it has (spec: a session
  opens fullscreen first). Done when tests cover the offered, refused and absent cases, that the
  request precedes the first step, and that no case fails the session.

## 5. Wiring the View

- [ ] 5.1 The shell's surface adapter: command-bar controls, the documented chords, and the
  regions (the TOC popup, a card's chooser bar, a comment thread) resolved for the player, plus
  the display-mode channel the shell already holds (`displayModes()` / `setDisplayMode`) handed to
  the player as its window hook; the adapter is the shell's knowledge, not the player's (spec: the
  player is script-driven and reusable). Done when a test resolves every catalogue target through
  the real shell's registry and the window hook reports the modes the handshake said the host has.
- [ ] 5.2 The poll: `pending_teach` for the open document beside the comment poll; a found request
  is claimed, performed, and completed with its outcome, and a request already claimed is never
  performed twice (spec: an open View claims a waiting request). Done when a jsdom test with a
  fake bridge hands out a request and asserts one performance and one completion.
- [ ] 5.3 The cold mount: the mounting call's arguments are read at boot and a request carried
  there is claimed and performed without waiting for a poll, and is not performed again by the
  poll (spec: a cold mount teaches without polling). Done when a test mounts with a request in the
  tool input and counts exactly one performance.
- [ ] 5.4 The no-write guarantee end to end: every recipe performed to its end on a clean document
  in the real shell leaves the fingerprint unchanged, the document undirty, and the interface as
  it was (spec: a teach session never writes). Done when the test runs all five recipes through
  the wired player and asserts the fingerprint, the dirty flag, and the restored interface.

## 6. Verification

- [ ] 6.1 The whole path over a real server and a fake host bridge: an agent-side call files
  `teach`, an open View claims and completes it, `pending_teach` reflects the wait and the
  completion, and a second View never performs the same request. Done when the integration test
  passes alongside `npm test` and `npm run typecheck`.
- [ ] 6.2 `openspec validate --all` passes and the skill's served bytes match the manifest —
  the guidance test green, the new tool names present in the tool list.

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied.
- Verify the archived result.
