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

## Roles

**Host**
This application when it renders a **Codeblock App**: it supplies the frame, the
policy and the sizing.
_Avoid_: client, shell, container

**Workspace Server**
This application's other role: the **Space** offered to a chat host as an MCP server.
_Avoid_: mcp-app server, backend
