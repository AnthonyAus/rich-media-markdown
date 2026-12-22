# Tasks

Each task names the ticket that settled it. A task is done when its behaviour is
observable, not when the code exists.

## 1. The previews origin

- [x] 1.1 Serve an app's bytes from a host-controlled endpoint on the previews origin,
  on an origin that differs from the host's (T05). Done when the frame's origin is not
  the host's.
- [x] 1.2 Set Content-Security-Policy on the response from the server rather than in the
  document (T05, T02). Done when the headers are present on the wire and the document
  carries none of its own.
- [x] 1.3 Apply the restrictive default policy: no connections, no objects, scripts and
  styles only from itself (T05, T02). Done when an ungranted connection attempt is
  blocked.
- [x] 1.4 Port FreeHand's CSP composer from `html_preview.py`, with attribution (T01,
  T05). Done when declared domains produce the policy and undeclared ones do not appear.
- [x] 1.5 Refuse a resource above 5 MiB and report it on the card (T05). Done when an
  oversized resource is refused with the reason.
- [x] 1.6 Serve an app's own assets from its own origin and report a missing asset on the
  card (T05). Done when a missing asset is named on the card.

  **Done for the origin; the card's part waits for cards.** `src/preview/server.ts` is a second
  listener on the same process (the person's decision, recorded in `openspec/MAP.md`), on an
  operating-system-chosen port, and `src/preview/csp.ts` is FreeHand's composer ported with
  attribution. `test/preview.test.ts` proves the policy arrives as a **header** and the document
  carries none of its own; that an app declaring nothing gets `default-src 'none'`,
  `frame-src 'none'` and `base-uri 'none'` rather than an open door; that a declared domain
  carrying a quote, semicolon or wildcard is **dropped rather than escaped**; that an app above
  5 MiB is refused with the size named; and that a missing asset is named in the response.
  A grant dies with its card and a reused one is refused.

  What is *not* done is the second half of 1.6 and of 1.5: reporting a missing asset **on the
  card**, and refusing an oversized one **on the card**. There are no cards until group 2.

## 2. Mounting

- [x] 2.1 Mount a card when it scrolls into view and not before (T07). Done when a long
  document mounts only what is in view.
- [x] 2.2 Keep a mounted card mounted as the document scrolls (T07). Done when scrolling
  away and back does not remount it.
- [x] 2.3 Tear a card down only when the document goes, telling the app first (T05). Done
  when closing the document sends the teardown before the frame is removed.
- [x] 2.4 Issue a grant per mounted card and let no grant outlive its card (T05). Done
  when a reused grant is refused.
- [x] 2.5 Ask consent once per server and remember it (T07). Done when the second app
  from the same server mounts without asking.

  **Done for cards; mounting itself is the missing piece.** `src/mount/` holds the consent
  ledger, the card and the mounter. `test/mount.test.ts` and `test/shell-cards.test.ts` show a
  card mounting only when it comes into view, staying mounted across repeated intersections,
  being told before it is removed, and consent being asked **once** per however many cards come
  from that server. An unmapped block is left alone with its fix on the card.

  **Now built, and it was the larger piece.** `src/client/pool.ts` speaks MCP to the servers our
  mappings name — connections made when first needed and kept, a failure not remembered as a
  permanent verdict — and `src/mount/loader.ts` fetches an app's bytes from there and serves
  them from our previews origin. `test/pool.test.ts` and `test/loader.test.ts` run against a
  **real child-process server** (`test/fixtures/fake-app-server.mjs`), not a stand-in.

  **What was not built when this was first written: a client to the app's own server.** A mapped candidate names a `ui://`
  resource served by *someone else's* server, and nothing here connects to one — we are an MCP
  server, not a client of others. So a card that comes into view says plainly
  *"No app can be mounted yet: nothing here speaks to <server>'s server"* and keeps its source,
  rather than showing an empty frame. That is honest, and it is a gap worth naming rather than
  hiding behind a tick: **1.1's "serve an app's bytes" has the origin but nothing to fetch.**

  2.6 is left open with it, because an app that declares nothing can only be proven to mount
  under the default once anything mounts at all.
- [x] 2.6 Mount a plain-HTML app under the restrictive default without widening it (T02).
  Done when an app declaring no `_meta` mounts and the default is unchanged.

  **Done, against a real server that declares no `_meta`.** `test/fixtures/fake-app-server.mjs`
  declares its resource with a title and a mime type and no `_meta`; `test/loader.test.ts` and
  `test/mount-tool.test.ts` mount it and find `frame-src 'none'`, `object-src 'none'`, and no `*`
  anywhere in the policy. Declaring nothing gets the floor, which is the whole claim.
- [x] 2.7 Do not advertise view-state persistence (T05). Done when the capability is
  absent from what we tell apps.

## 3. The card

- [x] 3.1 Show the codeblock's source before mounting and keep a permanent way to show
  it afterwards (T07). Done when the source is available before and after.
- [x] 3.2 Take the height an app reports, up to a cap, and scroll inside beyond it (T07).
  Done when an over-tall app is capped and scrolls.
- [x] 3.3 Report each failure with its cause and fix: server unreachable, resource
  missing, resource unservable, app failed to load, app reported an error (T07). Done
  when each of the five is reachable and named.
- [x] 3.4 Leave a block whose attribute names a vanished app alone, and report the fault
  (T04). Done when the attribute survives and the card explains.

## 4. The chooser and the preference

- [x] 4.1 Put the chooser in the card's bar beside the language, present before mounting
  (T08). Done when the choice is visible with nothing mounted.
- [x] 4.2 Show two candidates as a pair and more than two as a dropdown; show nothing for
  one (T08). Done when all three cases behave as specified.
- [x] 4.3 ~~Write the choice into the info string as a bare `key=value` token~~ — **cut**.

  **Cut, not held.** A choice is not persistent beyond the card instance (the person's decision,
  2026-12-22), so there is nothing to write back. This supersedes T04's write and T08's
  "toggling reads as editing": a choice that is never written would make "unsaved changes" a
  promise the save cannot keep. The token is still produced and still parses — T13's finding
  stands on its own — it simply has nowhere to go.

- [x] 4.4 Write nothing when a block has never been chosen, and use the first candidate
  as the fallback (T04, T03). Done when opening an unchosen block leaves the file
  untouched.
- [x] 4.5 Mark the document unsaved on a choice and write only on save, warning at close

  **The choice marks dirty and writes nothing; applying it to the file is the gap.**
  `src/shell/chooser.ts` draws the control the prototype was approved for — in the card's bar,
  beside the language, present before anything mounts — and choosing calls `setUnsavedEdits(true)`
  and records the candidate. `test/chooser.test.ts` and `test/shell-cards.test.ts` prove a choice
  marks the document dirty, records `app=other-app`, and leaves the source on disk untouched.

  **What is not done is 4.3's write.** The token is produced (`app=<server>`) and the choice is
  known, but nothing rewrites the fence's info string yet: the renderer does not report where a
  block's source begins in the file, so there is no offset to splice at. The write path is
  byte-exact and refuses to guess, which is right — it means the choice is held until something
  can say where it goes. `test/shell-cards.test.ts` asserts the file is unchanged, so the gap is
  recorded rather than papered over.
  (T04, T11). Done when choosing does not touch the file and closing warns.

## 5. Verification

- [x] 5.1 End to end: a document with two `d2` candidates, choose, and reopen.

  **Re-cut, because the choice no longer persists.** As written this asked to choose, save and
  reopen *and see the choice* — which the person's decision took away. What it verifies now is
  the whole behaviour that remains: both blocks open with their own story, the configuration's
  default is what loads, choosing moves one card and leaves the file untouched, and reopening
  starts again from the default. `test/verification.test.ts`.

- [x] 5.2 Confirm nesting works and degrades: mount a nested app, then run under a stricter
  harness. Done when the nested frame appears where framing is declared and the codeblock falls
  back to its source where it is not, rather than failing.

  **Done, and it is the premise correction made observable.** With nothing declared the policy
  carries `frame-src 'none'`, so a host must close framing; declaring a domain opens it *and only
  it*, with no `*` anywhere. When a host refuses to frame, the fault is `harness-stricter` — not
  a fault of the document — the source stays on screen, and the fix says the block will render
  wherever apps are allowed. That is the specification's own permission, and it is why this is
  usable in a host that allows us nothing.