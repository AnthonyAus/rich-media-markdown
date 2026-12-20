# How do we build the sandbox and previews origin?

Type: grilling
Status: open
Blocked by: 01, 02

## Question

Charting settled on honouring the host's security obligations properly rather than
shipping a bare sandboxed iframe: untrusted third-party HTML runs in an app that
can read the person's files, and this is the expensive mistake to make.

With the inventory and the obligation list in hand, decide the shape here: whether
we run a second loopback origin as FreeHand does, how grants are issued and
revoked per mounted instance, how the CSP is composed from declared domains, what
the default is for a server that declares nothing, and the size ceilings. Then
decide what this costs in a TypeScript/Node app that is not FreeHand — including
whether the ported client and the previews server can be one component or must
stay apart.
