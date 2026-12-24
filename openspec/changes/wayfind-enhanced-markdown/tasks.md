# Tasks

The tickets of the wayfinding effort. Each task is one decision, sized to a single
agent session. A ticket carries its type (`research` AFK, `prototype` HITL,
`grilling` HITL, `task` HITL or AFK), its state, and what blocks it; the question
is beneath it. Resolving means recording the decision under the task, ticking it,
and indexing the gist from `openspec/MAP.md`. The frontier is the open, unblocked,
unclaimed tasks — the first one that qualifies is next. Never resolve more than
one ticket per session, research tickets excepted.

## 1. Wayfinding tickets

- [x] 1.1 **T01 — What exactly do we take from FreeHand, and in what form?**
  - Type: research (AFK). Blocked by: nothing.
  - Inventory the four candidate pieces and answer for each — take as-is, port,
    rewrite, or leave behind — and what it costs: `src/freehand/web/md.js` (is it
    separable from FreeHand's app state, and how much does a document viewer
    need?), `src/freehand/web/app.js` (`WidgetBridge`, `mountWidget`, the
    `ui/initialize` and `ui/notifications/size-changed` conversation),
    `src/freehand/html_preview.py` (per-instance grants, CSP composition, size
    ceilings), `src/freehand/mcp.py` (JSON-RPC client, how it declares the
    extension). Also settle where attribution lives here, given
    `THIRD_PARTY_NOTICES.md` already tracks third-party works inside `md.js`.
  - Findings land on a throwaway `research/freehand-reuse-inventory` branch,
    never merged; this task keeps a pointer to them.

    **Decision.** Resolved 2026-12-20. Findings: branch
    `research/freehand-reuse-inventory`, file `docs/research/freehand-reuse-inventory.md`
    (not merged; read it off that branch).

    Port, do not fork. Per piece:

    - `md.js` — **port near-verbatim** as a TypeScript module, exporting `markdown`,
      `diffHtml`, `highlight`, `codeBlock`. It has no DOM, network or FreeHand
      references at all, so the port is a wrapper, not a rewrite. **Drop
      `BRAND_PATHS`**: the Simple Icons paths for code hosting services have no use
      in a document viewer, and dropping them drops a CC0 licence obligation.
    - `WidgetBridge` — **port the protocol, rewrite the transport**. The ~180 lines
      of `ui/` message handling are the asset; the calls into FreeHand's
      authenticated API (`/api/mcp/call`, `/api/mcp/answer`, `/api/mcp/allow`,
      `/api/open-link`) are not, and none of its session, toast or dialog helpers
      survive into a document viewer.
    - `html_preview.py` — **port the design, rewrite in Node**: the previews origin,
      per-instance grants, and the CSP composer that builds a header from the
      domains a server declared. The Python is `http.server`; in Node it is
      `node:http` and a Map.
    - `mcp.py` — **leave behind**. The official `@modelcontextprotocol/sdk`
      (1.32.1, already in this ecosystem) types `capabilities.extensions`, so the
      client is a dependency rather than a port. Two things stay ours: declaring
      the extension, and capping what `resources/read` returns.

    Attribution follows FreeHand's own `THIRD_PARTY_NOTICES.md`: keep the MIT
    copyright for anything vendored. `file-icons.js` (Apache-2.0) is the app
    shell's question, not this one.

    **Superseded in part, 2026-12-22.** The person chose **milkdown**
    (`@milkdown/core` 7.x) to render and edit the document, so `md.js` is *not*
    ported as a renderer — two renderers for one document would be two opinions about
    what it looks like, and that would show as content moving when the mode changes.
    The other three verdicts stand: the bridge's protocol with its transport rewritten,
    the previews origin's design in Node, and FreeHand's MCP client left behind for the
    official SDK. T16 asks what milkdown costs in return.

- [x] 1.2 **T02 — What does a host owe an MCP application, and where does each obligation land?**
  - Type: research (AFK). Blocked by: nothing.
  - We are the Host in SEP-1865 terms: untrusted HTML from another server runs in
    a frame we control, in an app that can read the person's files. Produce the
    obligation list from the primary sources and map each to the component that
    must satisfy it. Read FreeHand's
    `openspec/changes/add-mcp-apps-ui/design.md` against the spec rather than
    trusting it, and note where they disagree. Answer explicitly: the sandbox
    proxy and origin separation, CSP built from a server's declared domains, the
    rule about sending nothing before the view's `initialized` notification,
    `hostContext.containerDimensions`, and what a server declaring no CSP gets.
  - Check the apps we intend to mount: `openflowkit/mcp-server/src/lib/card.ts`
    declares `_meta.ui.resourceUri` and a CSP; `isometric mcp-app/mcp/server.mjs`
    serves a `text/html` resource without declaring the extension. Cope with
    servers that declare nothing.
  - Findings land on a throwaway `research/sep1865-host-obligations` branch,
    never merged; this task keeps a pointer to them.

    **Decision.** Resolved 2026-12-20. Findings: branch
    `research/sep1865-host-obligations`, file `docs/research/sep1865-host-obligations.md`
    (not merged; read it off that branch).

    Twenty-one obligations, cited by line in the specification
    (`modelcontextprotocol/ext-apps`, `specification/draft/apps.mdx`), each mapped
    to the component that owes it. Three conclusions carry forward:

    1. **The framing architecture is ours to choose.** FreeHand's design doc claims
       a host "MUST put a sandbox proxy between the page and the view"; the
       specification says the opposite — it "does not require Hosts to use any one
       particular framing mechanism", and both the single- and double-iframe flows
       are non-normative examples. What is mandatory is obligations 8–12: an iframe,
       a different origin, the two sandbox flags, silence before
       `ui/notifications/initialized`, and a host-served document carrying real CSP
       headers. T05 therefore chooses between two lawful shapes instead of
       inheriting one.
    2. **Two obligations bind the codeblocks directly**, and neither is about the
       frame: a UI resource URI must start with `ui://`, and its mime type must be
       `text/html;profile=mcp-app`. Our first document already breaks the second —
       isometric serves plain `text/html` and declares no `_meta.ui` at all — so
       coping with an undeclared server is a day-one requirement, landing on the
       spec's restrictive default, never on a widened one.
    3. **Rendering a document is not automatically a user action.** The spec forbids
       opening an entrypoint except on one, and forbids a view or server triggering
       it. Whether rendering the codeblocks of an opened document counts has to be
       settled deliberately in T07, not assumed.

    Also settled here and handed on: obligation 18 (a host must send
    `ui/resource-teardown` before tearing a View down — the one that bites when a
    card unmounts) and obligation 19 (whether we advertise `viewState` at all, and
    if so where its store lives) both belong to the bridge, so they are T05's.

