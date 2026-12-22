# Design

## Context

T15 settled the shape and T14 settled what a mounted app is given. The decision that
shapes everything here is that **no message is invented**: the bus rides
`ui/update-model-context` on the way out and `tools/call` on the way in, both of which
already exist, and a prompt for the harness rides `ui/message`. An invented message would
mean every app in the Space had to know about us.

## Goals / Non-Goals

**Goals:**
- Two apps in one document that can tell each other something.
- A bus whose failures are visible on the card that published.
- The standard's channels, used as they are.

**Non-Goals:**
- No events across documents.
- No events into a chat host beyond putting a prompt in its composer.
- No queue, replay or delivery guarantee. An event that missed its receiver is reported,
  not stored.
- No deduplication of identical pushes.

## Decisions

**Broadcast rather than routing.** Routing would need a registry of who wants what, and
the mapping already says who may receive. Broadcasting to every mounted app whose
registered tool matches the mapping is the same information with less machinery, and two
apps that both want the event are the normal case rather than the exception.

**The argument mapping is declared, not conventional.** A conventional key would work
only for apps we write, and would fail silently for everyone else. A declared mapping
means an unmapped candidate mounts and simply cannot be fed, which is a reportable fact.

**Nothing is swallowed.** An event that reaches nobody is the most confusing possible
failure — the sender did something and nothing happened — so the sender's card says so.
This is the one place where being chatty is worth it.

**Events stay inside their document.** An event is about a document's content, and
delivering one to another document would mean an app in a unrelated file changing because
someone scrolled past a diagram. The codeblock identifier makes the boundary checkable.

**No dedupe.** The standard permits identical pushes and an app may mean to send the same
value twice; suppressing them would make a re-render impossible to trigger.

## Risks / Trade-offs

- **`oncalltool` is an authoring obligation we have only just written down.** An app that
  does not implement it will mount, receive nothing, and give no clue why. The report on
  the sender's card is the only signal, and it points at the mapping rather than at the
  app that is missing the handler.
- **The broadcast has no ordering guarantee.** Two receivers may apply the same event in
  either order, which is fine for a shape and not fine for a sequence. Anything
  order-sensitive belongs in one app, not across two.
- **A delivery failure is reported to the sender, not the receiver.** The app that failed
  to accept the event may never learn it was meant to receive one.
