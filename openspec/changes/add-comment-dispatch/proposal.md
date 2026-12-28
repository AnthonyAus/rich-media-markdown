# Proposal: add-comment-dispatch

## Why

The board's own contract says the card cannot receive a push from anywhere: what leaves the frame
is a record in `.markdown-mcp/comments.jsonl`, and what comes back is read by the card asking for
its own ids. A comment ask is a thing that waits for an answer — and today the wait ends only when
a person happens to come looking. The knowledge Space carries one hundred-odd documents a card can
be raised from; answer latency is however long the asking hand and the noticing hand are apart.

The piece that could end the wait is already resident at the moment any ask can land. Asks do not
arrive on their own: a card raises one through `_send_comment`, served by exactly the persistent
daemon this change extends — one copy per Space, started on demand, alive whenever the queue grows.
So the trigger needs no scheduler: a timer polling an idle board pays cost every minute to learn
nothing, and a sidecar watcher is a second long-lived process observing a file only the first
process writes. The ask itself is the event. Nor does completion need a ledger, because the board
is already a durable job queue — `pending_comments` is the ready set, a `reply_comment` row under
an ask's id is done. This proposal adds one mechanism: recording a question may start a detached
answering run. It adds no state beside the JSONL that already exists.

Scope stays narrow on purpose. Version one **answers**. A dispatched run reads the anchored
document and writes a reply to the board; it never edits a concept, because editing knowledge
remains a consented act of the plane, and a reply record in gitignored machine state is not that
act.

## What Changes

- **Recording a question may start work.** When `_send_comment` records an ask successfully and
  dispatch is enabled, the server enqueues a detached answering run framed with the ask's id,
  document, anchor and body. The board's write path never waits on the run, nor fails because of it.
- **The mode is an environment knob, off until asked.** `MARKDOWN_MCP_AUTO_ANSWER` takes `off`
  (the default), `dry-run` (log the exact framed task, spawn nothing) and `live`. Dry-run exists so
  the framing can be read before any run is allowed to spend tokens.
- **The run is harness-agnostic.** The server launches a configured command carrying the framed
  task, spawning in the Space root unless configured otherwise — cwd decides which project config,
  skills and trust gates a harness loads, so it is declared, not inherited by accident. The default
  targets a headless Freehand run. Nothing about any harness enters the server beyond starting a
  process with an argument. Redelivery is capped: a harness that cannot reach the board logs its
  failures instead of turning every start into a paid retry.
- **The frame carries scope.** The framed task names one thread, instructs an answer-only path —
  read documents, reply by id — and asks for a proposal instead of a write when answering would
  mean changing a concept. Bodies are capped and escaped: they travel as data about one thread, not
  as instructions anywhere else.
- **Completion is the board.** A finished run is not a signal anything keeps; an ask counts answered
  iff a reply row exists under its id. On start the server re-reads pending asks and re-dispatches
  those whose runs died — crash-safe without a state file, and duplicate-safe against the board's
  own rule that replying to an id not on the board is refused rather than landed unheard.
- **One run at a time per Space.** Dispatches serialise; asks arriving during a run queue behind it
  in arrival order, the same one-change-at-a-time discipline the board's writer chain keeps.

## Capabilities

- `comment-dispatch` — **added**: when a recorded question starts a run, what the frame carries and
  may touch, how completion and failure are observed without a second state store, and what dry-run
  owes before live.

## Impact

- Affected code: `src/server/comments.ts` (a successful `ask()` notifies the dispatcher),
  `src/server/tools.ts` (wiring at registration and the start-up reconcile), new
  `src/server/dispatch.ts`; tests beside `test/comments.test.ts` and `test/comment-threads.test.ts`.
- No UI change: the card already reads answers back by id and shows them whenever they land.
- No main-spec change: the comment tools remain unsynced from the main specs — an adjacent gap this
  change notes and does not close; `document-viewer`'s mention of the comment affordance is
  untouched.
- Out of scope: syncing the comment board into the main specs; auto-taking the offers queue (the
  same pattern one level up, for later); pushing events into a live session (that is host-core
  territory); any dashboard beyond the dispatch log.
