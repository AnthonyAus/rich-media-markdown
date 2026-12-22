## Why

A skill that has to be installed is a skill that goes stale in someone's home directory, and a
host that never installs it never sees it. This server knows things about itself — what a Space
is, how a mapping is written, why a codeblock shows its source instead of an app — and none of
that reaches an agent today.

## What changes

The guidance is published with the server, through the two mechanisms a host actually surfaces:

- a **resource** at `skill://rich-media-markdown/SKILL.md`, in Agent Skills' shape — frontmatter
  with a name and a description, then the body — so anything that knows the convention reads it
  as a document;
- three **prompts**, which is what a host offers as reusable instructions.

Both are cut from one text in `src/skill/guidance.ts`, so they cannot disagree.

**There is no skill primitive to use.** MCP's capabilities are tools, prompts and resources; the
apps extension never mentions skills. So this is the closest honest thing rather than a made-up
convention.

## Non-goals

- No new capability is declared, because none exists to declare.
- The guidance is not installed anywhere. Nothing is written to a home directory.

## Impact

New capability: `guidance`.
