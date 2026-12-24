# Design

## Context

See proposal.md — Why. What shapes the approach is what already stands.

The bus works and is small: `src/bus/bus.ts` broadcasts a publication to every receiver registered
for a document, `src/bus/event.ts` reads five required fields off a push's structured content, and
`src/bus/harness.ts` hands a freshly mounted app its arguments once through `initialiseWith`. The
document boundary, the refusal to deduplicate, and the report-on-failure rule are all settled by
T15 and are untouched here.

Two gaps make the question live. First, routing is written as though configuration supplies it —
`event-bus` says a receiver matches "the configured mapping for the sender's language" — but no
configuration key supplies it: a candidate parses to `uri` and `server` and nothing else, so an
`app=`-shaped receive declaration would be dropped in silence. Second, the host's notion of who may
be fed falls back to the app's first tool (`feedabilityFor`), which is a guess about an app's intent
rather than a statement of it.

Everything below is arranged so that neither gap is closed by adding vocabulary. The host stays
dumb on purpose: it compares names, stores values, and calls tools. The intelligence belongs to the
receivers, which is where it improves without us shipping anything.

## Goals / Non-Goals

**Goals:**

- A board where adding a cell costs no wiring: zero edges authored for n cells.
- Host-side work that is a name comparison and a map lookup, so the expensive part of staying in
  step is storage rather than routing rules.
- Every mechanism rides channels the MCP Apps standard already defines, as T15 ruled for events.
- Behaviour observable from tests written against fixture apps, without a browser.

**Non-Goals:**

- No change to what an event carries beyond stating a whole value, and no change to consent, the
  document boundary, or the never-swallowed rule.
- No change to T14's argument mapping: how an event fills a receiver's arguments stays configuration's
  business, and narrowing here decides *whether* an event arrives, never what it looks like.
- No cell-level vocabulary. Subjects are addressed by **EventId**; when `add-dashboard-canvas`
  lands, a Cell Address simply becomes a finer sender identifier and nothing here changes.
- No selector language, no conditional or prioritised binding, no inferred relationships, no
  drag-to-connect editor on a canvas. Each encodes a person's idea of which cell goes with which,
  and each becomes a migration the day a receiver can judge relevance itself.
- No decision about how many frames a document may hold; that fog stands and the ledger inherits its
  bound (per document, torn down with it).

## Decisions

### An app's tool registration is the declaration

An app says it wants events by registering a tool the host can call with one; registering none says
it wants none. The host already learns tools with `tools/list`, so the representation is the
ecosystem's own rather than ours, and an app cannot declare interest in a format we invented and
then have to migrate away from.

*Alternative considered:* a `receive` key per candidate in the Space file, which is what the current
requirement text implies. Rejected twice over: it asks T03's configuration to carry a key its spec
refuses to describe, and it puts want in a file that a clone carries, so a board inherits somebody
else's assumptions about which panel follows which click. Reachability stays in configuration; want
does not.

### Which tool gets called is named by the receiver, with the existing fallback kept

Where an app registers exactly one tool there is nothing to choose. Where it registers several, the
receiver names the one it means in its interest statement; until it says so, today's behaviour
stands — the first tool, reported through `feedabilityFor` when that tool takes no input. Naming a
tool that is not registered is reported on the card rather than guessed at, the same rule T14 set
for a mapping pointing at an app that takes no input.

*Alternative considered:* infer the receiving tool from an input schema mentioning event field names.
Rejected: inference over schemas is exactly the hand-written cleverness that gets replaced, and it
would make two apps' contracts silently depend on their argument spellings.

### Interest rides the push channel and is recognised by shape

A restatement travels on the same `ui/update-model-context` push an event travels on, carrying
`interest`: the EventIds the receiver will take, and optionally the tool to call. A push carrying
`interest` replaces what is held for that receiver; any other push is read as an event as today.
Nothing is written to disk, and nothing outlives the mount.

*Alternative considered:* a `tools/call` on a host-provided tool for subscriptions. Rejected: it
invents a tool of our own and turns the host into something frames call, which is a different
relationship than the one T15 chose.