- [x] 1.3 **T03 — What is the configuration file's shape, and where does it live?**
  - Type: grilling (HITL). Blocked by: nothing.
  - Charting settled two levels: MCP servers declared once (name, transport,
    command or URL), and Codeblock Languages mapped to the candidate Codeblock
    Apps those servers offer. Several languages may share a server, and server
    credentials must not be duplicated per language.
  - From T04: a language's candidates need a stable order, because the first one
    is what renders before any Codeblock Preference exists.
  - Settle the schema and its validation; where the file lives (inside the Space,
    in the person's config directory, or discoverable from either); whether
    secrets belong in it; how a candidate's display name is derived from the tool
    offering the UI resource; and what the config interface edits — the same file
    by hand, or a form that writes it. Also settle that a mapping whose server is
    unreachable at load shows as unavailable rather than breaking the document.

    **Decision.** Resolved 2026-12-20.

    1. **Two files, merged.** Servers and anything secret live at the person level;
       Codeblock Language mappings live in the **Space**, so a clone carries them.
       The **Space** wins where both speak of the same thing. Provisional names,
       which T12 pins: person level `~/.config/markdown-mcp/config.json`, **Space**
       level `markdown-mcp.json` at the **Space** root.
    2. **Server entries use the ecosystem's shape**, not one of ours:
       `name → { command, args, env, cwd }` or `name → { url }`. A block copied
       from `.mcp.json` or FreeHand's `config.json` pastes straight in — all three
       servers in `~/.freehand/config.json` already sit in that shape. `env` values
       may reference environment variables; they do not hold literals.
    3. **A candidate names a resource URI, plus the server that owns it.** This is
       forced by the two apps we intend to mount: openflowkit hangs
       `_meta.ui.resourceUri` on a tool, while isometric declares no `_meta` on any
       of its tools and offers only `ui://d23d/isometric-scene`. Tool metadata is
       confirmation, never a requirement. This also carries T02's two obligations
       as validation: a URI must start with `ui://`, and a mime type of plain
       `text/html` is accepted rather than refused, because isometric serves it and
       must render on day one.
    4. **Config order is the order**, and the first candidate is the fallback T04
       left open. A display name comes from the resource's `title`, falling back to
       the server name, with an optional `title` on the candidate overriding both.
    5. **The file is the record; the interface is a form over it.** It validates as
       the person types, writes atomically through the read-check-write path T04
       settled, and leaves a raw editor for anything the form does not model.
    6. **Faults are reported where they bite.** An unknown server name, an
       unreachable server and an unreadable resource are each reported against the
       codeblocks that need them — once at load and again on the card. Every other
       language still renders, so a typo never locks the viewer out.

    **Handed on.** T14 asks what a mounted app is given, which the candidate rule
    makes sharp. T05 owes the bridge, T07 the card, T12 the file names.

- [x] 1.4 **T04 — How is the Codeblock Preference encoded, and who is allowed to write it?**
  - Type: grilling (HITL). Blocked by: nothing.
  - The most load-bearing decision in the effort. Charting settled that the
    person's choice of Active Codeblock App is written back into the document
    itself rather than kept beside it, so it survives git, clones and other
    editors — which means viewing a document can write to it.
  - Settle the exact encoding in the info string and the rule that a renderer not
    understanding it still reads the block as plain content of that language;
    whether the write happens on toggle only and whether it is ever batched; who
    may write (viewer, source editor, and nobody from the Workspace Server) and
    what happens when two writers race; how a write is made safe — atomic
    replace, everything else in the file preserved byte-for-byte, and behaviour
    when the file changed underneath; and whether an unknown app name is refused,
    kept or cleaned up.
  - Test the encoding against real documents: nested ticks, a language already
    carrying attributes, an indented block inside a list, a block inside HTML.
  - Type: grilling (HITL). Blocked by: nothing. Resolved 2026-12-20.

    **Decision.**

    1. **The encoding** is a bare `key=value` token after the language:
       ` ```d2 app=isometric `. The key is `app`; the value is the candidate's name
       exactly as the configuration names it, unquoted, with no spaces in it. The
       rule that comes with it: a renderer that does not understand the attribute
       still reads the block as plain content of its language. Precedent is
       already in the documents this project's people keep — `filename=` and
       `nonumber` in bare form, marimo's heavier `{.marimo hide_code="true"}`
       rejected.
    2. **Absence means never chosen.** Opening a document writes nothing. The
       viewer renders the configuration's first candidate for that language and
       records nothing until the person toggles.
    3. **The toggle edits the document, not the file.** It saves immediately only
       when the document has no other unsaved changes; otherwise the choice rides
       along with the next save.

       **Refined by T11, 2026-12-22.** A toggle made in view mode does not write at
       all: it marks the document dirty and waits for an explicit save, and the warning
       at window close is the moment it can be saved. T11's rule is the one that holds —
       nothing is written unless someone has said save.
    4. **Writers are the viewer and the source editor.** The Workspace Server never
       writes. When a document cannot be written — read-only, outside the Space,
       or a failed write — the toggle still shows, the choice is kept for the
       session, and the app says plainly that it is not recorded.
    5. **A write is read-check-write.** Size and mtime are captured when the
       document is opened; if either has moved the write is refused and the
       document refreshed rather than clobbered. Writes go to a temporary file and
       are renamed into place, with every other byte of the document preserved.
    6. **An attribute naming a vanished app is left alone.** Never stripped, never
       cleaned up on someone's behalf: the codeblock shows as unavailable and the
       person chooses again or edits the document themselves.

    **Invalidated in part, 2026-12-22.** T16 found that milkdown drops the info
    string's `meta` on parse and writes only `lang` back, so this encoding cannot
    survive a round trip through the editor. Everything else in this decision stands —
    who writes, when, and how a write is made safe.

    **Resolved by T18, 2026-12-22.** T18 chose our own `code_block` node schema, which
    reads and writes the info string's `meta` as well as its `lang`. The encoding is
    unchanged, so nothing is migrated and the document remains the record.

    **Handed on.** T03 must give a language's candidates a stable order, since the
    first is the fallback; T07 owns what renders before a choice exists; T08 the
    toggle's shape; T11 the save path and what a refused write does next; T12 the
    cut. T13 verifies the encoding's inertness rather than assuming it.

- [x] 1.5 **T05 — How do we build the sandbox and previews origin?**
  - Type: grilling (HITL). Blocked by: T01, T02.
  - From T02: the framing architecture is ours to choose, so decide between the
    single-iframe and double-iframe shapes rather than inheriting FreeHand's. Also
    decide obligation 18 (`ui/resource-teardown` before any teardown) and
    obligation 19 (advertise `viewState`, or not).

    **Decision.** Resolved 2026-12-20.

    1. **One frame, one server.** A single iframe whose `src` is an endpoint we
       control on the previews origin, serving the app's bytes with real CSP headers —
       the specification's own "more performant" example. Our bridge postMessages
       directly to the view, which already speaks the protocol. It meets every
       mandatory obligation with one frame instead of FreeHand's two: an iframe, a
       different origin, `allow-scripts allow-same-origin`, silence before
       `initialized`, and a host-controlled document whose CSP arrives as a response
       header. The double-iframe architecture was chosen by FreeHand under a
       requirement the specification no longer imposes.
    2. **Apps are responsible for their own assets.** They anchor their paths and
       declare their domains, the way isometric's server already rewrites root-relative
       paths against its own origin. We allow declared domains and report an asset
       that 404s on the card, rather than proxying third-party traffic through our
       server or blocking cross-origin fetches outright.
    3. **A grant per mounted card.** A random token on the previews origin, dropped
       when that card is torn down and at shutdown, never shared with another card or
       with a file-preview grant — so a stale or hostile app keeps no live URL once
       its card is gone.
    4. **Capped twice**: on the read and again on the serve, defaulting to 5 MiB,
       configurable at the person level, with T12 to pin the number. A page of diagram
       HTML is not a 15 MiB thing, and capping only the read would leave the serve
       open.
    5. **`viewState` is not advertised in v1.** Apps check `hostCapabilities` and carry
       on without it. Not advertising removes eleven obligations rather than meeting
       them, nothing in the use case needs an app to remember anything across a reload,
       and it can be added later without changing what an app sees today.
    6. **A card stays mounted once mounted.** Teardown happens when the document closes
       or is switched away from, or when the person removes the app — and each teardown
       sends `ui/resource-teardown` first, as T02's obligation 18 requires. Unmounting
       on scroll-out would undo T07's lazy mounting, since scrolling back would re-mount
       and re-call the tool.

    **Handed on.** T08 designs the card these frames live in; T09 faces the same
    architecture in the guest role, where our own codeblock apps have nowhere to mount.
  - Charting settled on honouring the host's obligations properly rather than
    shipping a bare sandboxed iframe: untrusted HTML runs in an app that can read
    the person's files, and this is the expensive mistake to make.
  - With the inventory and obligation list in hand, decide whether we run a
    second loopback origin as FreeHand does, how grants are issued and revoked
    per mounted instance, how the CSP is composed from declared domains, the
    default for a server declaring nothing, and the size ceilings. Then decide
    what this costs in a TypeScript/Node app that is not FreeHand — including
    whether the ported client and the previews server can be one component.

- [x] 1.6 **T06 — How is the Space defined, and what bounds it?**
  - Type: grilling (HITL). Blocked by: nothing.
  - The Space is the one boundary everything else respects: nothing the app shows,
    edits or writes lives outside it.
  - Settle how it is declared and at what point (launch argument, config file,
    discovery); whether one or several roots; which files count as Documents and
    which are merely carried (images, attachments); how paths are checked so a
    crafted document cannot reach outside the Space — FreeHand's `md.js` makes
    local links buttons whose paths are checked by the server, so the check needs
    a home; whether Documents are watched for external change; and how relative
    links and images resolve.

    **Decision.** Resolved 2026-12-20.

    1. **One directory, declared at launch**, with the Space-level configuration file
       found at its root — which only works because there is one root to find it in.
       Several roots go to the fog: it multiplies every path check and every link
       resolution, and no document in the use case needs it yet.
    2. **`.md` and `.markdown` are Documents**, with the extension list overridable in
       the Space-level configuration. Nothing that merely parses as markdown is opened
       by accident.
    3. **Containment is `check_within`, ported**: lexical containment plus a
       name-by-name `lstat` walk that follows no symlink or reparse point on the way,
       the root resolved once, and the final name allowed to be anything since it is
       not followed. FreeHand's is ninety-two lines of standard-library Python. A
       `resolve()`-then-prefix test is the classic escape: one symlinked subdirectory
       inside a document collection walks out to anywhere on the disk, and a document
       we opened is exactly what could contain one.
    4. **Anything inside the Space may be served as an asset; only Documents are
       editable.** The boundary that matters is write access, not read access. The file
       tree hides dot-directories and `node_modules` by default, overridable.
    5. **Links are navigable and checked.** A link resolving inside the Space opens
       that Document; one resolving outside is refused with a message; `http(s)` opens
       as usual; `file://` and every other scheme is refused.
    6. **The Space is watched.** A changed Document refreshes when it is clean; when it
       holds unsaved edits the refresh is refused and the person told. A viewer that
       silently shows a stale document is worse than one that says it changed, and
       discarding work to satisfy a checkout is the one outcome T04 exists to prevent.

    **Refined, 2026-12-22.** The **Space** is what `rich-media markdown mcp` is started
    at — a directory such as `assets/knowledge` — and it manages every directory nested
    inside it and none above. Documents are reached through the **Storage** interface
    rather than the filesystem directly, so a git or http mount can stand behind it in a
    later phase.

    **Handed on.** T10 the shell, which now has a bounded Space to lay out; T11 the
    save path, whose staleness rule this confirmed from the other side.

- [x] 1.7 **T07 — How does the renderer hold an app inside a codeblock?**
  - Type: grilling (HITL). Blocked by: T01.
  - From T01: what the ported renderer already gives us, and what the codeblock
    hook has to add on top of it.
  - From T02: does rendering the codeblocks of an opened document count as the user
    action the specification requires before an entrypoint is opened? Settle it
    here rather than inheriting an assumption.

    **Decision.** Resolved 2026-12-20.

    1. **The hook is a marker, not knowledge.** The renderer marks a codeblock whose
       language has candidates — `data-lang` plus a marker on the `.code` container it
       already emits — and a separate layer mounts views into those containers. The
       renderer stays pure: escaped markup out, no knowledge of apps. FreeHand already
       works this way, delegating by querying `.code` and `button.closest(".code")`.
    2. **A card shows its source first**, with the app mounting over it when ready.
       The source is always true, so every failure path degrades to the same thing for
       free and there is no skeleton to design.
    3. **Cards mount when they scroll into view**, with a generous margin. A document
       with forty `d2` blocks must not spawn forty frames and forty tool calls before
       a line is read.
    4. **Rendering a codeblock is not opening an entrypoint.** Entrypoints are
       server-declared affordances of a host's own UI, typed `global` or `thread`; we
       render a resource with data we pass, so ordinary tool-call handling applies and
       the specification leaves consent to us. Consent is therefore **asked once per
       server and remembered**, the way FreeHand's allow dialog works — not per card,
       which teaches people to click through it, and not never, which lets a document
       opened elsewhere reach the network in silence.
    5. **Five failure states, each naming its cause and its fix**: no candidates mapped
       for that language; server configured but unreachable; resource unreadable; app
       takes no input; app errored. Every card carries a permanent "show source"
       toggle regardless of state, so a document is fully readable with every app
       broken.
    6. **A card takes the height its app reports, up to a cap**, scrolling inside beyond
       it. An unbounded card makes a document with three diagrams unscrollable.

    **Handed on.** T05 builds the frame and the teardown that state 5's errors arrive
    through; T08 designs the toggle over candidates that not all of these states allow.
  - Charting settled that a rendered app sits inline, replacing its Codeblock in
    the document flow as a card — not in a drawer, which is a later phase.
  - With the reuse inventory in hand, decide how the ported renderer recognises a
    Codeblock whose language is mapped, what the card is before its app answers,
    and what shows when the app cannot run: no server configured, no candidate
    mapped, server down, app errored, or the Active Codeblock App no longer among
    the candidates. The document must stay readable through all of them. Also
    decide eager versus on-scroll mounting, and what the card does to document
    height as apps size themselves.

- [x] 1.8 **T08 — How does the person choose between a codeblock's candidate apps?**
  - Type: prototype (HITL). Blocked by: T03, T04.
  - A question of how it looks and behaves, so it is worked as a prototype with
    the person in the loop rather than argued on paper.
  - Build the smallest thing that answers it: a Document containing a Codeblock
    with two candidate apps (openflowkit's viewer and the isometric scene, both
    already local), a visible choice between them, and the Codeblock Preference
    written back into the info string on change. Answer where the control sits on
    the card and whether it is visible before the app answers; how the candidate
    list is presented at two candidates versus five; what "no app mapped yet"
    looks like; and whether toggling feels like viewing or like editing, given it
    writes to the file. Link the prototype as an asset from this task.

    **Decision.** Resolved 2026-12-22 from the prototype, which the person saw in Chrome
    and accepted: `prototype/candidate-chooser.html`.

    1. **The control sits in the card's bar, beside the language, and is present before
       anything mounts.** A block with two candidates is readable before it is mounted, so
       the choice is not hidden behind an act.
    2. **Two candidates show as a segmented pair; more than two collapse to one dropdown.**
       The break is at three: a pair is two words side by side, a list of five is not.
    3. **A single candidate carries no control at all** — it simply mounts, since there is
       nothing to choose and a control with one option is noise.
    4. **"No app mapped" says so and names the fix**, rather than rendering a card that
       looks broken. Silence would leave the person thinking the block had failed.
    5. **Toggling reads as editing, not as viewing.** It marks the document dirty, Save is
       the person's to press, and closing without saving warns them (T11). That is the
       honest reading of a control that writes to the file, and pretending otherwise would
       make the preference a silent change to their document.

    **What the prototype did not settle.** It mounts nothing: the frames stand in for
    isometric and openflowkit, so a card's height, its loading state and its failures
    remain T07's and T05's. It shows the write-back but not T04's read-check-write refusal.

- [x] 1.9 **T09 — What does the Workspace Server expose, and how do both roles share one codebase?**
  - Type: grilling (HITL). Blocked by: nothing.
  - From the person, 2026-12-22: the server runs as `rich-media {markdown|dashboard}
    mcp`, and an event may put a prompt in the harness's composer — never send a turn on
    an app's word. There is no guest mode: mounted in a harness, this application is a
    **View** to that harness and a **Nested Host** to the codeblock apps it frames.
  - One codebase serves two roles: the standalone app over the Space, and the
    Workspace Server offering the Space to a chat host. Charting settled the
    server's tools as read-only — list documents, read one — plus a single UI
    resource showing the viewer. Host-side writes are out of scope.
  - Settle the tool and resource surface, what a read exposes and to whom; what
    the viewer looks like when it is the mounted resource rather than a browser
    tab, given that in that role it is the guest and its own Codeblock Apps have
    nowhere to mount; how config and Codeblock Preferences are shared between the
    two roles without two opinions; the process and packaging shape; and what a
    host must declare for us to be mountable at all.

    **Decision.** Resolved 2026-12-22. The ticket's own premise was corrected first:
    there is no guest mode. Mounted in a harness this application is a **View** to that
    harness and a **Nested Host** to the codeblock apps it frames, and both hold at once
    — the specification allows an app to embed further cross-origin frames through the
    origins it declares (`apps.mdx:2042`).

    1. **The tool surface is list-documents and read-one, both through the Storage
       interface.** Search stays with the tools and skills that already exist on that
       storage, so this server does not become a second way to do something already done.
    2. **A markdown reference is mounted two ways by one rule.** A tool takes a relative
       reference, and following a link inside a rendered document does the same thing:
       resolve it inside the **Space** under T06's containment check, and select
       `index.md` when the reference is a directory. A chat host can be pointed at a
       document by path, and a document can point at another.
    3. **One renderer, one codebase, and the codeblock-app layer present everywhere.**
       The only per-deployment difference is which origins this application may frame.
       Where a harness is stricter than the specification requires, a codeblock degrades
       to its source rather than failing — lawful nesting is the default, not a promise.
    4. **Configuration is read once.** The same Space-level configuration and the same
       Codeblock Preferences in either frame; the preferences are inert while apps cannot
       mount, but the language still decides highlighting and which blocks would be apps.
    5. **We hold ourselves to the rules we enforce.** Our resource is a `ui://` URI
       served with the profile mime type, we declare `_meta.ui` on a tool, and we declare
       the origins our nested frames may come from — a resource declaring none is given
       `frame-src 'none'` and could frame nothing. We accept the restrictive defaults we
       would impose on others.
    6. **The dashboard variant shares the tool surface** and has its own UI resource,
       since both variants show documents from one **Space**. Its fence relates only to
       the apps it lists and to inline references to markdown or SVG inside the **Space**;
       T17 still decides what its layout means.

    **Handed on.** T12 must say what an app author implements — `oncalltool` for every
    mapped tool — and how the **Storage** interface is specified; T17 the dashboard's
    layout.

- [x] 1.10 **T10 — What is the app shell?**
  - Type: grilling (HITL). Blocked by: T06.
  - From the person, 2026-12-22: one document, shown either as a viewer or as an
    editor, with the toggle in the command bar. Milkdown supplies both halves.
  - With the Space bounded, decide the shape of the thing a person opens: how a
    Document is reached (file tree, picker, a URL per document, or all three),
    whether several Documents are open at once and how they are held, what a
    document view is made of before any app mounts, and how the source editor and
    the eventual viewer relate as modes over one document rather than separate
    screens. Settle how much of this is FreeHand's workbench and how much is a
    plain document viewer, since FreeHand's shell is built around a chat session
    and ours is not.

    **Decision.** Resolved 2026-12-22.

    1. **A file tree beside the document, with the document's path in the URL** so it
       can be linked and bookmarked. T06 made links navigate inside the Space, and T09's
       mount-a-reference rule has to resolve to something a person can also paste.
    2. **One document at a time, with back and forward** through the links followed.
       Tabs would mean several documents held dirty at once, which T11's write path then
       has to reason about per tab.
    3. **The command bar holds five things**: the view/edit toggle, the save state, the
       way into configuration, a table-of-contents popup, and the comment affordance.
       Search is not among them — T09 left search to the tools and skills that already
       exist on the Storage.
    4. **Nothing of FreeHand's workbench is taken.** Its shell is built around a chat
       session, and every part that survives into a document viewer is a part that has to
       be unhooked from a conversation. Crepe's editor chrome is the exception, and it
       arrives with milkdown rather than being chosen here.
    5. **An empty Space says what it is and how to configure it** — which languages have
       apps, which servers are reachable — which doubles as the diagnostic T03's
       load-time reporting promised. No blank page, no sample document.
    6. **The comment affordance is an icon that changes the cursor to a comment cursor**;
       clicking, or selecting, an object opens a mini chat focused on those objects, the
       way open-artifacts works. It is a subsystem rather than a shell detail, so T19
       asks it.

- [x] 1.11 **T11 — How does source editing write back to the Space?**
  - Type: grilling (HITL). Blocked by: T04, T06.
  - The v1 app edits: a text editor over a Document, writing back into the Space.
    A Codeblock Preference write already touches the file, so editing and
    preference-writing are the same problem wearing two hats.
  - From T04: the write mechanism is already settled — read-check-write on size
    and mtime, temporary file renamed into place, refused and refreshed rather
    than clobbered when the document has moved. What is left is when it fires.
  - Settle when a write happens and whether writes are atomic; how the app
    notices its own write versus an external one; conflict behaviour when the
    file changed underneath; undo, and whether it survives a reload; and what the
    editor is — a ported or existing component versus something written here —
    with the rich editor out of scope, so the choice must not foreclose it.

- [x] 1.12 **T12 — How is the spec cut into OpenSpec changes?**
  - Type: grilling (HITL). Blocked by: T05, T07, T08, T11.
  - The destination is a set of OpenSpec change proposals, each with specs,
    design and tasks. The decisions now settled have to be cut into changes that
    can be implemented and archived in an order that works.
  - Decide how many changes and where the seams fall; what the first change must
    contain to be worth building and archiving on its own; which specs are new
    capabilities and which are updates; and the task granularity
    `openspec-apply-change` expects. Stop at the cut — writing the proposals is
    the work after this map, not a ticket on it.

    **Decision.** Resolved 2026-12-22. The seam test: each change can be built and
    archived without the next existing.

    1. **Six changes, in this order.**

       | Change | Carries | From |
       | --- | --- | --- |
       | `add-space-and-storage` | The Space root, containment, the Storage interface, list/read/mount-reference tools | T06, T09 |
       | `add-configuration` | The two merged files, candidate mappings, fault reporting | T03 |
       | `add-document-viewer` | The milkdown shell, tree, command bar, view mode, our own `code_block` schema | T10, T16, T18 |
       | `add-codeblock-apps` | The card, the previews origin, sandboxing, consent, failure states, the chooser and the preference write-back | T02, T04, T05, T07, T08 |
       | `add-event-bus` | Events between mounted apps | T14, T15 |
       | `add-source-editing` | Edit mode, the save path, byte fidelity, staleness refusal | T11, T13 |

    2. **`add-space-and-storage` is first because it is the only change whose correctness
       is fully observable from a command line**: point it at a directory, refuse an escape
       above the root, list the documents, read one, and resolve a relative reference with
       `index.md` selected for a directory. No interface is involved.
    3. **Source editing is last.** The viewer proves we can render a document, and the
       write path is only dangerous against files that already render correctly — editing a
       document whose codeblocks misparse means debugging two things at once.
    4. **Every spec is a new capability.** `openspec/specs/` is empty, so no change is an
       update to something that exists.
    5. **Task granularity follows from how the work gets done.** The apply workflow goes
       task by task, ticks each checkbox in place, and stops to ask when a task is unclear.
       So: one verifiable behaviour per task, each naming the ticket it came from, phrased
       so that "done" is observable rather than felt; no scaffolding task without an
       observable result; every change ends with its own verification task.
    6. **The dashboard and the comment chat are named as unmapped** in the first
       proposal, with the room they need stated, rather than carried as placeholder changes.
       An empty change is noise in the list, and T17 and T19 are open tickets — the map is
       where undecided work belongs.

    **The cut stops here.** Writing the six proposals is the work after this map.
- [x] 1.13 **T13 — Is the `app=` attribute inert to the renderers people actually use?**
  - Type: research (AFK). Blocked by: nothing. Feeds T07 and T12.
  - T04 settled the encoding on the strength that a renderer which does not
    understand it still reads the block as plain content. Verify that rather than
    assume it, against the renderers a document in the Space will meet: GitHub and
    GitLab file views, VS Code's preview, Prettier and other markdown formatters,
    and any renderer of `d2` or mermaid that reads info strings for its own
    options.
  - Also settle what the app's own parser must tolerate, with real documents:
    nested ticks inside a four-tick fence, an info string already carrying another
    attribute, an indented block inside a list, a block inside an HTML block, and
    CRLF files. Findings land on a throwaway `research/app-attribute-inertness`
    branch, never merged; this task keeps a pointer to them.

    **Decision.** Resolved 2026-12-22. **Inert**, on evidence rather than assumption.

    1. **The encoding costs nothing.** marked, markdown-it, commonmark.js and
       cmarkgfm — the Python binding to cmark-gfm, which is what GitHub renders with —
       all produced `class="language-d2"` and discarded the rest of the info string.
       The control fence `d2 foo bar` behaved identically, so this is not tolerance of
       one attribute but the general behaviour of ignoring everything after the
       language. T04's encoding stands.
    2. **Our parser tolerates every shape the ticket listed.** Four-tick fences wrapping
       triple ticks, an info string already carrying another attribute, a fence indented
       inside a list item, a fence inside an HTML block, a fence inside a blockquote, and
       CRLF files all parsed with the language intact.
    3. **One obligation falls out, and it is not about rendering.** The reference
       implementation normalises CRLF on the way out, which says nothing about the way
       back in: T04 preserves every other byte, so the write path has to be
       byte-faithful about line endings and trailing newlines. T11's write path carries
       that.

    **Not established.** VS Code's preview and Pandoc were not tested — neither is
    installed here, and Pandoc's habit of turning info-string words into classes would
    be inert too, but that is reasoning rather than evidence. Only HTML output was
    compared; a renderer exposing the info string to plugins could act on it, though
    none tested surfaces it.

    Findings are on the unmerged branch `research/info-string-inertness`
    (`docs/research/info-string-inertness.md`).
- [x] 1.14 **T14 — What does a mounted app receive as its input?**
  - Type: grilling (HITL). Blocked by: nothing. Feeds T05, T07 and T08.
  - A codeblock has no tool call behind it, but the specification wants a
    `ui/notifications/tool-input` carrying complete arguments after the View
    initialises, and a `ui/notifications/tool-result` when execution completes.
    Nothing in it says what a host passes when the data is a fence rather than a
    tool result.
  - Settle: does the fence's text go as the arguments, as the result, or through a
    call to a tool the server declares — and what happens for an app that declares
    no tool at all, which isometric's does not? What does an app do with a fence it
    cannot interpret, and who owns the difference between "your `d2` is invalid"
    and "this host could not render it"?
  - Also settle whether an app is re-fed when its fence is edited, since a document
    viewer edits, and T04 established that editing writes to the file.

    **Answers, 2026-12-22.** Save is explicit and only in edit mode; a change made
    outside edit mode is not saved when the window closes, and the operator may be
    warned with the chance to toggle edit mode and save first. Our own write is
    recognised by the size and mtime fingerprint T04 already captures, so the watcher's
    echo is not mistaken for an outside edit. Undo is the editor's own session history.
    Writes go through **Storage**, which says whether a mount can be written to, so a
    read-only mount degrades the editor rather than failing at save time. In view mode
    cards re-render live as the source changes, notified through the bus; in edit mode a
    save that finds the source has moved offers a merge, reviewed before the write.

    **Decision.** Resolved 2026-12-22.

    1. **A write happens when the person says save, and only in edit mode.** A change
       made outside edit mode is not written when the window closes; the operator may be
       warned, with the chance to toggle edit mode and save first. One rule instead of
       two: nothing is written unless someone has said so.
    2. **Our own write is recognised** by the size and mtime fingerprint T04 already
       captures, so the watcher's echo of it is never mistaken for an outside edit.
    3. **When the file has moved underneath unsaved edits**, the write is refused and
       the operator is offered a whole-file *take mine / take theirs* choice, shown side
       by side before anything is written. A line-by-line merge is a later phase.
    4. **Undo is the editor's own session history** — milkdown and ProseMirror give it
       — and it does not survive a reload. Persistent undo is a versioning system, and
       the Space is presumably under git.
    5. **Writes go through Storage**, which says whether a mount can be written to, so a
       read-only mount degrades the editor rather than failing at save time.
    6. **In view mode cards re-render live as the source changes**, notified through the
       bus; in edit mode a save that finds the source has moved offers the choice in 3.

    **Decision (part 1, settled 2026-12-20).** The use case, in the person's words:
    a document is asked to render; a codeblock references `d2`; the configuration is
    consulted for which Codeblock Apps `d2` maps to; the mapping for the chosen app
    is applied to pass the source data to the appropriate arguments; and the result
    is displayed as a mounted view that can be interacted with.

    1. **The host makes the call.** It calls the candidate's tool with the arguments
       the configuration mapping describes, then sends `tool-input` and `tool-result`
       to the view — the specification's lifecycle, not the app pulling its own data.
       The app-pulls pattern is left to the app's own interactive phase, where the
       specification allows it (`apps.mdx:1975`) and `visibility: ["app"]` tools exist.
    2. **Every candidate that is to be fed declares an argument mapping.** There is
       no conventional default key: the configuration says which argument receives
       the source, in the shape the server's tool describes. A candidate with no
       mapping cannot be fed.
    3. **Mounting does not require a tool; feeding does.** `ui/notifications/tool-input`
       is unconditionally mandatory and carries the arguments *of a call*
       (`apps.mdx:1589`), so a resource rendered with no call behind it has no
       channel for the document's content. Isometric's resource is offered so a host
       can render it (`mcp/server.mjs:79`), which settles mounting — and settles
       nothing about feeding it.
    4. **Errors are attributed to whoever caused them.** A call that runs and fails
       is the app's or server's error, shown with its message; a failure before the
       call — no candidate, no server, unreadable resource — is ours, worded as ours.
    5. **Re-render on save, and on an explicit action on the card** — not on every
       keystroke. A re-render tears the old view down first, which is where T02's
       obligation 18 (`ui/resource-teardown` before any teardown) earns its place.
    6. **No partial input is streamed.** A fence is whole when the document is read,
       so only the complete `tool-input` is sent.
    7. **In the guest role our app renders codeblock apps itself.** When it is mounted
       inside a chat host as the Workspace Server's resource, the same host behaviour
       applies — and T09 still has to face that our own codeblock apps have nowhere
       to mount there.
    8. **A mapping pointing at an app that takes no input is reported, not faked.**
       The card says the app takes no input and why, rather than mounting an app that
       silently ignores the document or injecting the source into a third party's
       HTML against its private contract. The consequence is accepted rather than
       hidden: **`d2` mapped to isometric cannot render a fence until isometric offers
       a tool that accepts one.** Isometric and openflowkit are both local projects, so
       that is work available to us — but it is work on those servers, not here, and
       until it exists a language mapped only to tool-less apps has no renderer.

    **Handed on.** T05 builds the call and the teardown; T07 the card and its four

- [x] 1.15 **T15 — How does the Event Bus carry an event from one app to another?**
  - Type: grilling (HITL). Blocked by: nothing. Feeds T09.
  - Settled already: the Host brokers it, so an event becomes a `tools/call` on the
    receiving app's registered tool rather than frames speaking directly — which keeps
    every hop an auditable JSON-RPC call, which is what the specification's threat
    model asks of a host. Event ids are mapped to tools **in the configuration**, per
    document, the way codeblock languages are mapped today.
  - Settle: what an event carries — the **EventId**, the **Event Action**, the
    subject, and whether the sending app is named; who may receive one, whether any
    app in the document or only those that have declared they will; what happens when
    the receiving tool is missing or fails; whether an event may reach an app outside
    the document; how T07's once-per-server consent applies when an event causes a
    call on the person's behalf; and whether an app declares the events it emits,
    which the fog has been waiting on.

    **Decision.** Resolved 2026-12-22.

    1. **An event carries** the **EventId**, the **Event Action**, the subject's current
       value, the sending app's identity, and a stable identifier for the codeblock the
       sender lives in. The receiver needs the value or the interaction is pointless, and
       the codeblock identifier is what tells two charts apart. The document itself never
       travels.
    2. **Every mounted app whose registered tool matches the configuration's mapping
       receives it.** An app that has not registered the tool is simply not a receiver.
       One form may legitimately feed two charts, and a mapping naming a single receiver
       would make a second chart impossible without a second event id.
    3. **Nothing accepted is reported, never swallowed.** The host logs the event and its
       outcome, and the sender's card says so. An interaction that silently does nothing
       is the worst outcome available: in a triage session the operator must be able to
       tell whether the form or the chart is at fault.
    4. **An event travels only within the document it was raised in.** Routing across
       documents would make a document's behaviour depend on another being open.
    5. **No fresh consent.** The click that raised the event is a user action in our own
       UI, and the receiving app is already mounted and consented for its server — T07's
       once-per-server rule already covers it.
    6. **The bus rides the specification's own channels; no message is invented.** The
       person's instruction was to follow the MCP Apps standard, and the standard has
       exactly two pieces for this: an app pushes with `ui/update-model-context`, whose
       parameters carry `structuredContent`, and the host delivers with a `tools/call` to
       the app's registered tool, having learned those tools by asking with `tools/list`.
       A prompt turn for the harness rides `ui/message`, per the decision that it goes in
       the composer and never sends itself.
    7. **Two consequences of following the standard are accepted rather than worked
       around.** The specification lets a host deny a context update and *may* dedupe
       identical ones, so we do not dedupe — two identical selections in a row must both
       arrive — and it leaves whether the content reaches a model to the host, which
       standing alone means an event is event-only and reaches no model.

    **Handed on.** T12 has to say what an app author must implement, which is
    `oncalltool` for every tool its mapping names.

    **Corrected, 2026-12-22.** This ticket's hand-on said the bus could not exist while
    this application was mounted in a harness. That was wrong: the specification allows
    an app to embed further cross-origin frames through the origins it declares
    (`apps.mdx:2042`, `2764`), so a **Nested Host** frames codeblock apps and runs the
    bus wherever it is mounted. What it must do is declare the origins those frames may
    come from, since a resource declaring none is given `frame-src 'none'`.

- [x] 1.16 **T16 — Does milkdown preserve the document?**
  - Type: research (AFK). Blocked by: nothing. Feeds T12 and T17.
  - The editor was ruled out of scope at charting precisely because markdown
    round-trip fidelity is its own hard problem; choosing milkdown reinstated it.
  - Answer from the library's own docs and source, not from a write-up: what its
    serializer supports and what it drops; **whether a codeblock's info string
    survives a round trip**, since T04's `app=<name>` attribute lives there and a
    serializer that normalises the info string would silently erase the person's
    preference; how it handles front matter, HTML inside markdown, tables and
    footnotes; and what a custom node view for codeblocks costs, which is what T07's
    mounting depends on.
  - Findings land on a throwaway `research/milkdown-fidelity` branch, never merged;
    this task keeps a pointer to them.

    **Decision.** Resolved 2026-12-22. Findings: branch `research/milkdown-fidelity`,
    file `docs/research/milkdown-fidelity.md` (not merged; read it off that branch).

    **No — not the info string's attributes, and that breaks T04's encoding.**

    Milkdown's code block node carries exactly one attribute, `language`, a string.
    Parsing reads only mdast's `lang` — the first whitespace-delimited token of the
    info string — and never reads `meta`, so ` ```d2 app=isometric ` parses to
    `language: "d2"` and the attribute is discarded. Serialising writes only `lang`
    back, and there is nowhere on the node to hold a `meta` even if it had been kept.
    The input rule agrees, capturing the first token only.

    So the person's Codeblock Preference would be erased silently by any round trip
    through the editor — the exact failure T04's decision 6 exists to prevent. What
    survives instead: **raw HTML round-trips verbatim** (`html.ts` keeps `node.value`
    and writes it back), so an HTML comment above a fence is representable today.

    Two things milkdown already ships are worth knowing before building anything:
    `packages/components/src/code-block/` is a complete code block component with a
    CodeMirror node view, a language picker and a preview panel — and its language
    picker sets `language`, so it would overwrite an attributed info string even if
    one survived; and `packages/crepe/` is a ready-made WYSIWYG editor, the assembly
    candidate for the viewer/editor toggle. The serialiser in
    `packages/transformer/src/serializer/` has its own specs, so it is testable rather
    than a black box.

    **Handed on.** T18 asks where the Codeblock Preference lives now. T07's mounting
    is unaffected in principle — a node view is already the shape a mounted app needs
    — but T12 must know the editor is an assembly of milkdown, not one written here.

- [x] 1.17 **T17 — What does the `rich-media-dashboard` codeblock contain?**
  - Type: grilling (HITL). Blocked by: nothing. Feeds T12.
  - Settled already: the fence and its YAML layout are specifiable; what an operator
    can do on the canvas is fogged.

    **Decision.** Resolved 2026-12-23 over four rounds of grilling. A dashboard is
    not a mode, a variant or a second server: it is a codeblock with a layout in it.

    1. **The fence is the whole record.** A `rich-media-dashboard` fence holds YAML —
       a grid (twelve columns by default), an optional height, and cells. Placement
       lives in the file and nowhere else: not in configuration, not in a sidecar,
       not in the session. A cell is an app (`lang`, plus a candidate `app` named as
       the configuration names it, the first candidate when none is named) or a
       paragraph (`doc: notes/x.md#section`, read from the Space, never copied into
       the fence).
    2. **Coordinates are free but grid-bound.** `x`/`y`/`w`/`h` are integers in grid
       units, never pixels, so a different monitor changes the drawing and not the
       file — which is what "adaptive" turned out to mean, and the answer is that
       nothing in the file adapts. No two cells overlap; gaps are fine; the canvas
       grows right and down to its outermost cell and scrolls inside beyond the
       height.
    3. **A cell is a codeblock.** Its address is `<path>#cell:<id>`, and that is what
       mounting, consent per server, the five fault states and an event's `codeblock`
       field carry. This is the agreement T07's card and the dashboard had to reach:
       a codeblock is a container with true source underneath, whether or not anything
       mounts, and it can be smaller than a fence.
    4. **Failure is scoped to where it happened.** A fence that will not parse shows
       its source whole with the fault named — placement cannot be trusted, so half a
       board would be a fiction. A cell that parses but names something broken refuses
       only itself.
    5. **The canvas is read-only as to content and writable as to placement.** No cell
       is added, removed or retyped from the board; cells move and resize in Edit
       Mode's Rich Surface and nowhere else, a drop marks the document dirty, and Save
       is the person's to press. The write is a splice into that fence's body, so
       T13's byte fidelity holds and the document is not re-serialised to move a cell.
       A save over a broken fence warns and writes anyway.
    6. **No focus, and no second variant.** Expand is the only enlargement; focus waits
       for the tickets that would use it. And with the dashboard a fence there is
       nothing for `rich-media dashboard mcp` to do, so the two-variants line above is
       retired: one server, one UI resource, one tool surface.

    **Handed on.** `add-dashboard-canvas` carries all of it. T12's cut is untouched —
    the change is additive and depends on nothing archived except the write path.

