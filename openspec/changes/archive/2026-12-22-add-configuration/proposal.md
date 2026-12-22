# Proposal

## Why

A codeblock says `d2`. Nothing says which app may render it, from which server, or
what to fall back to when none answers. Without a place where that is written down, the
chooser has nothing to choose from and a block that fails has no cause to report.

## What Changes

- Two configuration files, merged: a **person-level** file holding servers and secrets,
  and a **Space-level** file at the Space root holding mappings. The Space wins on
  conflict.
- Server entries in the shape the ecosystem already uses — a command with arguments and
  environment, or a URL.
- A candidate names a **resource URI and the server that serves it**, not a tool.
- Order is meaningful: the order given is the order offered, and the first candidate is
  the fallback.
- The file is the record. A validating form is drawn over it, never a second source of
  truth.
- Faults are reported against the codeblocks that need them, not as a wall of errors at
  start-up.

## Capabilities

### New Capabilities
- `configuration`: what may be configured, in which file, how the two merge, what a
  candidate is, and how a fault is reported against the block that needs it.

### Modified Capabilities

None yet to modify. `space-storage` from `add-space-and-storage` reads the document
extension list from configuration; that requirement is unchanged here, only its source
becomes real.

## Impact

- The person-level file lives under the user's configuration directory; the Space-level
  file sits at the Space root and is therefore part of the Space, and may be committed.
- Names for both files are provisional from T03 and are pinned here.
- Secrets live only in the person-level file, never in the Space-level one, because the
  Space may be shared.
- Depends on `add-space-and-storage` for the Space root the Space-level file is read
  from.
