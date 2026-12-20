# Tasks

The tickets of the wayfinding effort. Each task is one decision, sized to a single
agent session. A ticket carries its type (`research` AFK, `prototype` HITL,
`grilling` HITL, `task` HITL or AFK), its state, and what blocks it; the question
is beneath it. Resolving means recording the decision under the task, ticking it,
and indexing the gist from `openspec/MAP.md`. The frontier is the open, unblocked,
unclaimed tasks — the first one that qualifies is next. Never resolve more than
one ticket per session, research tickets excepted.

## 1. Wayfinding tickets

- [ ] 1.1 **T01 — What exactly do we take from FreeHand, and in what form?**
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

- [ ] 1.2 **T02 — What does a host owe an MCP application, and where does each obligation land?**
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

- [ ] 1.3 **T03 — What is the configuration file's shape, and where does it live?**
  - Type: grilling (HITL). Blocked by: nothing.
  - Charting settled two levels: MCP servers declared once (name, transport,
    command or URL), and Codeblock Languages mapped to the candidate Codeblock
    Apps those servers offer. Several languages may share a server, and server
    credentials must not be duplicated per language.
  - Settle the schema and its validation; where the file lives (inside the Space,
    in the person's config directory, or discoverable from either); whether
    secrets belong in it; how a candidate's display name is derived from the tool
    offering the UI resource; and what the config interface edits — the same file
    by hand, or a form that writes it. Also settle that a mapping whose server is
    unreachable at load shows as unavailable rather than breaking the document.

- [ ] 1.4 **T04 — How is the Codeblock Preference encoded, and who is allowed to write it?**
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

- [ ] 1.5 **T05 — How do we build the sandbox and previews origin?**
  - Type: grilling (HITL). Blocked by: T01, T02.
  - Charting settled on honouring the host's obligations properly rather than
    shipping a bare sandboxed iframe: untrusted HTML runs in an app that can read
    the person's files, and this is the expensive mistake to make.
  - With the inventory and obligation list in hand, decide whether we run a
    second loopback origin as FreeHand does, how grants are issued and revoked
    per mounted instance, how the CSP is composed from declared domains, the
    default for a server declaring nothing, and the size ceilings. Then decide
    what this costs in a TypeScript/Node app that is not FreeHand — including
    whether the ported client and the previews server can be one component.

- [ ] 1.6 **T06 — How is the Space defined, and what bounds it?**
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

- [ ] 1.7 **T07 — How does the renderer hold an app inside a codeblock?**
  - Type: grilling (HITL). Blocked by: T01.
  - Charting settled that a rendered app sits inline, replacing its Codeblock in
    the document flow as a card — not in a drawer, which is a later phase.
  - With the reuse inventory in hand, decide how the ported renderer recognises a
    Codeblock whose language is mapped, what the card is before its app answers,
    and what shows when the app cannot run: no server configured, no candidate
    mapped, server down, app errored, or the Active Codeblock App no longer among
    the candidates. The document must stay readable through all of them. Also
    decide eager versus on-scroll mounting, and what the card does to document
    height as apps size themselves.

- [ ] 1.8 **T08 — How does the person choose between a codeblock's candidate apps?**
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

- [ ] 1.9 **T09 — What does the Workspace Server expose, and how do both roles share one codebase?**
  - Type: grilling (HITL). Blocked by: nothing.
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

- [ ] 1.10 **T10 — What is the app shell?**
  - Type: grilling (HITL). Blocked by: T06.
  - With the Space bounded, decide the shape of the thing a person opens: how a
    Document is reached (file tree, picker, a URL per document, or all three),
    whether several Documents are open at once and how they are held, what a
    document view is made of before any app mounts, and how the source editor and
    the eventual viewer relate as modes over one document rather than separate
    screens. Settle how much of this is FreeHand's workbench and how much is a
    plain document viewer, since FreeHand's shell is built around a chat session
    and ours is not.

- [ ] 1.11 **T11 — How does source editing write back to the Space?**
  - Type: grilling (HITL). Blocked by: T04, T06.
  - The v1 app edits: a text editor over a Document, writing back into the Space.
    A Codeblock Preference write already touches the file, so editing and
    preference-writing are the same problem wearing two hats.
  - Settle when a write happens and whether writes are atomic; how the app
    notices its own write versus an external one; conflict behaviour when the
    file changed underneath; undo, and whether it survives a reload; and what the
    editor is — a ported or existing component versus something written here —
    with the rich editor out of scope, so the choice must not foreclose it.

- [ ] 1.12 **T12 — How is the spec cut into OpenSpec changes?**
  - Type: grilling (HITL). Blocked by: T05, T07, T08, T11.
  - The destination is a set of OpenSpec change proposals, each with specs,
    design and tasks. The decisions now settled have to be cut into changes that
    can be implemented and archived in an order that works.
  - Decide how many changes and where the seams fall; what the first change must
    contain to be worth building and archiving on its own; which specs are new
    capabilities and which are updates; and the task granularity
    `openspec-apply-change` expects. Stop at the cut — writing the proposals is
    the work after this map, not a ticket on it.
