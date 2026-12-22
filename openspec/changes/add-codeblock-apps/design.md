# Design

## Context

Four tickets bear on this change and one of them is a correction.

- **T02** established that the framing architecture is ours to choose: the specification
  "does not require Hosts to use any one particular framing mechanism", and FreeHand's
  design doc overstates its own obligation. What *is* binding: a resource URI begins
  `ui://`, and an app declaring `_meta` declares the profile mime type.
- **T05** settled the sandbox: one frame, one server, a host-controlled endpoint on the
  previews origin serving real CSP headers, an app owning its own assets, a grant per
  card, and a size cap left provisional.
- **T07** settled that the hook is a marker rather than knowledge in the renderer, that
  cards mount on scroll into view, that rendering a codeblock is not opening an
  entrypoint, and that consent is asked once per server.
- **T08** settled the chooser from a prototype: the control in the card's bar, present
  before mounting; a pair for two, a dropdown beyond; nothing for one.
- **Your correction, 2026-12-22:** there is no guest mode. Mounted in a harness this
  application is a View to that harness and a Nested Host to the apps it frames, and the
  specification allows the nested framing (`apps.mdx:2042`).

## Goals / Non-Goals

**Goals:**
- A document whose diagrams are alive, with the choice of which diagram living in the
  file rather than in our database.
- A sandbox that is right by default and does not bend for one server.
- Failure that says what to do, because most of the time something will fail.

**Non-Goals:**
- No events between mounted apps — `add-event-bus`.
- No writing on the person's behalf beyond the preference they chose; the save path is
  `add-source-editing`.
- No view-state persistence.
- No preview drawer, which is a later phase and out of scope for the whole map.

## Decisions

**The preference lives in the document.** A choice recorded in a database is invisible
to everyone else who reads the file, cannot be committed with the Space, and cannot be
reviewed. A bare token in the info string is visible in a diff, survives a clone, and
costs nothing: T13 proved five renderers discard everything after the language token,
with a control attribute behaving identically.

**A vanished app's attribute is left alone.** Removing it would be us editing someone's
document to fix our configuration. The card can report the fault; the file is theirs.

**The restrictive default is never widened.** isometric serves plain `text/html` with no
`_meta`. Widening the policy to accommodate it widens it for every app that follows, and
the accommodation would be invisible by the time it mattered. The app is mounted under
the default and coped with there.

**One frame, one server.** A shared frame would mean one server's failure taking down
another's card, one grant covering two apps, and a CSP that satisfies the union of both.
Separate frames make each card's failures its own.

**The cap is 5 MiB and is pinned here.** T05 called it provisional and T12 did not
settle it; a provisional number nobody pins becomes the number forever. openflowkit's
own 1 MiB SVG cap is the precedent for having one at all.

**Consent is per server, not per app.** Asking per app would mean asking again for every
diagram in a document from the same server, which teaches people to click through it.
Per server it is asked once and means something.

**Lazy mounting, then permanence.** Mounting on scroll keeps a long document from
running every tool it contains; staying mounted once mounted keeps a card from redrawing
as someone scrolls past it. Teardown only when the document goes, and only after the app
has been told.

## Risks / Trade-offs

- **A harness may be stricter than the specification.** Our nesting is lawful, but a
  host is free to refuse nested frames. The fallback is a card that shows its source
  rather than a failure, and that is the behaviour T09 settled.
- **`preserveSource` and our own `code_block` node interact.** The info string carries
  the preference, so a milkdown upgrade that changes what a code block preserves would
  silently drop choices. The round-trip test in `add-document-viewer` is the guard.
- **Porting `html_preview.py` carries its assumptions.** It was written for a Python
  preview server with a different grant model; the grants here are per card and the
  CSP composer has to be re-derived rather than copied.
- **Five failure states is not all of them.** The ones named are the ones T07 could
  imagine; an app that loads and then hangs is not among them, and a card that neither
  fails nor renders is the worst case left open.
