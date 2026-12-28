# Proposal: mount-cards-from-the-view

## Why

A ` ```d2 ` block in a document showed its source forever, with the mapping in place and the app's
server healthy. Nothing was wrong with the configuration and nothing was wrong with the app: **the
View never asked for the app to be mounted.**

The shell takes how to mount, how to tear down and whether an app may run by injection, so a test can
drive all three without a layout engine or a server. Every mounting test did exactly that and passed.
The file that boots the View inside a host — `src/ui/entry.ts` — supplied none of them, and the shell
treats each as optional: no `mount` means "nothing here speaks to that server's server", no `consent`
means the answer is no, and with neither present a card draws itself, lists its candidates, waits to
be noticed coming into view, and is never noticed as anything but source.

Proved rather than inferred: driving the built viewer in Chrome against a real Space, both fences were
turned into cards, the `d2` one reported "1 candidate", it sat on screen inside a 900px viewport with
`IntersectionObserver` available, `_mount_codeblock_app` returned a URL immediately when called by hand
— and the tool was never called once.

The same blindness reached the consent question. A shell with no `consent` dependency answers *no* for
every server, which is defensible for a test and indefensible for a person: an app they mapped would
never have run, however many times they opened the document.

## What Changes

- The View supplies the four things a card needs to reach an app: a call to `_mount_codeblock_app`,
  framing of whatever comes back, a call to `_unmount_codeblock_app` naming the grant it was issued,
  and an answer about whether a given server may run.
- Consent is asked in the document, in words beside the block the person wanted to see, once per server
  for the life of the View. Not a modal dialog: this frame's size is chosen by a host, and a modal
  covering the document is a worse answer than the plain question next to the thing being waited for.
- Refusal is not a fault. The source stays on screen and the card says the app was not permitted, which
  is a different sentence from "this could not work".
- A choice made on one card (the chooser among several mapped apps) travels with that mount request;
  nothing is written back to the file.

## Out of scope

- Remembering consent between documents. The ledger remembers for a session and that decision stands.
- An app server that outlives the mount session which started it. Seen twice while verifying: an orphan
  holding the configured port makes the next copy die on start, and the card reports only *"MCP error
  -32000: Connection closed"* — true, and useless as a reason. Clearing it takes a `kill` and no clue from
  the message. Worth its own fault: reap children when the session ends, or name the port already taken.
- Making a fence with no `app=` token look less like a misconfiguration. It currently reads "No app is
  mapped to text … Add a mapping for it", which is accurate and presumptuous; that is a separate fault.

## Impact

- Changed: `src/ui/entry.ts`. Tests: `test/view-entry.test.ts` gains three end-to-end cases through the
  real entry point. Nothing in the shell, the mounter or the tools changes — the seams were already
  correct and unused.

## Risks

Framing an iframe from a URL a server handed us is the usual risk and is bounded by what MCP Apps
already requires of it. The new surface a person sees is the consent question, and saying yes or no
both leave the document readable.
