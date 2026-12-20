# How does the renderer hold an app inside a codeblock?

Type: grilling
Status: open
Blocked by: 01

## Question

Charting settled that a rendered app sits inline, replacing its **Codeblock** in
the document flow as a card — not in a drawer, which is a later phase.

With the reuse inventory in hand, decide how the ported renderer recognises a
**Codeblock** whose language is mapped, what the card is before its app answers,
and what shows when the app cannot run: no server configured, no candidate mapped,
server down, app errored, or the person's **Active Codeblock App** no longer among
the candidates. Every one of those is a state a document will actually reach, and
the document must stay readable through all of them.

Also decide whether mounting is eager or on scroll into view, and what the card
does to document height as apps size themselves.
