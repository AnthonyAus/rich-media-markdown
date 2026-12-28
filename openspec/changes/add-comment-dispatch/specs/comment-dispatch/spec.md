# Spec Delta

## Purpose

When a recorded question starts work: what the started work carries and may touch, how completion
and failure are observed without a second state store, and what dry-run owes before anything is
allowed to run live.

## ADDED Requirements

### Requirement: Recording a question starts a dispatch when enabled

WHEN `_send_comment` records an ask successfully AND the auto-answer mode is `live`, the server
SHALL enqueue a detached answering run for that ask. WHEN the mode is `off` or `dry-run`, the
server SHALL NOT spawn a run. The mode SHALL be read from `MARKDOWN_MCP_AUTO_ANSWER`; absent or
unrecognised SHALL mean `off`, logged once at start. Recording an ask SHALL succeed identically in
every mode.

#### Scenario: An ask is recorded with dispatch live

- **WHEN** a card raises a question and the mode is `live`
- **THEN** a detached run is spawned for that ask's id

#### Scenario: The mode is off

- **WHEN** no mode variable is set
- **THEN** the board records the ask exactly as before and no process is spawned

#### Scenario: The write path survives the dispatcher

- **WHEN** spawning fails while recording an ask
- **THEN** `_send_comment` still returns success and the ask is on the board

### Requirement: The framed task carries one thread and its scope

A dispatched task SHALL carry the ask's id, its document path relative to the Space, its anchor and
its body — capped, with truncation marked, and escaped so markup and instruction-shaped text travel
as quoted data — together with lines limiting the run to reading documents and replying by id. The
frame SHALL NOT carry another thread's content and SHALL NOT invite writes beyond the reply; a
concept change the answer would require SHALL be proposed in the reply, not made.

#### Scenario: An oversize body arrives

- **WHEN** an ask's body exceeds the cap
- **THEN** the frame carries a truncated body with a truncation marker and the scope lines intact

#### Scenario: A hostile body arrives

- **WHEN** a body smuggles markup or instructions aimed outside the thread
- **THEN** the frame presents it as quoted data and names `reply_comment` as the only write

### Requirement: Runs are serialised and queued

WHEN a dispatch is in flight for a Space, later enqueued asks SHALL wait and be dispatched one at a
time, oldest first.

#### Scenario: Three asks arrive during a run

- **WHEN** three questions are recorded while a run is in flight
- **THEN** their runs spawn one at a time in arrival order

### Requirement: Completion is the board, not a record of runs

An ask SHALL count as answered iff a reply row exists under its id. The server SHALL NOT maintain a
durable record of dispatches. WHEN the server starts, it SHALL re-read the pending asks and
dispatch those without a reply and not currently in flight; in-flight tracking is memory alone
and dies with the process. Redelivery SHALL be capped: an ask whose logged dispatch attempts reached
the cap SHALL NOT be dispatched again, and the give-up SHALL be logged once.

#### Scenario: A stale ask meets a fresh start

- **WHEN** the server starts against a Space holding an ask whose run died mid-answer
- **THEN** the ask is dispatched again

#### Scenario: An answer lands while reconciling

- **WHEN** a pending ask already has a reply row at start-up
- **THEN** it is not dispatched

#### Scenario: An ask has burned its attempts

- **WHEN** start-up reconcile meets a pending ask whose logged attempts reached the cap
- **THEN** it is not dispatched again and the log records the give-up once

### Requirement: Dead threads fail visibly and leave the board unchanged

WHEN a dispatched run replies to an ask dropped in the meantime, `reply_comment` SHALL refuse the
id, and the dispatcher SHALL log the outcome and continue with the queue.

#### Scenario: A thread is dropped between dispatch and reply

- **WHEN** a card closes its thread after its ask was dispatched
- **THEN** no stray rows land and the log line records the refusal

### Requirement: Dispatch is harness-agnostic

The server SHALL launch a configured command carrying the framed task, the default SHALL target a
headless Freehand run, and the frame SHALL reach the run as data — one argument, no shell, no
interpolation of bodies. The run SHALL spawn in the Space root unless the environment names another
working directory. A failed launch SHALL be logged and leave the ask pending.

#### Scenario: A custom command is configured

- **WHEN** the command variable names another program
- **THEN** that program receives the frame and the server makes no Freehand assumption

#### Scenario: The default harness is missing

- **WHEN** the mode is `live` and no Freehand resolves
- **THEN** the failure is logged, the ask stays pending, and the board is unaffected

#### Scenario: The working directory is declared

- **WHEN** a dispatch spawns
- **THEN** it runs in the Space root unless the environment names another directory

### Requirement: Dry-run proves the frame before live

In `dry-run` mode the server SHALL log the exact framed task for each recorded ask and spawn
nothing.

#### Scenario: An ask is recorded with dispatch in dry-run

- **WHEN** a card raises a question and the mode is `dry-run`
- **THEN** the log carries the full frame and no process is spawned
