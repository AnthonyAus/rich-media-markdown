# What does a host owe an MCP application, and where does each obligation land?

Type: research
Status: open

## Question

We are the **Host** in SEP-1865 terms: untrusted HTML from another server's MCP
application runs in a frame we control, in an app that can also read a directory
of the person's files.

Produce the obligation list from the primary sources (SEP-1865, and the MCP Apps
extension `io.modelcontextprotocol/ui`), and map each obligation to the component
that must satisfy it. Two references to read against:

- FreeHand's `openspec/changes/add-mcp-apps-ui/design.md`, which already states
  what it believes a web host must do — verify it against the spec rather than
  trusting it, and note where the two disagree.
- Our own candidates: `openflowkit/mcp-server/src/lib/card.ts` (declares
  `_meta.ui.resourceUri` and a CSP) and `isometric mcp-app/mcp/server.mjs` (serves
  a `text/html` resource). Do the apps we actually intend to mount declare what
  the host needs, or do we have to cope with servers that declare nothing?

Explicitly answer: the sandbox proxy and origin separation, the CSP built from a
server's declared domains, the ordering rule about sending nothing before the
view's `initialized` notification, `hostContext.containerDimensions`, and what a
server that declares no CSP at all gets.

Findings land on a throwaway `research/sep1865-host-obligations` branch, never
merged; this ticket keeps a pointer to them.
