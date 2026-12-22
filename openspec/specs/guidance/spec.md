# guidance Specification

## Purpose

TBD - created by archiving change add-guidance. Update Purpose after archive.

## Requirements

### Requirement: Guidance ships with the server

The server SHALL publish guidance about how to use it, and SHALL NOT require it to be installed
separately.

#### Scenario: An agent finds the guidance

- **WHEN** a host lists this server's resources
- **THEN** `skill://rich-media-markdown/SKILL.md` is listed with a markdown media type
- **AND** reading it returns frontmatter naming the skill and describing when to use it

#### Scenario: A host offers it as an instruction

- **WHEN** a host lists this server's prompts
- **THEN** it is offered how to use the server, how to map an app, and why a codeblock may be
  showing its source

### Requirement: One source for the guidance

The prompts and the resource SHALL be drawn from one text, so they cannot contradict each other.

#### Scenario: A question is answered from the same text

- **WHEN** a prompt is fetched
- **THEN** its answer is a part of the document the resource serves, not a second account

### Requirement: The guidance cannot drift from the code

The guidance SHALL name only things that exist, because guidance that has drifted is worse than none: it sends someone to fix a file that was renamed.

#### Scenario: A tool named in the guidance exists

- **WHEN** the guidance names a tool
- **THEN** that tool is registered by the server

#### Scenario: A file named in the guidance exists

- **WHEN** the guidance names a configuration file or a command
- **THEN** it matches the name the code uses
