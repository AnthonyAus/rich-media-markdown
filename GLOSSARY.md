# Enhanced Markdown

A viewer and editor for a collection of Markdown documents, and a host that can
run other people's applications inside those documents.

## The Space

**Space**
The directory tree of Markdown documents this application is bound to. Everything
it shows, edits or writes lives inside it and nowhere else.
_Avoid_: workspace, directory, project root, vault

**Document**
One Markdown file inside the **Space**, addressed by its path within that **Space**.
_Avoid_: file, note, page

## Applications inside documents

**Codeblock App**
An MCP application that a **Codeblock Language** can be mapped to. One language may
have several **Codeblock Apps**; each is a candidate, never the answer on its own.
_Avoid_: widget, plugin, extension, embed

**Codeblock Language**
The info string of a **Codeblock** — the word after the opening ticks (`d2`, `ofk`)
that says which kind of content it holds.
_Avoid_: fence language, lang, grammar

**Active Codeblock App**
The one **Codeblock App** among a **Codeblock**'s candidates that is currently chosen
to render it.
_Avoid_: selected app, current renderer

**Codeblock Preference**
The record of a **Codeblock**'s **Active Codeblock App**, kept with the card that
renders the **Codeblock** and never written back into the document.
_Avoid_: setting, config entry, sticky state

**Codeblock Meta**
The part of a **Codeblock**'s info string after its language — where a **Codeblock
Preference** is written. An editor that reads only the language loses it.
_Avoid_: attributes, options, flags

**Vim Mode**
A keyboard-only way of driving the View's own controls — motions, search with travel,
surrounds and one ex command — raised by a chord on the open document and lowered by
Escape. It belongs to that document alone: navigating away takes it down, and nothing
it does is written unless the document is being edited.
_Avoid_: modal editing, insert mode (this never inserts), neovim

**Vim Entry Bar**
The labelled row under the command bar that stands while **Vim Mode** is up: it shows
`VIM`, echoes prompts and counts, carries the previous/next match icons, and says refusals
in one line. It is furniture of the bar, never of the document.
_Avoid_: cmdline, status line, vim prompt

## Storage

**Storage**
The one interface this application reaches a **Document** through, so that where a
**Document** lives is a detail rather than a premise.
_Avoid_: workspace, backend, store

**Mount**
What stands behind the **Storage** interface: the filesystem at first, a git host or an
http origin in a later phase.
_Avoid_: provider, driver, adapter

## The bus

**Event Bus**
The means by which one mounted **Codeblock App**'s events reach another. The **Host**
carries it; apps never speak to each other directly.
_Avoid_: message bus, event stream, channel

**EventId**
The hierarchical name of the subject an event is about — the thing that happened to,
rather than what happened.
_Avoid_: event name, key, id

**Event Action**
What became of the subject an **EventId** names: it was clicked, its value changed,
or it was selected.
_Avoid_: type, kind, verb

**Receiving App**
A mounted **Codeblock App** whose registered tool a **Codeblock**'s configuration maps
an **EventId** to. More than one may receive the same event.
_Avoid_: subscriber, listener, sink

## Roles

**Host**
This application when it renders a **Codeblock App**: it supplies the frame, the
policy and the sizing.
_Avoid_: client, shell, container

**Workspace Server**
This application's other role: the **Space** offered to a chat host as an MCP server.
_Avoid_: mcp-app server, backend

**Edit Mode**
The position of this application when the operator may change a **Document** and save
it. Outside it nothing is written, however much has changed.
_Avoid_: edit toggle, source mode, write mode

**Editing Surface**
The way a **Document** is shown and changed while in **Edit Mode**. A document is edited through
one of them at a time.
_Avoid_: editor mode, raw mode, editor variant

**Rich Surface**
The **Editing Surface** that shows a **Document** as what it means — headings as headings, a fence
as a source it can become a card — and edits that meaning rather than the characters.
_Avoid_: WYSIWYG, visual mode

**Verbatim Surface**
The **Editing Surface** that shows a **Document**'s own text exactly as stored, and writes back
exactly those bytes when the person saves. Named for what it preserves: *source mode* is refused
above as a name for **Edit Mode**, and `source-editing` names the write path rather than this.
_Avoid_: source mode, markdown mode, plain-text mode

**View**
This application in the position a chat host mounts it in: the frame a harness holds.
Being a **View** does not stop it being a **Host** — the two are positions in different
frames, and both hold at once.
_Avoid_: guest mode, guest, client, embedded app

**Nested Host**
The position this application takes towards a **Codeblock App** it frames, whichever
frame it is itself in. A **Nested Host** owes the apps it frames what a **Host** owes
them, and declares the origins they may come from.
_Avoid_: guest, sub-host, inner host

## Variants

**Rich Media**
This application, under either of its two variants.
_Avoid_: the mcp-app, the server

**Dashboard**
The variant whose document is a `rich-media-dashboard` codeblock listing embedded
**Codeblock Apps** and where each of them sits.
_Avoid_: canvas view, board, panel
