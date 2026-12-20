# Map: Enhanced Markdown MCP App

Labels: `wayfinder:map`

## Destination

A spec to hand off: OpenSpec change proposals under `openspec/changes/`, each with
its specs, design and tasks, complete enough that someone can implement v1 without
further discovery. Wayfinder plans; it does not build.

## Notes

Domain: a viewer/editor for a directory of Markdown documents that also hosts other
servers' MCP applications inside those documents. Vocabulary is settled in
`GLOSSARY.md` at the repo root — read it before naming anything, and write terms
back to it the moment they settle. Prefer "codeblock" to "fence" everywhere.

Skills every session should consult: `grilling` and `domain-modeling` for any
decision ticket; `research` for research tickets; `prototype` for the toggle ticket;
the `openspec-*` skills when the map's destination is reached.

Standing decisions taken while charting (these are constraints, not open questions):

- Stack is TypeScript/Node end to end.
- One codebase serves both roles: the standalone app over the **Space**, and the
  **Workspace Server** that offers the **Space** to a chat host.
- Code taken from Microsoft FreeHand (MIT) is attributed the way
  `THIRD_PARTY_NOTICES.md` does there.
- Reuse is porting, not forking: FreeHand is Python plus a vanilla-JS web tier.

Read the map at low resolution, then zoom a ticket. Open tickets are not listed
here; the frontier is the open, unblocked, unclaimed children.

## Decisions so far

<!-- one line per closed ticket: gist, then the link that holds the detail -->

## Not yet specified

<!-- in-scope fog: questions we can feel but not yet state sharply -->

- What happens when a **Document** changes underneath us — an external editor, a
  git checkout, a sync client — while it is open here, and while a
  **Codeblock Preference** write is in flight.
- Whether a **Codeblock Language** with no **Codeblock App** mapped falls back to
  plain highlighting forever, or grows a built-in renderer for the common cases.
- Cost at scale: a document with a dozen mounted apps, or a very large document.
  When lazy mounting or virtualisation becomes a requirement rather than a worry.
- How theming, narrow layouts and accessibility behave once real apps are in frames.
- How this thing is installed and shipped once two roles share one codebase.
- What "done" means for testing: which of these behaviours are pinned by tests and
  which are judged by hand.

## Out of scope

Ruled beyond the destination, closed to the frontier. These return only as fresh
efforts if the destination is redrawn.

- **The rich (WYSIWYG) editor.** Charting settled it as a follow-on change rather
  than part of v1: markdown round-trip fidelity is a problem worth its own map.
- **The preview drawer.** FreeHand's clip-a-widget-out-to-a-drawer pattern, settled
  as a later phase behind the inline card.
- **Writing documents from a chat host.** Settled as read-only for the
  **Workspace Server**; host-side writes are a separate trust decision.
