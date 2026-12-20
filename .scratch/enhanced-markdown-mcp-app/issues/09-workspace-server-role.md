# What does the Workspace Server expose, and how do both roles share one codebase?

Type: grilling
Status: open

## Question

One codebase serves two roles: the standalone app over the **Space**, and the
**Workspace Server** that offers the **Space** to a chat host. Charting settled the
server's tools as read-only — list documents, read one — plus a single UI resource
showing the viewer. Host-side writes are out of scope.

Settle: the tool and resource surface, exactly what a read exposes and to whom;
what the viewer looks like when it is the mounted resource rather than a browser
tab, given that in that role it is the guest and its own **Codeblock Apps** have
nowhere to mount; how config and **Codeblock Preferences** are shared between the
two roles without two opinions; the process and packaging shape (one package, two
entry points?); and what the MCP host has to declare for us to be mountable at all.
