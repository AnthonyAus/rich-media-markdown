# Tasks

Every task came from the decision recorded in `design.md` and names the requirement in
`specs/event-interest/spec.md` or `specs/event-bus/spec.md` it makes observable. A task is done when
its behaviour can be watched, not when the code exists.

Groups 1 to 3 ship on their own: a board whose late arrivals start correct is worth having before any
of narrowing exists. Group 4 is what makes over-subscription affordable, group 5 what makes a running
receiver able to change its mind.

## 1. Vocabulary, and reading a statement

- [ ] 1.1 Settle the vocabulary in `GLOSSARY.md`: **Event Interest** enters as what a mounted app says
  it will take from the bus, **Value Ledger** as the host's latest value per subject; *subscription*,
  *binding* and *trigger* are refused as names for either. Done when reading `GLOSSARY.md` yields both
  entries and none of the three refused words appears as a term.
- [ ] 1.2 Read an interest off a push without reading an event off it: a statement carries the EventIds
  a receiver will take and may name the tool to call; anything else stays an event. Done when
  `test/event-interest.test.ts` reads a well-formed statement into a set of names, refuses one with no
  names, and still reads an ordinary five-field push as an event.

## 2. The value ledger

- [ ] 2.1 Fold publications into the latest value per subject inside one document, last arrival winning
  and no clock consulted. Done when `test/value-ledger.test.ts` publishes three values for one subject
  and two for another and reads back exactly those two, each holding the last published.
- [ ] 2.2 Collapse consecutive identical stored values while leaving delivery untouched. Done when a test
  publishes the same value twice, asserts the sender's receivers were called twice, and asserts the ledger
  holds one entry for that subject.
- [ ] 2.3 Drop a document's entries when the document goes, beside the existing teardown. Done when
  `unregisterDocument` leaves the ledger empty for that document and another document's entries intact.

## 3. Filling what arrived late

- [ ] 3.1 Fill a receiver after it initialises with the subjects it named. Done when a test mounts an app
  after publishing, and sees it called once per subject it named, after rather than before its first call.
- [ ] 3.2 Fill everything held for a receiver that named nothing, because everything is what it asked for.
  Done when a test publishes two subjects, mounts an unnamed receiver, and sees both filled.
- [ ] 3.3 Say nothing about a subject the document never produced. Done when a receiver naming a subject
  with no history is called without it, and no invented value arrives anywhere.
- [ ] 3.4 Fill a receiver whose first call failed when it next answers. Done when a test fails the first
  call, lets the receiver answer again, and sees the fill arrive then rather than never.
- [ ] 3.5 Keep filling inside the document boundary. Done when a test publishes in one document, mounts the
  same app in another, and sees the second filled from nothing.

## 4. Delivery: everything by default, narrowed by whole names

- [ ] 4.1 Deliver to every mounted app that registered a tool, with no configuration mapping between them.
  Done when `test/event-interest-delivery.test.ts` starts a Space with no mappings at all and sees two
  fixture apps each receive what the other published.
- [ ] 4.2 Narrow by equality against whole EventIds, so a longer name sharing a prefix does not match. Done
  when a receiver naming `scene.selection` receives that event and not one about `scene.selection.done`.
- [ ] 4.3 Leave a named EventId that never fires silent rather than reporting it. Done when a receiver naming
  an unused subject produces no fault on either card across a publication about something else.
- [ ] 4.4 Call the tool the receiver means: its single tool when it has one, the tool it named when it has
  several, today's first-tool behaviour with `feedabilityFor`'s report until it names one, and a named tool
  it does not register reported on the card. Done when each of those four has a case and the fourth names
  the tool it could not find.
- [ ] 4.5 Prove the requirements this narrows rather than replaces still hold. Done when
  `test/bus.test.ts`, `test/feeding-rule.test.ts` and `test/bridge-echo.test.ts` pass unchanged apart from
  routing expectations, with no-deduplication, never-swallowed and the document boundary all still asserted.

## 5. Restating while running

- [ ] 5.1 Replace rather than accumulate on restatement. Done when a test restates twice and the receiver is
  delivered exactly what its second statement said, and nothing from its first.
- [ ] 5.2 Write interest nowhere. Done when a test runs a full publish, narrow and restate cycle over a
  temporary Space directory and finds the directory byte-identical afterwards.
- [ ] 5.3 Refuse a push carrying both an event's fields and an interest statement, naming both on the sender's
  card. Done when such a push reaches neither receiver and the sender's card reports what arrived together.

## 6. The board as a whole

- [ ] 6.1 Show a board that needs no wiring: three fixture apps where a form publishes, only the chart that
  named the subject receives it, and a fourth that mounts later is already correct. Done when one end-to-end
  test performs that sequence over fixture servers with no configuration written at any point.
- [ ] 6.2 Record it where a reader looks: the README's bus row describes interest, narrowing and the ledger,
  and `src/skill/guidance.ts` names them only if they shipped. Done when the README's description matches
  what the tests assert and no guidance line names a behaviour that does not exist.
- [ ] 6.3 Verify the whole change at once: full suite green, `openspec validate add-event-interest --strict`
  clean, and `openspec status --change add-event-interest` reporting planning complete.

## Workflow follow-up

- Resolve the fog line in `openspec/MAP.md` about what an app must implement to take part in the bus:
  the answer is now that it registers a tool, and the map should index this change under Decisions so far.
- Archive the change once its review requirements are satisfied, and verify the archived result.