The collision case is real — an app could publish something shaped like an interest statement — so
a push carrying both an event's required fields and `interest` is refused, and the sender's card says
which two things arrived together. Refusing beats picking a winner, for the same reason a malformed
event is refused rather than partially routed.

### Events state a whole value, and the host keeps the latest per subject

A subject's value in an event is the subject's whole current state. The host folds publications into
one entry per subject per document — last arrival wins, no timestamps invented — and fills a receiver
from it after `initialiseWith` succeeds. A receiver that declared nothing is filled with everything
held, because everything is what it asked for. A subject never published is not mentioned.

Last arrival rather than newest timestamp is deliberate: ordering metadata is another structure a
receiver can maintain for itself, and inventing a clock across frames imports a synchrony assumption
that will not survive a busy machine. The spec's scenario asks only that a receiver *can* tell which
value is newer from what it holds, which a whole value gives it.

*Alternative considered:* version numbers or causal ids carried by senders. Rejected for v1: every
sender would have to agree on them, which is a convention the glossary refuses by analogy to T09's
"no conventional key".

### Delivery is never collapsed; replay is

The no-deduplication requirement is untouched: two identical publications both arrive. Collapsing
happens in one place only — consecutive identical values held for one subject become one entry, so a
fill does not repeat what a receiver already holds. Keeping those apart is the whole reason over-
subscription is affordable: a sender's repetition is meaningful to delivery and noise to storage.

### Cost is frames times events, and that is the intended trade

Broadcasting to every receiver in a document is O(receivers) per event with no authoring, while a
wiring table is O(pairs) of human attention that grows faster than the board. Sutton's lesson is
that the mechanism which scales by giving compute more to do beats the one that encodes what a
person knew about the problem; here compute is a frame discarding a message it did not ask about,
and what it encodes is nothing at all. Narrowing exists for the case where that compute is genuinely
too much, and it is deliberately the least capable thing that helps.

## Risks / Trade-offs

- **[A board of a dozen apps re-renders on every keystroke in a form]** → Narrowing by exact names
  is available and costs nothing to use; measure before adding anything smarter. If the ceiling is
  hit at dozens of frames, the answer is coalescing at the ledger, not a richer matcher.
- **[An app publishes something shaped like an interest statement]** → Refused with both facts named
  on the sender's card, rather than silently choosing one reading.
- **[The ledger grows with a long session]** → One entry per subject per document, torn down with the
  document; it is bounded by the EventIds a document uses, not by time. A cap is the frame-count fog's
  problem, not this change's.
- **[Broadcast widens what a frame can see]** → Unchanged in kind: events already travelled to every
  matching app in the document. If finer isolation is ever wanted it is a visibility rule, and buying
  it with router intelligence is the mistake this change exists to avoid.
- **[A receiver that never completes initialisation is never filled]** → It is filled when it next
  answers for a subject it has not been told about, so a late frame recovers instead of sitting empty.
- **[Tests encode the shape of our own invention rather than the standard's]** → MAP already records
  this failure once. Scenarios assert observable delivery and card wording, not the field names we
  happen to use on the wire.

## Migration Plan

Additive and reversible; nothing persists, so rollback is code alone. Ship in three observable steps:
the ledger and its fill (a late-mounted receiver starts correct), then narrowing (an unwanted event
stops arriving), then restatement (a running receiver changes its mind). Each stands on its own, and
the first is worth shipping even if the other two never are.

## Open Questions

- Whether a canvas will want interest stated beside a cell's placement rather than inside the app.
  Deferred safely: the Cell Address arrives with `add-dashboard-canvas`, and a statement per cell is
  the same runtime mechanism under a different address.
- Whether a harness that forwards context updates to a model should see events at all. T15 left that
  to the host and this change moves nothing; the fog line stands.
- What a receiver owes a person when it narrows to an EventId that never fires — currently nothing,
  by decision, but a card that said "you asked for something this document never produces" might earn
  its place.
