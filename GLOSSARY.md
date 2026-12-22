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
The record of a **Codeblock**'s **Active Codeblock App**, kept in the document itself
rather than beside it.
_Avoid_: setting, config entry, sticky state

**Codeblock Meta**
The part of a **Codeblock**'s info string after its language — where a **Codeblock
Preference** is written. An editor that reads only the language loses it.
_Avoid_: attributes, options, flags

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

**Guest**
This application when it is itself mounted inside a chat host, which it then faces as
its **Host**. A **Guest** renders the **Space**; the **Codeblock Apps** it would
render for a document have nowhere to mount in that role.
_Avoid_: client, embedded app, widget

## Variants

**Rich Media**
This application, under either of its two variants.
_Avoid_: the mcp-app, the server

**Dashboard**
The variant whose document is a `rich-media-dashboard` codeblock listing embedded
**Codeblock Apps** and where each of them sits.
_Avoid_: canvas view, board, panel
