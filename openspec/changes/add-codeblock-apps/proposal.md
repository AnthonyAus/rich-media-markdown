# Proposal

## Why

A codeblock says `d2`. An app that can draw it is already running somewhere. Nothing in
between: no card, no sandbox, no way to say which app this block means, and no record of
that choice anywhere the document can carry it.

## What Changes

- A **card** in place of a codeblock: source shown first, an app mounted over it, and a
  permanent way back to the source.
- A **chooser** in the card's bar, present before anything mounts: a pair for two
  candidates, a dropdown beyond that, and nothing at all for one.
- The **Codeblock Preference** written into the document's info string as a bare
  `key=value` token, so the choice travels with the file.
- A **previews origin** the host controls: one frame, one server, real CSP headers, an
  app served with its own assets and a grant per mounted card.
- **Consent once per server**, remembered; a card mounts on scroll into view and is torn
  down only when the document goes.

## Capabilities

### New Capabilities
- `codeblock-apps`: the card, the chooser, and the preference — what a person sees and
  decides.
- `codeblock-app-hosting`: what the host owes an app it frames — origin, headers,
  grants, consent, size, and teardown.

### Modified Capabilities

None.

## Impact

- Depends on `add-document-viewer` for the document and the card's place in it, and on
  `add-configuration` for candidates.
- **The size cap is pinned here at 5 MiB.** T05 left it provisional and T12 did not
  settle it; a provisional number that nothing pins becomes the number forever.
- Design is ported from FreeHand's `html_preview.py` — previews origin, per-instance
  grants, CSP composer — rewritten in Node and attributed per its `THIRD_PARTY_NOTICES.md`.
- Obligations are those of SEP-1865 as recorded in T02: a resource URI must begin
  `ui://`, and an app declaring `_meta` must declare the profile mime type.
- **isometric serves plain `text/html` and declares no `_meta`.** That is coped with on
  day one under a restrictive default that is never widened, because widening it to
  accommodate one server widens it for all of them.
- Out of scope: events between mounted apps (`add-event-bus`), and writing edits back
  (`add-source-editing`).
