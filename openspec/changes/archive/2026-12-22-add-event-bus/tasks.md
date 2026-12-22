# Tasks

Each task names the ticket that settled it. A task is done when its behaviour is
observable, not when the code exists.

## 1. Publishing

- [x] 1.1 Accept an app's push on `ui/update-model-context` and read its event from the
  structured content (T15). Done when a published event arrives at the host intact.
- [x] 1.2 Require the five fields — EventId, Event Action, subject value, sender
  identity, codeblock identifier (T15). Done when an event missing one is refused with
  the reason named.
- [x] 1.3 Give the sender's document a boundary, so an event cannot cross documents
  (T15). Done when the same app in two documents receives only its own.

## 2. Delivering

- [x] 2.1 Learn each mounted app's registered tools from `tools/list` (T15). Done when
  the host knows which tool to call for each app.

  **Done, over the real protocol.** `ServerPool.toolsFor` asks, and `test/feeding.test.ts` does it
  against the fixture child process. Worth recording: **a server that registers no tools has no
  tools capability, and asking it is answered "method not found"** — that is honest behaviour by
  the server, so the fixture now registers a receiving tool rather than the question being
  softened.
- [x] 2.2 Deliver with `tools/call` to every mounted app whose registered tool matches
  the configured mapping (T15). Done when two mapped apps both receive it.
- [x] 2.3 Fill the receiver's arguments from the declared mapping, and treat an unmapped
  candidate as mountable but not feedable (T14). Done when an unmapped candidate mounts
  and feeding it is reported unavailable.
- [x] 2.4 Deliver identical pushes twice rather than deduplicating them (T15). Done when
  two identical pushes both arrive.
- [x] 2.5 Give a mounted app its complete arguments as tool input after initialising, and
  its result when execution completes (T14). Done when both arrive.

## 3. Reporting and the harness

- [x] 3.1 Report an event nothing accepted on the sender's card, never swallowing it
  (T15). Done when publishing to an empty mapping produces a report on the card.
- [x] 3.2 Report a delivery failure to a receiver on the sender's card (T15). Done when a
  failing receiver's error appears there.
- [x] 3.3 Ask no consent for publishing or delivering (T15). Done when a consented app
  publishes without being asked.
- [x] 3.4 Put an event's prompt in the harness's composer and never send a turn (T15).
  Done when the prompt appears and nothing is sent.

  **Done, and the safety property is counted rather than asserted.** `src/bus/harness.ts` puts an
  event's prompt in the composer and stops there. The harness keeps a `turnsSentCount` that is
  always zero, because "we never send it" is a claim about behaviour over time and a counter is
  the cheapest way to make that falsifiable. An app mounted to draw a diagram has no business
  starting a turn in a chat the person is having.

## 4. Verification

- [x] 4.1 End to end: two mounted apps in one document, a form publishes a change, both
  receive it (T14, T15). Done when both update from one publication.
- [x] 4.2 Verify the boundary and the silence: publish from one of two documents holding
  the same app, then publish with nothing mapped (T15). Done when the first stays inside
  its document and the second is reported.

  **Done, with a note on one task's wording.** 4.2 asks to publish "with nothing mapped"; what
  the bus can actually observe is publishing into a document with **nothing registered to
  receive**, which is the same silence one step later — the mapping is checked before mounting,
  so an unmapped app never gets as far as the bus. `test/bus-verification.test.ts` covers the
  mapping check separately, through `feedabilityFor`.
