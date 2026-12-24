# guidance — delta

## ADDED Requirements

### Requirement: The guidance answers before it explains

The skill's `SKILL.md` SHALL open with the invocations a caller is most likely to need, written so
they can be sent as they stand, and SHALL place its explanation of what a Space is after them. Every
tool named in the skill SHALL be named together with the argument it takes.

Detail a caller does not need in order to make their first correct call SHALL live beneath the main
document, reached by reading a further file the same server serves. A skill SHALL be self-contained:
every file it refers to is served by the server that serves the skill, and none of them comes from
the Space or from outside the process.

#### Scenario: Someone asks to see a document

- **WHEN** the skill is read by someone who wants a document shown
- **THEN** the first section names the tool and its argument exactly, and needs no other file

#### Scenario: Two similar tools disagree about an argument name

- **WHEN** one tool takes `directory` and another takes `path`
- **THEN** each is listed with its own name, so the difference is stated rather than discovered

#### Scenario: Detail is reached only when it is needed

- **WHEN** a host reads `SKILL.md` and asks the first question the recipes raise
- **THEN** the answer required no second read, and the ones after it can name a file to read next

#### Scenario: Everything referred to is served here

- **WHEN** `SKILL.md` points at a further file
- **THEN** that file is served by this server alongside the skill, and its digest appears in the
  manifest, so a caller is never sent to read something outside the process

### Requirement: The description says what people come here for

The skill's frontmatter `description` SHALL cover reading a document back out of a Space as well as
authoring it, mounting an app, and diagnosing a fence, because a host chooses a skill on that text
alone.

#### Scenario: A host matches an intent to show a document

- **WHEN** a host looks for a skill to answer "show me this document"
- **THEN** the description names showing and reading documents, not only authoring and mappings

#### Scenario: The description still fits the server

- **WHEN** the description claims something the server does not do
- **THEN** the existing check that the guidance cannot drift from the code fails
