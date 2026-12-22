# Proposal

## Why

Two apps in one document have something to say to each other: a shape drawn from a form
should move the diagram, a selection in one should highlight in another. Nothing today
carries that, and inventing a message of our own would put us outside the standard that
every app in the Space is written against.

## What Changes

- An **Event Bus** carried by the two channels the standard already defines: an app
  pushes with `ui/update-model-context`, and the host delivers with `tools/call` to the
  receiver's registered tool. A prompt for the harness rides `ui/message`.
- An event carries an **EventId**, an **Event Action**, the subject's value, the sender's
  identity and a stable codeblock identifier.
- **Broadcast**: every mounted app whose registered tool matches the configured mapping
  receives it.
- Events **stay inside their document**, and an event that is not accepted is reported
  on the sender's card rather than swallowed.
- **No fresh consent.** Mounting already asked; an event asks nothing again.

## Capabilities

### New Capabilities
- `event-bus`: what an event carries, how it travels, who receives it, and what happens
  when it is not accepted.

### Modified Capabilities

None.

## Impact

- Depends on `add-codeblock-apps`: there must be mounted apps with grants before they
  can say anything to each other.
- The host makes the call. A feedable candidate **declares an argument mapping in
  configuration** — there is no conventional key, because a convention would only work
  for the apps we write.
- **An authoring obligation nobody has written down until now**: an app that wants to
  receive events implements `oncalltool` for every tool its mapping names.
- **`d2` has no renderer until isometric offers a source-accepting tool**, and that is
  reported rather than faked.
- Out of scope: sending a turn on an app's word. An event may put a prompt in the
  composer; the person sends it.
