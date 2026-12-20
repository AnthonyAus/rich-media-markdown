# Map: Enhanced Markdown MCP App

The low-resolution view of one effort, loaded once per session. Labels:
`wayfinder:map`. Operated as described in `ISSUE-TRACKER.md`; tickets live as
tasks in `openspec/changes/wayfind-enhanced-markdown/tasks.md`, and open tickets
are not listed here — they are found by reading that file.

## Destination

A spec to hand off: OpenSpec change proposals under `openspec/changes/`, each with
its specs, design and tasks, complete enough that someone can implement v1 without
further discovery. Wayfinder plans; it does not build.

## Notes

Domain: a viewer and editor for a directory of Markdown documents that also hosts
other servers' MCP applications inside those documents. Vocabulary is settled in
`GLOSSARY.md` at the repo root — read it before naming anything, and write terms
back to it the moment they settle. Prefer "codeblock" to "fence" everywhere.

Skills every session should consult: `grilling` and `domain-modeling` for any
decision ticket; `research` for research tickets; `prototype` for the toggle
ticket; the `openspec-*` skills once the destination is reached.

Standing decisions taken while charting — constraints, not open questions:

- Stack is TypeScript/Node end to end.
- One codebase serves both roles: the standalone app over the Space, and the
  Workspace Server that offers the Space to a chat host.
- Code taken from Microsoft FreeHand (MIT) is attributed the way its
  `THIRD_PARTY_NOTICES.md` does.
- Reuse is porting, not forking: FreeHand is Python plus a vanilla-JS web tier.

## Decisions so far

<!-- the index: one line per resolved ticket — the gist, then the task that holds
     the detail. A decision lives in exactly one place, so never restate one here. -->

- [How is the Codeblock Preference encoded, and who is allowed to write it?](changes/wayfind-enhanced-markdown/tasks.md):
  a bare `app=<name>` token in the info string, written by the viewer or the source
  editor into the document itself, never by the Workspace Server; absence means
  never chosen, a write is read-check-write and refused when the file has moved,
  and an attribute naming a vanished app is left alone.

- [What exactly do we take from FreeHand, and in what form?](changes/wayfind-enhanced-markdown/tasks.md):
  port, never fork — `md.js` near-verbatim minus its brand icons, the bridge's
  protocol with its transport rewritten, the previews origin's design in Node, and
  FreeHand's MCP client left behind for the official TypeScript SDK.
- [What does a host owe an MCP application, and where does each obligation land?](changes/wayfind-enhanced-markdown/tasks.md):
  twenty-one obligations cited by line in the specification; the framing
  architecture is ours to choose rather than FreeHand's, our first document already
  breaks the mime-type rule, and rendering a document is not automatically the user
  action an entrypoint needs.

- [What is the configuration file's shape, and where does it live?](changes/wayfind-enhanced-markdown/tasks.md):
  two merged files — servers and secrets at the person level, codeblock mappings in
  the Space — holding servers in the ecosystem's own shape; a candidate names a
  resource URI rather than a tool, because isometric declares no tool metadata;
  config order is the order, and the file stays the record with a form over it.

- [What does a mounted app receive as its input?](changes/wayfind-enhanced-markdown/tasks.md):
  the host makes the call and pushes the arguments and result to the view, with an
  argument mapping declared per candidate and no conventional key; mounting needs no
  tool but feeding does, so a mapping pointing at an app that takes no input is
  reported rather than faked — which means `d2` needs a source-accepting tool on the
  app side before isometric can render a fence.

- [How does the renderer hold an app inside a codeblock?](changes/wayfind-enhanced-markdown/tasks.md):
  a marker in the markup rather than knowledge in the renderer; the card shows its
  source first and mounts over it; cards mount on scroll into view; consent is asked
  once per server; five failure states, each naming its cause, with source always
  available; and a card takes the height its app reports up to a cap.

- [How do we build the sandbox and previews origin?](changes/wayfind-enhanced-markdown/tasks.md):
  one frame and one server — a host-controlled endpoint on the previews origin
  serving the app's bytes under real CSP headers, not FreeHand's two frames; apps own
  their own assets; a grant per mounted card; capped twice at 5 MiB provisionally;
  `viewState` not advertised; and a card that stays mounted until the document goes.

- [How is the Space defined, and what bounds it?](changes/wayfind-enhanced-markdown/tasks.md):
  one directory declared at launch; `.md` and `.markdown` are Documents; containment
  is FreeHand's `check_within` ported, following no symlink on the way; anything inside
  may be served while only Documents are editable; links navigate inside and are
  refused outside; and the Space is watched, refusing a refresh over unsaved edits.

## Not yet specified

<!-- in-scope fog: questions we can feel but cannot yet state sharply. Each patch
     graduates into a ticket when the frontier reaches it. -->

- Whether a Codeblock Language with no Codeblock App mapped falls back to plain
  highlighting forever, or grows a built-in renderer for the common cases.
- Several roots in one Space — `docs/` beside `notes/` — and what a link or a
  relative image means when a document could belong to more than one of them. T06
  chose one root at launch; this is what a second would cost.
- How many frames a document may hold before memory becomes the binding constraint.
  T05 keeps cards mounted once mounted and T07 mounts them on scroll, so the ceiling
  is now a question of numbers rather than of architecture.
- Cost at scale: a document with a dozen mounted apps, or a very large document.
  When lazy mounting or virtualisation becomes a requirement rather than a worry.
- How theming, narrow layouts and accessibility behave once real apps are in
  frames.
- How this thing is installed and shipped once two roles share one codebase.
- What "done" means for testing: which behaviours are pinned by tests and which
  are judged by hand.
- What "remembered" consent per server means over time: whether it survives a
  changed server command, a changed configuration, or a document from elsewhere, and
  whether a person can revoke it. T07 settled that it is asked once; not for how long.
- Whether the two apps we intend to mount grow tools that accept a fence's source,
  and what shape those tools take. T14 ruled the host's side honest without them;
  whether to build them is work on those servers, and this map only records that
  `d2` has no renderer until one exists.

## Out of scope

Ruled beyond the destination, closed to the frontier. These return only as fresh
efforts if the destination is redrawn.

- **The rich (WYSIWYG) editor** — settled as a follow-on change rather than part
  of v1; markdown round-trip fidelity is a problem worth its own map.
- **The preview drawer** — FreeHand's clip-a-widget-out-to-a-drawer pattern,
  settled as a later phase behind the inline card.
- **Writing documents from a chat host** — settled as read-only for the Workspace
  Server; host-side writes are a separate trust decision.
