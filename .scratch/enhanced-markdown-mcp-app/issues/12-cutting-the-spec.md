# How is the spec cut into OpenSpec changes?

Type: grilling
Status: open
Blocked by: 05, 07, 08, 11

## Question

The destination is a set of OpenSpec change proposals under `openspec/changes/`,
each with specs, design and tasks. The decisions now settled have to be cut into
changes that can be implemented and archived in an order that works.

Decide: how many changes and where the seams fall; what the first change must
contain to be worth building and archiving on its own; which specs are new
capabilities and which are updates; and what each change's tasks look like at the
granularity `openspec-apply-change` expects. Stop at the cut — writing the
proposals themselves is the work after this map, not a ticket on it.
