# Design

## Context

T03 settled this before any code existed, and two later decisions bear on it. The
Space-level file sits at the Space root, so it is part of the Space and may be
committed — which is why secrets are excluded from it rather than merely discouraged.
And T09 settled that a candidate is reached through Storage and mounted as a resource,
which is why a candidate names a resource URI rather than a tool: a tool says what to
call once, a resource says what to mount.

## Goals / Non-Goals

**Goals:**
- One place that answers "what may render this language".
- A file a person can edit by hand, because it will be.
- Faults that point at the block that needs them.

**Non-Goals:**
- No configuration user interface beyond a validating form over the file.
- No secrets in the Space, no matter how convenient.
- No per-document configuration. The Space is the unit.
- No hot reload of the person-level file mid-session; the Space-level file is read with
  the Space it belongs to.

## Decisions

**Two files rather than one, because they have different owners.** Servers and secrets
belong to a person and follow them between Spaces. Mappings belong to a Space and are
worth committing beside its documents. One file cannot serve both without either
leaking secrets or losing the mappings.

**The Space wins on conflict** because a Space-level entry is the more specific one, and
because the person editing a document expects that document's own configuration to be
obeyed.

**A candidate names a resource URI, not a tool.** A tool is something to call; a
resource is something to mount. T02's obligations bind the mount, so the mapping has to
name the mount.

**Order carries meaning, and the first candidate is the fallback.** Writing order is the
only ordering a file can express, so making it meaningful costs nothing; and a
documented fallback means a block with candidates and no recorded choice still shows
something rather than nothing.

**The file is the record.** A form with its own state is a second source of truth, and
the moment the file is edited by hand the two disagree. Validating over the file keeps
hand editing and the form honest with each other.

**Faults attach to blocks, not to start-up.** A wall of errors at start-up tells a
person nothing about which document is broken. Attaching a fault to the blocks that
need it means the document keeps rendering and the fault is where it is noticed.

## Risks / Trade-offs

- **The Space-level file is committed, and so is its mistakes.** A malformed mapping
  lands in the repository and breaks the same blocks for everyone who pulls it. The
  mitigation is that faults name the block and the fix rather than failing quietly.
- **Order-as-meaning is implicit.** Reordering a list to change the fallback is not
  obvious to a reader, so the fallback rule has to be documented where people write
  configuration.
- **The file names are provisional until now.** T03 called them tentative; they are
  pinned here, and a change after this one would have to migrate them.
