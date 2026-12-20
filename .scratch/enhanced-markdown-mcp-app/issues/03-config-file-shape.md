# What is the configuration file's shape, and where does it live?

Type: grilling
Status: open

## Question

Charting settled a two-level configuration: MCP **servers** declared once (name,
transport, command or URL), and **Codeblock Languages** mapped to the candidate
**Codeblock Apps** those servers offer. Several languages may share one server,
and server credentials must not be duplicated per language.

Settle, with the person: the file's schema and validation; where it lives (inside
the **Space**, in the person's config directory, or discoverable from either);
whether secrets belong in it at all; how a candidate's display name is derived
from the tool that offers the UI resource; and what the config interface in the
app edits — the same file, by hand, or through a form that writes it.

Also settle what happens to a mapping whose server is unreachable at load: charting
chose "config is the source of truth, servers are only consulted to validate", so
a vanished tool must show as unavailable rather than break the document.
