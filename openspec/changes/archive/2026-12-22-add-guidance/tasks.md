# Tasks

Each task names what settles it. A task is done when its behaviour is observable.

- [x] 1.1 Publish the guidance as a resource in Agent Skills' shape, at a stable URI. Done when
  listing resources shows it and reading it returns frontmatter and body.
- [x] 1.2 Offer it as prompts, cut from the one text. Done when each prompt's answer is a part of
  the document, not a second account.
- [x] 1.3 Guard against drift: every tool and file the guidance names must exist. Done when a
  renamed tool or file fails a test.
- [x] 1.4 Write nothing to a home directory. Done when the guidance contains no install step.

**Done, and one finding worth recording.** The guidance names `mount_codeblock_app` and
`unmount_codeblock_app`, which register **only when the server can mount** — a test that built a
server without them failed on the drift guard, which is the guard working. The fixture now wires
mounting the way the CLI does, rather than the guidance being softened to match a gap in a test.
