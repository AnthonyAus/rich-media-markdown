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

**A fingerprint does not survive being invented twice.** Testing `_save_document` by computing the
version from Python (`os.path.getmtime() * 1000`) refused saves that should have succeeded: float
seconds multiplied by a thousand do not reproduce Node's `mtimeMs` bit for bit, and
`sameFingerprint` compares exactly. Using the fingerprint **the server itself served** in
`read_document`'s `structuredContent` saves correctly, every time.

That is the shape of the View, so the product is right — but it is worth writing down, because a
staleness check that refuses spuriously is worse than no check: it teaches a person to press
"keep mine" without reading it. A fingerprint has to travel intact from the thing that produced it.


**A card said `view could not start: TypeError` in FreeHand, and it was our bug.** The View sent
MCP's `initialize` as the first half of its handshake. The MCP Apps specification names it
**`ui/initialize`** — a View-to-Host message answered with what the *host* can do — and a host
following it answers anything else `-32601`. FreeHand did exactly that.

**My own test had encoded the wrong name** (`expect(methods).toEqual(["initialize", ...])`), so it
was green while the View was empty in every real host. A fixture can only be as right as the
specification it was written from; asserting the name a constant happens to hold proves nothing.
The tests now assert `ui/initialize`, that `appCapabilities` is carried and empty rather than
invented, and that a host which declines the greeting does not stop us starting.

**The failure also said nothing.** The catch printed `String(error)`, which for a `TypeError` with
no message is the word `TypeError` — the host's actual explanation was thrown away. It now prints
the name and the message. That is the second time in this build that a *diagnostic* hid a real
fault rather than causing one.


**Where it is installed.** `rich-media-markdown` in `~/.freehand/config.json`, persistent, serving
`~/git/myKnowledgePlane/assets/knowledge` — 108 documents across 63 directories, listed in 0.2s.
The skill is **untrusted**: FreeHand grants that at a person's own command, and it has not been.

**The listing has no notion of what is not a document.** Pointed at this repository it returned
`.git`, `dist` and `node_modules`; the knowledge Space is cleaner but carries a `system/` directory
of 165 MB of `.js`, `.ts` and `.map` files that is compiled output rather than knowledge. Neither
is the code misbehaving — no spec says a Space excludes build or dependency directories, so a
Space's shape is entirely what its owner puts in it. Worth deciding whether the server should
decline to list what it can never serve.


**Installing into FreeHand was checked by doing it, and one gap turned up.** The server installs,
answers, publishes its skill and serves its View — FreeHand reads back a `viewer.html` byte for byte
identical to `dist/ui/viewer.html`, and resolves `ui.resourceUri` from the `_meta.ui` every tool
declares.

**The gap, now closed: we never declared `io.modelcontextprotocol/ui`.** We serve
`text/html;profile=mcp-app` and put `_meta.ui` on all five tools, so we are an app server in every
way that matters today — but we do not say so in our capabilities. FreeHand computes a flag from
exactly that (`self.ui`, commented as *"the server acknowledged the MCP Apps extension in its
initialize answer"*) and today **nothing consumes it**, which is why this has not bitten. A host
that starts to gate rendering on that declaration would refuse us while we are serving apps
perfectly well. Declaring it is the honest answer; it is not declared yet.


**FreeHand implements SEP-2640 as a host, and reading it settled two things.** It is the client: it
detects the extension in a server's capabilities, paginates `skills/list`, fetches by `skills/get`,
verifies each file's size and SHA-256 against the manifest, refuses a skill declaring no files or
past 512 files or 16 MiB, and keeps the person's grants under `mcp_skill_trust` — pinning digests so
a later swap can be told from the grant, and quarantining a skill that changed. Our server is on the
other side of that, and now satisfies its gates.

**Then I chased a conformance bug that did not exist.** FreeHand's client calls
`self.request("skills/list", {"cursor": c} if c else None)`, and I read the `None` and concluded it
sent `params: null` — which our server does drop, silently, and which is not legal JSON-RPC anyway.
Its own `request` omits the field when the value is falsy, so the real first page has **no params**.
Reading a caller's argument is not reading the message; I checked the wrong line.


**Skills are a real extension, and I had it wrong.** I concluded there was no skill primitive in
MCP because the SDK has none and the apps extension never mentions one — then the person pointed
at `modelcontextprotocol.io/extensions/skills/overview`, where **SEP-2640 is Final** and the
extension is `io.modelcontextprotocol/skills`.

**The lesson is about where I looked.** I checked the SDK and one extension, found nothing, and
generalised to the protocol. The absence of a thing in the place I checked is not evidence about
the whole. SDK support is still being implemented for this extension, which is exactly why the SDK
said nothing.

Implemented as specified: the extension declared in capabilities, `skills/list` and `skills/get`,
files served through `resources/read`, a manifest of SHA-256 digests and sizes **computed from the
bytes served**, frontmatter preserved, and an unknown URI refused as Invalid params (-32602) —
which the specification names and which I had first got wrong as -32603.

**A codeblock's choice is not persistent** (the person's decision, 2026-12-22). Toggling a
candidate changes **that card instance and nothing else**: it is not written back into the info
string, and it does not mark the document dirty. What loads is the default — the first candidate
the configuration offers for that language, or the one the block names if it names one.

