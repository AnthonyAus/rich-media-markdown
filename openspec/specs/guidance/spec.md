# guidance

## Purpose

How to use this server, published **with** the server rather than installed beside it. A skill
that has to be installed goes stale in someone's home directory, and a host that never installs it
never sees it.

## Requirements

### Requirement: The server declares the Skills extension

A server exposing skills SHALL declare the `resources` capability **and** the
`io.modelcontextprotocol/skills` extension in its capabilities, per SEP-2640 (Final).

#### Scenario: A client sees the declaration

- **WHEN** a client initialises against this server
- **THEN** its capabilities include `resources` and `io.modelcontextprotocol/skills`
- **AND** the extension states whether directory reading is supported

### Requirement: Skills are discoverable and retrievable

The server SHALL implement `skills/list` and `skills/get`, and SHALL serve the skill's files
through `resources/read`.

#### Scenario: A skill is listed

- **WHEN** a client calls `skills/list`
- **THEN** the result carries `resultType`, `ttlMs` and `cacheScope`
- **AND** each entry carries its URI, its frontmatter preserved unchanged, and a manifest of every
  file it serves

#### Scenario: A skill is fetched by URI, without listing

- **WHEN** a client calls `skills/get` with a URI it already knows
- **THEN** the same entry comes back

#### Scenario: An unknown URI is refused

- **WHEN** a client calls `skills/get` with a URI the server does not serve
- **THEN** it is refused as **Invalid params**, which stops loading

### Requirement: The manifest is computed from the bytes served

A manifest SHALL carry each file's SHA-256 digest and byte size, computed from the bytes
`resources/read` will return. A host verifies both before use, so a manifest that does not match
the served bytes is a skill no host will load.

#### Scenario: A digest matches what is served

- **WHEN** a manifest entry's digest is compared with the SHA-256 of the bytes read back
- **THEN** they are equal
- **AND** the entry's size equals those bytes' length

### Requirement: A SKILL.md satisfies the file rules

`SKILL.md` SHALL begin with YAML frontmatter carrying `name` and `description`, and SHALL live in a
directory whose final path segment matches `name`.

#### Scenario: The directory matches the name

- **WHEN** a client inspects the URI of the served `SKILL.md`
- **THEN** its parent directory's last segment is the skill's `name`

### Requirement: One source for the guidance

The prompts, the resource and the manifest SHALL all be drawn from one text, so they cannot
contradict each other or disagree about what the bytes are.

#### Scenario: A prompt is answered from the same text

- **WHEN** a prompt is fetched
- **THEN** its answer is a part of the document the resource serves, not a second account

### Requirement: The guidance cannot drift from the code

The guidance SHALL name only things that exist, because guidance that has drifted is worse than
none: it sends someone to fix a file that was renamed.

#### Scenario: A tool named in the guidance exists

- **WHEN** the guidance names a tool
- **THEN** that tool is registered by the server

#### Scenario: A file named in the guidance exists

- **WHEN** the guidance names a configuration file or a command
- **THEN** it matches the name the code uses

### Requirement: Nothing is installed

The guidance SHALL be served, not referenced: no install step, no download, no write to a home
directory.

#### Scenario: A host reads it

- **WHEN** a client reads the skill
- **THEN** the guidance arrives in the response
