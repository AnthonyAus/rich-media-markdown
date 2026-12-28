# Tasks

Every task came from the decision recorded in `design.md` and names the requirement in
`specs/comment-dispatch/spec.md` it makes observable. A task is done when its behaviour can be
watched, not when the code exists. Groups 1 and 2 ship a dispatcher that can be watched in dry-run;
group 3 makes live real; group 4 is the crash story; group 5 is the promise made legible.

## 1. Vocabulary, and the mode knob

- [x] 1.1 Settle the vocabulary in `GLOSSARY.md`: **Dispatch** enters as the server giving a
  waiting ask a worker at the moment the ask is recorded; **Framed task** as the capped, escaped,
  single-thread brief a dispatch hands its run. *Trigger*, *webhook receiver* and *poller* are
  refused as names for any of it. Done when reading `GLOSSARY.md` yields both entries and none of
  the three refused words appears as a term.
- [x] 1.2 Read the mode off the environment without guessing: `MARKDOWN_MCP_AUTO_ANSWER` accepts
  `off`, `dry-run`, `live`; absent or unrecognised means `off`, logged once at start. Done when
  `test/dispatch-mode.test.ts` reads each spelling, an unknown value logs the fallback, and a
  server started with no variable reports `off` in its start log.

## 2. The frame, proved in dry-run

- [x] 2.1 Build the framed task from an ask: id, Space-relative document path, anchor, capped body
  with a truncation marker, escaped so markup and instruction-shaped text travel as quoted data,
  plus the scope lines — answer this thread by id, read documents freely, write nothing but the
  reply, propose any concept change instead of making it. Done when `test/dispatch-frame.test.ts`
  renders a golden frame for a canonical ask and for a hostile one (oversize body, tag smuggling,
  another thread's id), and both frames stay inside the cap with the scope lines intact.
- [x] 2.2 Write the frame where the run can read it and log it where a person can:
  `.markdown-mcp/dispatch-<id>.md` beside the board, one log line per dispatch in
  `.markdown-mcp/dispatch.log`. Done when a dry-run ask produces both artefacts and the spawner is
  observably never called (`test/dispatch-dry-run.test.ts`).

## 3. Live dispatch, one at a time

- [x] 3.1 Spawn detached and unref'd with the configured command; the default resolves `freehand`
  from PATH and passes the frame's contents as one argument — no shell, no interpolation of bodies — spawning in
  the Space root unless `MARKDOWN_MCP_DISPATCH_CWD` names another directory. A failed launch is
  logged and leaves the ask pending. Done when `test/dispatch-live.test.ts` with
  a stub command sees one detached spawn per ask in live mode, a failing stub produce a log line and
  a still-pending ask, and mode `off` produce silence, while the stub records the Space root as its
  cwd unless the override points elsewhere.
- [x] 3.2 Serialise: one run in flight per Space, later asks queued oldest-first. Done when three
  asks recorded during an in-flight dispatch spawn one at a time, in arrival order.
- [x] 3.3 Notify from the write path without slowing or failing it: a successful `ask()` hands its id
  to the dispatcher through an injected seam; a throwing dispatcher never changes `_send_comment`'s
  answer. Done when a stubbed dispatcher that throws still yields a recorded ask and a normal tool
  result.

## 4. The board stays the queue

- [x] 4.1 Reconcile on start: pending asks without a reply and not in flight are dispatched;
  in-flight tracking is memory only, and an ask whose logged attempts reached the cap is left with a
  logged give-up. Done when a server started against a Space holding a stale pending ask dispatches
  it, an ask already replied is left alone, and an ask with the cap's worth of logged attempts is
  neither dispatched nor retried while the give-up is logged once.
- [x] 4.2 Dead threads fail visibly: a run replying to a dropped ask is refused by `reply_comment`,
  logged, and the queue continues. Done when `test/dispatch-dead-thread.test.ts` drops a thread
  between dispatch and reply and observes no stray rows and one log line.

## 5. The promise made legible

- [x] 5.1 README: amend whatever "deliberately not built" says about answers arriving on their own;
  document the modes, the environment knobs, the attempt cap, the frame's scope rules, and the
  honest limits (a live run holds the owner's fleet — the frame scopes it, review audits it; a
  harness that cannot reach the board simply never answers). Done when a
  reader can enable dry-run from the README alone.
- [ ] 5.2 Acceptance walkthrough against the knowledge Space: dry-run first, reading frames in
  `dispatch.log`; then live on one ask — highlight words in a rendered concept, raise a question,
  watch the run answer, and the card show the reply by id. Done when the walkthrough is written up
  in this change folder with the observed log lines attached.
