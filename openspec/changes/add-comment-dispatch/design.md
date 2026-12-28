# Design

## Context

See proposal.md — Why. What shapes the approach is what already stands.

The board is finished and small. `src/server/comments.ts` keeps asks and replies in one JSONL
beside the Space (`.markdown-mcp/comments.jsonl`), serialises its writers through an exclusive
chain, and exposes five tools registered at `src/server/tools.ts`: `_send_comment`,
`pending_comments`, `reply_comment`, `_comment_replies`, `_drop_comment`. Replying to an id not on
the board is refused rather than landed unheard. Cards read answers back by id; nothing pushes.

The residency fact this design rests on belongs to the host, not to us: a `persistent: true` MCP
server runs as one shared stdio daemon per Space ("one copy at a time decides who serves this
name"), and every ask is written through `_send_comment` — so the process that would dispatch is
necessarily alive at the moment the queue grows. Two house facts follow from probing: `src/` has
never spawned a child process today, so dispatch is the first and this design owns that decision;
and the knob precedent is environmental (`MARKDOWN_MCP_ONE_INSTANCE`, `MARKDOWN_MCP_HUB`,
`MARKDOWN_MCP_REGISTRY`), read at startup, which is where the mode and command declarations go.

## Goals / Non-Goals

**Goals**: event-driven answer dispatch with no scheduler and no second state store; a frame a run
can be trusted with; crash-safe completion detection; dry-run before live; a harness-agnostic
launch.

**Non-Goals**: editing knowledge from a dispatch (consent stays human); automating the offers
queue; pushing events into a live session (host-core territory); boarding the comment tools into
the main specs (adjacent gap, separate change); dispatch history beyond a log file.

## Decisions

1. **Trigger at the write, not on a clock.** A successful `CommentBoard.ask()` notifies the
   dispatcher through an injected seam, so `comments.ts` stays testable without a spawner. Rejected:
   a timer polling `pending()` (idle cost, and it learns nothing a write does not already say); an
   fs-watching sidecar (a second long-lived process over a file only the first writes).
2. **The board is the queue; completion is a row.** No ledger file, no exit-code signalling — runs
   are detached processes nobody waits on. An ask is answered iff a reply row exists under its id;
   start-up reconcile re-dispatches the rest. In-flight tracking is memory-only and dies with the
   process, which is exactly the crash case reconcile exists for. Reconcile also reads the dispatch
   log backwards for an ask's id: an ask whose logged attempts reached the cap — three, fixed for v1
   — is left alone and the give-up logged once, so a harness that cannot reach the board cannot turn
   every start into a paid retry. Losing the log only restarts counting, which costs a few turns at
   worst and stays visible either way. Rejected: a `dispatched.jsonl`
   ledger (state that can be lost and then lies).
3. **Fire-and-forget, failures logged not thrown.** `spawn` detached and unref'd, stdio appended to
   `.markdown-mcp/dispatch.log`; `_send_comment` never awaits it. A run that dies leaves its ask
   pending; the next start picks it up. The cost of that simplicity is bounded and visible: a
   re-run may post a second reply under the same ask, and the board shows both rows.
4. **Harness-agnostic launch with a Freehand-shaped default.** The frame is always written to
   `.markdown-mcp/dispatch-<id>.md`; the command comes from an environment template and receives
   the frame's contents as one argv element — no shell, no interpolation of bodies. The default
   resolves `freehand` from PATH for a headless run. The run spawns in the Space root unless
   `MARKDOWN_MCP_DISPATCH_CWD` names another directory — cwd is scope: it decides which project
   config, skills and trust gates the launched harness loads, so a promise of agnosticism cannot
   leave it inherited by accident. The server never imports harness knowledge
   beyond starting a process.
5. **Modes declared by environment, off until asked.** `MARKDOWN_MCP_AUTO_ANSWER=off|dry-run|live`,
   absent meaning `off` and logged once. Dry-run writes the same frame file and log line, spawns
   nothing — the rollout discipline is dry-run against the knowledge Space, frames read, then live.
   Recorded as an owner-vetoable assumption: v1 ships default-off.
6. **Scope enforced by framing, refused by the tools.** Structural guarantees do the heavy lifting:
   the board writes are the comment tools, and document writes need `_begin_edit`/`_save_document`,
   which the frame forbids and the edit records make auditable. The propose-don't-write rule for
   concepts lives in frame text, because no tool boundary expresses "propose". The honest limit is
   named in Risks.
7. **One run at a time per Space**, FIFO — the board's own one-change-at-a-time discipline applied
   to runs, so a burst of cards cannot spike tokens in parallel.

## Risks / Trade-offs

- **A live run is a full agent holding the owner's fleet.** It *could* reach `_save_document` or a
  shell. Mitigation in v1 is the frame plus auditability (dispatch log, edit swap records, git
  diffs); stronger containment — a narrowed responder configuration or tool-filtered profile — is
  deliberate future work, not
  smuggled in here.
- **The frame assumes the launched harness can reach the board.** Scope rules name `reply_comment`;
  a harness without this Space's MCP server configured and trusted cannot post an answer, and its ask
  stays pending. Freehand gets the wiring free from global config; another harness needs its
  equivalent. The attempt cap bounds the burn, the dispatch log shows it, and dry-run-first
  discipline catches it before tokens move.
- **Double replies after a crash-reconcile**: bounded (one extra row), visible on the board, and
  cheaper than the ledger that would prevent it.
- **Cost**: every ask buys one headless turn. Body caps bound prompt growth; effort and model stay
  tunable in the default command template without server changes.
- **Daemon recycling**: the shared daemon can be replaced between ask and answer; detach means the
  run finishes anyway, and reconcile covers the mirror case.

## Migration Plan

Nothing shipped changes while the mode is off, which is the default: the board behaves exactly as
today. Enablement is environmental — dry-run against the knowledge Space, frames read in
`dispatch.log`, then `live`. No data migration, no UI change. To stop dispatching, set the mode to
`off`; runs already in flight finish on their own.

## Open Questions

- Should responder runs get a narrowed harness configuration (tool-filtered) rather than the
  owner's full fleet? Owner's call; v1 ships frame-scoped.
- Effort and model for responder runs: fixed in the default command template, or left to harness
  config? Template wins when set; whether the shipped default pins an effort is a tuning choice.
- The offers queue is the same pattern one level up — "Taking is how an offer stops waiting" maps
  onto a dispatch that *does* work — but it needs its own consent design before any write, so it
  stays a separate proposal.