- [x] 1.18 **T18 — Where does the Codeblock Preference live now?**
  - Type: grilling (HITL). Blocked by: nothing. Refines T04; feeds T12.
  - T16 found that milkdown's code block node holds one attribute, `language`; it
    reads only mdast's `lang` and writes only `lang` back, so an `app=<name>` token in
    the info string is discarded on the way in and could not be written back on the way
    out. The document passes through the editor even in the viewer, so the preference
    would be erased silently.
  - Settle: **(a)** extend the code block node with a `meta` attribute of our own, so
    the info string round-trips as `lang` plus `meta` — the document stays the record
    and T04's encoding survives, at the cost of owning a schema override across
    milkdown versions; **(b)** move the preference to an HTML comment above the fence,
    which round-trips verbatim today, at the cost of a second representation and a
    comment a plain renderer shows as nothing while our parser must bind it to the
    block below; or **(c)** move it out of the document entirely, which reverses T04.
  - Also settle what happens to a preference written before this decision, and whether
    milkdown's own language picker may overwrite a language this app does not own.
  - Found since, and it sharpens the choice: milkdown already carries a
    `preserveSource` mechanism (`@milkdown/transformer`'s `source/preserve.ts`, exposed
    as a `preserveSource` config flag that crepe sets). It reuses the loaded document's
    source text for any block the document has not changed, checked by re-parsing, and
    its own fixtures include `code-block.md` and `many-code-blocks.md`. So an untouched
    fence survives a load and save with its info string intact — but the moment anyone
    edits that block, including milkdown's language picker, it is re-serialised and the
    **Decision.** Resolved 2026-12-22: **our own node schema**, chosen over a fork, a
    patched dependency and an upstream pull request. The document stays the record,
    T04's `app=<name>` encoding stands unchanged, and nothing between us and milkdown
    has to be carried forever.

    1. **Compose the preset rather than use it.** `preset-commonmark`'s
       `composed/schema.ts` imports every schema individually and bundles them, their
       `codeBlockSchema` included — so two plugins defining `code_block` would collide.
       We re-compose: take the nodes and marks we want from the preset, which it
       re-exports, and supply our own `code_block` in place of theirs.
    2. **Additive, not a replacement.** Our schema keeps `language` with identical
       semantics and adds `meta` beside it, so milkdown's code block component — the
       CodeMirror view, the language picker, the preview panel — keeps working. We own
       `parseMarkdown` (read `lang` *and* `meta`) and `toMarkdown` (write both), plus
       the input rule and the create command, since the preset's belong to their schema.
    3. **The language picker stops being a threat.** It writes `language` only, so a
       person changing `d2` to `python` leaves the `app=` attribute untouched; and when
       the language is no longer a mapped one, T04's decision 6 already covers it — the
       attribute is left alone and the codeblock shows as unavailable.
    4. **Nothing to migrate.** The encoding is unchanged, so a preference written
       before this decision is the same bytes it always was.
    5. **`preserveSource` stays on** for the blocks we do not model — GFM tables and
       the like — where reusing the loaded source is still the faithful thing to do.

    **The cost, named.** We own code block fidelity across milkdown versions: an
    upgrade can break our composition, and nothing upstream will notice for us. So the
    schema and its two runners get tests of our own, and the composition is the first
    thing T12 has to say anything about.
    meta is gone. A safety net, not a fix.
  - If (a) is chosen, the patch is small and located: `preset-commonmark`'s
    `node/code-block.ts` takes a `meta` attribute, reads `node.meta` on parse and passes
    `{ lang, meta }` on serialise. The serializer already accepts arbitrary props, and
    mdast's code node already has `meta`, so no transformer change is needed. Milkdown
    is MIT. What remains is how the patch is carried: a fork, a patched dependency, an
    upstream pull request, or our own node schema in place of the preset's.

    failure wordings; T08 the toggle over candidates that may not all be feedable.
- [ ] 1.19 **T19 — What does the comment mini-chat do, and what can it target?**
  - Type: grilling (HITL). Blocked by: nothing. Feeds T12.
  - T10 settled the affordance: an icon that changes the cursor to a comment cursor, and
    a click or selection opening a mini chat focused on the chosen objects, the way
    open-artifacts' comments and ask-pane work.
  - Settle: what an **object** is — a heading, a paragraph, a codeblock, an asset — and
    whether several may be selected at once; where the mini chat's prompt goes, whether
    to the harness's composer as T09 settled for events, or to a model of our own;
    whether a comment is written into the document, kept beside it, or held only for the
    session; and what happens to a comment whose object has moved or been deleted.
  - **The constraint to design against:** a host has no guaranteed access into an app —
    the specification says so twice, which is why apps expose a tool surface instead
    (`apps.mdx:2042`, `2764`). Targeting an object *inside* a mounted codeblock app is
    therefore not a DOM question: it works only if that app exposes its elements through
    its own tools. Targeting the document's own content is ours to do.