**This reverses part of T08**, which had the toggle mark the document dirty and Save the
person's to press. The reversal is coherent rather than partial: a choice that is never written
would make "unsaved changes" a promise the save cannot keep — the person would press Save and
nothing would change. So the dirty marking goes with the write.

**It is one fence, not one language.** Two `d2` blocks in one document choose independently:
the choice is recorded on the card, so toggling one leaves the other on its own default. A choice
keyed by language would have made the second block inherit the first's — a side effect nobody
asked for and nobody would have looked for.

**It also removes a dependency three tasks were waiting on.** The choice was being held pending
a way to know where a block's source begins in the file; with nothing to write, there is no
offset needed, and `add-source-editing`'s last task is unaffected.

**We are an MCP server *and* an MCP client** (the person's words, settling a fog entry).
Towards the harness we are a server with tools and a `ui://` resource. Towards the servers our
mappings name we are a **client**, because a codeblock's app lives on someone else's server and
nothing can be mounted until we can ask for it. `src/client/pool.ts` is that side: connections
made when first needed and kept, so three diagrams from one server start it once.

`src/mount/loader.ts` joins the two: bytes fetched from a third party's server, served from
ours on the previews origin under a policy set on the response. `test/loader.test.ts` proves it
against a **real child-process server** rather than a stand-in.

**Not settled: how a mount URL reaches the frame.** The frame lives in the harness, and the
pool lives in us, so something has to carry a URL across that boundary. A tool the View calls
would be the natural carrier — but T09 settled our tools as list-and-read, so adding one
reopens a decision rather than filling a gap. Left open rather than assumed.

**The previews origin is a second listener on the same process** (decided by the person, not
assumed by me). `rich-media` opens it beside the stdio server rather than being a second
program, on a port it is given by the operating system, and reports where it is on **stderr** —
stdout belongs to the protocol. When the host disconnects the listener closes with it: an early
version held the port open after its host went away, which a spawned-process test caught and a
reading of the code did not.

**A Space resolves its own name.** On macOS `/var` is a link to `/private/var`, and a Space
named through the link while its paths came out through the target refused *every* reference
as outside itself — found by running the server over a temporary directory rather than by
reading the code. The root is now resolved through the filesystem, because a Space is a place
and a place does not change name because someone reached it by a link. This is the same class
of mistake the test fixtures had already worked around by calling `realpathSync` on their own
temp directories: the tests had been hiding it.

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

Standing decisions added when the shape arrived from the person, 2026-12-22:

- ~~The server runs as `rich-media {markdown|dashboard} mcp`: two variants of one
  codebase.~~ **Retired by T17, 2026-12-23.** A dashboard is a codeblock, not a
  variant, so there is one server, one UI resource and one tool surface.
- **milkdown** (`@milkdown/core` 7.x, ProseMirror-based) renders and edits the
  document, with a viewer/editor toggle in the command bar. `md.js` is not ported as
  a renderer; the rest of T01's verdicts stand.
- This application is both **Host**, for the codeblock apps it renders, and **Guest**,
  facing the harness that mounts it.
- The Host brokers an **Event Bus**: an event from one mounted app becomes a
  `tools/call` on the receiving app's registered tool, with event ids mapped to tools
  in the configuration, per document.
- An event may put a prompt in the harness's composer. It never sends a turn.
- There is **no guest mode**. Mounted in a harness this application is a **View** to
  that harness and a **Nested Host** to the codeblock apps it frames, and both hold at
  once: the specification allows an app to embed further cross-origin frames through
  the origins it declares. Where a harness is stricter than the specification
  requires, a codeblock degrades to its source.
- Documents are reached through a **Storage** interface, mapped to the filesystem at
  first. Git, GitHub and http(s) mounts are later phases. Search uses the tools and
  skills that already exist on that storage rather than a tool of our own.
- `rich-media markdown mcp` is started at a directory such as `assets/knowledge` and
  manages every directory nested inside it and none above. A relative reference
  resolves inside that Space; a directory selects `index.md`.
- **Writing preserves every other byte.** T13 found the reference parser normalises
  CRLF on the way out; the write path must not, because a document we have re-flowed
  has been changed however carefully its fence was parsed.

## The cut

All six are written: each has a proposal, its spec deltas, a design and tasks.
`openspec validate --all` passes. What follows is the cut as decided; the proposals are
the record of it.


Six changes, in this order. The seam test: each can be built and archived without the
next existing. Every spec is a **new** capability — `openspec/specs/` is empty.

| # | Change | Carries | Decided by |
| --- | --- | --- | --- |
| 1 | `add-space-and-storage` | The Space root, containment, the Storage interface, list/read/mount-reference tools | T06, T09 |
| 2 | `add-configuration` | The two merged files, candidate mappings, fault reporting | T03 |
| 3 | `add-document-viewer` | The milkdown shell, tree, command bar, view mode, our own `code_block` schema | T10, T16, T18 |
| 4 | `add-codeblock-apps` | The card, the previews origin, sandboxing, consent, failure states, the chooser and the preference write-back | T02, T04, T05, T07, T08 |
| 5 | `add-event-bus` | Events between mounted apps | T14, T15 |
| 6 | `add-source-editing` | Edit mode, the save path, byte fidelity, staleness refusal | T11, T13 |

**First, and why.** Change 1 is the only one whose correctness is fully observable from
a command line — point it at a directory, refuse an escape above the root, list the
documents, read one, resolve a reference with `index.md` for a directory. No interface.

**Last, and why.** Editing is the write path, and a write path is only dangerous against
files that already render correctly.

**Task granularity.** One verifiable behaviour per task, each naming the ticket it came
from, phrased so that done is observable rather than felt; no scaffolding task without an
observable result; every change ends with its own verification. The apply workflow stops
and asks when a task is unclear, so a task has to be decidable without re-deriving a
decision.

**Left unmapped.** The comment mini-chat (T19) is named in the
first proposal with the room it needs, rather than carried as a placeholder change. The
dashboard (T17) was mapped on 2026-12-23 and became `add-dashboard-canvas`.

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

- [Does milkdown preserve the document?](changes/wayfind-enhanced-markdown/tasks.md):
  no — its code block node holds one attribute, reads only mdast's `lang` and writes
  only `lang` back, so an `app=` token in the info string is discarded on the way in
  and could not be written back. Raw HTML does survive verbatim, and milkdown's own
  `preserveSource` reuses untouched blocks' text.
- [How does the Event Bus carry an event from one app to another?](changes/wayfind-enhanced-markdown/tasks.md):
  the bus rides the specification's own channels rather than inventing a message — an
  app pushes with `ui/update-model-context`, the host delivers with a `tools/call` to the
  receiver's registered tool; every matching app receives it, an event stays inside its
  document, and nothing accepted is reported on the sender's card rather than swallowed.
- [Where does the Codeblock Preference live now?](changes/wayfind-enhanced-markdown/tasks.md):
  our own `code_block` node schema, composed in place of the preset's, reading and
  writing the info string's `meta` alongside `lang` — so the document stays the record,
  T04's encoding stands, and no fork or patched dependency is carried.
- [How does source editing write back to the Space?](changes/wayfind-enhanced-markdown/tasks.md):
  a write happens when the person says save and only in edit mode; our own write is
  recognised by the fingerprint T04 captures; a file that has moved offers a whole-file
  take-mine-or-theirs choice reviewed before the write; undo is the editor's session
  history; and writes go through Storage, which says whether a mount may be written.
- [How is the spec cut into OpenSpec changes?](changes/wayfind-enhanced-markdown/tasks.md):
  six changes from the Space outward, each archivable without the next, with editing
  last because a write path is only dangerous against files that already render.
- [How does the person choose between a codeblock's candidate apps?](changes/wayfind-enhanced-markdown/tasks.md):
  the control sits in the card's bar beside the language and is there before anything
  mounts; a pair reads as two words while a list collapses to a dropdown; one candidate
  carries no control; and toggling marks the document dirty, because it does write to the
  file. Prototype: `prototype/candidate-chooser.html`.
- [Is the `app=` attribute inert to the renderers people actually use?](changes/wayfind-enhanced-markdown/tasks.md):
  inert on evidence — marked, markdown-it, commonmark.js and cmarkgfm, GitHub's own
  parser, all discard everything after the language token, and a control attribute
  behaves the same. The obligation it leaves is byte fidelity on the way back.
- [What does the Workspace Server expose, and how do both roles share one codebase?](changes/wayfind-enhanced-markdown/tasks.md):
  list-documents and read-one through Storage, search left to the tools that already
  exist; a markdown reference mounted by tool or by link under one rule, a directory
  selecting `index.md`; and no guest mode — a View to the harness, a Nested Host to the
  codeblock apps it frames.
- [How is the Space defined, and what bounds it?](changes/wayfind-enhanced-markdown/tasks.md):
  one directory declared at launch; `.md` and `.markdown` are Documents; containment
  is FreeHand's `check_within` ported, following no symlink on the way; anything inside
  may be served while only Documents are editable; links navigate inside and are
  refused outside; and the Space is watched, refusing a refresh over unsaved edits.

- [What does the `rich-media-dashboard` codeblock contain?](changes/wayfind-enhanced-markdown/tasks.md):
  a codeblock with a layout in it, not a variant — cells of grid coordinates holding
  apps named through the configuration or paragraphs read from the Space; a cell is a
  codeblock in its own right, down to the event that carries it; read-only as to
  content, draggable as to placement in Edit Mode; and no focus and no second server.

## Not yet specified

<!-- in-scope fog: questions we can feel but cannot yet state sharply. Each patch
     graduates into a ticket when the frontier reaches it. -->

- Whether a Codeblock Language with no Codeblock App mapped falls back to plain
  highlighting forever. Narrowed 2026-12-22: `rich-media-dashboard` is known to grow
  a built-in renderer, so the question is about every other language.
- What a board owes a person who changes monitors. T17 settled the canvas itself and
  answered "adaptive" by making coordinates grid units, so a display changes the
  drawing and not the file; what a second named layout would cost is still unasked.
- What an app must implement to take part in the bus, and whether that is a fact about
  the app or about the configuration: T15 settled that apps declare nothing and the
  standard's push channel carries the event, which leaves `oncalltool` for every mapped
  tool as an authoring obligation nobody has written down yet.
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
- What a **Storage** mount other than the filesystem owes us: whether containment,
  watching and the write path mean the same thing against a git host or an http origin,
  and what a document that exists only in a mount does to T04's read-check-write rule.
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

- ~~The rich (WYSIWYG) editor~~ — **reinstated 2026-12-22.** Charting ruled it out
  as a follow-on change; the person chose milkdown, which is a rich editor, so it is
  back in scope and T16 carries the fidelity question that ruling deferred.
- **The preview drawer** — FreeHand's clip-a-widget-out-to-a-drawer pattern,
  settled as a later phase behind the inline card.
- **Writing documents from a chat host** — settled as read-only for the Workspace
  Server; host-side writes are a separate trust decision.

- **A line-by-line merge of a document that has moved underneath.** T11 settled that
  v1 offers a whole-file take-mine-or-theirs choice with review, and put the merge
  itself in a later phase.
