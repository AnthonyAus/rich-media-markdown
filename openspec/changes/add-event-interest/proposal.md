# Proposal: add-event-interest

## Why

Two cells only stay in step while somebody wires them together, and every way of wiring two cells
by hand costs an edge per pair, encodes a person's idea of which panel follows which click into our
code, and has to be re-authored every time the board changes. Nothing in the bus answers the
question the map has been carrying since T15 handed it on: **how does a receiver express what it
wants to hear?** Until that is answered, "connect these two cells" means writing configuration, and
a dozen cells means a hundred-odd edges nobody will maintain.

The answer this proposal takes is deliberately plain, because the general mechanism beats the
hand-built one at scale: an app says what it wants by *implementing a tool to be called*, the host
adds no interpretation of its own, and everything expensive is moved out of routing and into dumb
storage that recomputes. Routing intelligence is the part that goes stale; storage does not.

## What Changes

- **Having a receiving tool is the declaration.** An app that registers a tool the host may call
  wants events; one that registers none wants nothing. No second vocabulary, no subscription file —
  the host already learns tools with `tools/list`, so the standard's own representation is the
  statement of want. This settles the fog line about whether taking part in the bus is a fact about
  the app or about the configuration: it is a fact about the app.
- **The default is everything.** Every mounted app with a receiving tool receives every event in its
  document unless it says otherwise. Default-on rather than opt-in, because an opt-in bus makes every
  board a wiring exercise.
- **Narrowing exists, and it is exact names only.** A receiver may list whole EventIds it cares
  about, compared by equality. No globs, no paths into `payload`, no predicates, no priorities — the
  moment a matcher gains semantics it becomes a parser with edge cases.
- **Interest is restated at runtime and stored nowhere.** After initialising a receiver may restate
  what it currently wants; the host holds it in memory, replaces it wholesale, and forgets it when
  the app unmounts. This is where the generality pays: the party that knows what it wants is the app
  *at render time*, and a file can never say "only while I am showing this node".
- **Events state a whole value, never a difference.** An event says what the subject *is now*. Then
  delivery order, duplicates and a lost push stop mattering, which is what makes over-subscription
  affordable instead of something people route around.
- **The host keeps a latest-value-per-subject ledger and replays it.** A cell mounted late, remounted
  after a failed frame, or newly interested starts from the current state rather than from nothing.
  Replayed values collapse identical consecutive entries; delivered publications are never collapsed,
  so the existing no-deduplication requirement stands untouched.
- **Explicitly ruled out**, recorded as decisions so they are not rebuilt by reflex: a selector or
  query language over EventIds, conditional or prioritised bindings, inferred sync groups, and a
  drag-to-connect editor on a dashboard. Finer isolation than the document boundary, if ever wanted,
  is a visibility rule and not router intelligence.

Not breaking. No message is invented, no configuration key moves, no tool is added or changed, and no
requirement is removed: `event-bus` gains one requirement and has its routing requirement made finer.

## Capabilities

### New Capabilities

- `event-interest`: what a mounted app says it wants to hear, what the default is, the one narrowing
  allowed, why interest is held in memory rather than in a file, and what the host owes a receiver
  that arrives late — the ledger and the replay that keep two apps in step without anyone wiring them.

### Modified Capabilities

- `event-bus`: **Every matching app receives the event** stops being keyed on a configuration mapping
  for the sender's language and becomes every mounted app with a receiving tool, narrowed only by
  interest the receiver declared; **An event carries five things** says outright that the subject's
  value is its whole current value and never a difference from the last one.

## Impact

- **Bus** (`src/bus/`): `Receiver` gains a declared-interest set and a restatement path; `publish`
  consults it; a new ledger module holds last value per subject and replays on mount or restatement.
  No new transport — interest rides the same push channel as an event.
- **Mount** (`src/mount/mounter.ts`): after `initialiseWith` succeeds, the ledger fills a fresh
  receiver's declared subjects; a receiver that fails its first call is filled when it next answers.
- **Configuration**: untouched. Reachability stays what a candidate carries — a resource URI and a
  server — and the receiving tool is learned from `tools/list` rather than written down, so T14's
  argument-mapping requirement is unaffected.
- **Vocabulary** (`GLOSSARY.md`): **Event Interest** and **Value Ledger** enter; *subscription*,
  *binding* and *trigger* are refused as names for them.
- **Depends on nothing that has not shipped.** Cell-level addressing is `add-dashboard-canvas` task
  *Carry a cell's address as an event's `codeblock`*; until then a subject is addressed by its
  **EventId** alone, and this change does not wait on the canvas.
- Tests: default broadcast with no declaration, exact-name narrowing refusing a partial match,
  restatement replacing rather than accumulating, ledger fill on late mount, and a duplicate publication
  still delivered twice.
