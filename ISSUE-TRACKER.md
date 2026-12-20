# Issue tracker: OpenSpec

Issues live in OpenSpec. A ticket is a task in a change, so this repo has no
separate issue files: the tracker, the plan and the artifact OpenSpec already
knows about are the same thing.

- **A change** is `openspec/changes/<change>/`, with `proposal.md`, `specs/`,
  `design.md` and `tasks.md`.
- **A ticket** is one task in that change's `tasks.md`. Its identity is its number
  plus its bold name; refer to a ticket by name, never by a bare number.
- **A decision-only change** — one that changes no requirement — sets
  `skip_specs: true` in its `.openspec.yaml`, which is how this repo's wayfinding
  change is marked.
- Read with `openspec list`, `openspec status --change <name>`,
  `openspec show <name>`, and check work with `openspec validate`.

## Wayfinding operations

Used by `/wayfinder`. The **map** is `openspec/MAP.md` at the OpenSpec root: an
index, never a store. Its tickets are tasks in
`openspec/changes/wayfind-enhanced-markdown/tasks.md`.

- **Ticket body**: the task's question, beneath the task line. A ticket carries a
  `Type:` line (`research`, `prototype`, `grilling`, `task`), and `Blocked by:`
  naming the tickets that must resolve first.
- **Claim**: mark the task `claimed` beside its name and save before any work, so
  concurrent sessions skip it. An unclaimed task is open.
- **Resolve**: record the decision beneath the task under a `Decision:` heading,
  tick the task, and add a context pointer — gist plus the task it lives in —
  under `## Decisions so far` in `openspec/MAP.md`. A decision lives in exactly
  one place, its task; the map only indexes it.
- **Blocking** has no native support in OpenSpec, so the `Blocked by:` line is the
  convention. A ticket is unblocked when every ticket it names is resolved.
- **Frontier**: the open, unblocked, unclaimed tasks, first by number.
- **Research findings** are captured on a throwaway `research/<name>` branch and
  never merged; the task keeps a pointer to them rather than the findings.
- **Graduating fog**: a resolved ticket moves whatever its answer made specifiable
  out of `## Not yet specified` in the map and into new tasks, wired in a second
  pass once the tasks have numbers.

Resolve no more than one ticket per session, research tickets excepted.
