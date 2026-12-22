# codeblock-app-hosting Specification

## Purpose

What the host owes an app it frames: where it is served from, what it may reach, how
long it lives, and what it costs.

## Requirements

### Requirement: One frame, one server, on an origin the host controls

An app SHALL be framed from an endpoint on the previews origin that the host controls,
and that endpoint SHALL serve the app's bytes with real Content-Security-Policy headers
rather than a meta tag. The framed origin SHALL differ from the host's own origin.

#### Scenario: An app is served

- **WHEN** an app is mounted
- **THEN** its document is served from the previews origin with CSP headers set by the
  server, not by the document

#### Scenario: Host and frame share an origin

- **WHEN** the frame would be served from the host's own origin
- **THEN** it is not, because the host and the frame must differ

### Requirement: Apps own their own assets

An app SHALL reference its own assets relative to its own origin, and the host SHALL
serve them from there. A missing asset SHALL be reported on the card rather than failing
silently.

#### Scenario: An app loads its script and style

- **WHEN** an app references its own assets
- **THEN** they are served from the previews origin

#### Scenario: An asset is missing

- **WHEN** an app references an asset that is not there
- **THEN** the card reports it, naming the asset

### Requirement: A grant per mounted card

Each mounted card SHALL receive its own grant from the host, and a grant SHALL NOT be
shared between cards or reused across mounts.

#### Scenario: Two cards from one server

- **WHEN** two cards mount apps from the same server
- **THEN** each holds its own grant

#### Scenario: A grant outlives its card

- **WHEN** a card is torn down
- **THEN** its grant no longer works

### Requirement: Consent is asked once per server and remembered

Consent to mount SHALL be asked once per server and remembered thereafter. Mounting
SHALL NOT ask again for a server already consented to.

#### Scenario: The first app from a server

- **WHEN** the first app from a server is mounted
- **THEN** consent is asked

#### Scenario: A later app from the same server

- **WHEN** another app from that server is mounted
- **THEN** no consent is asked

### Requirement: The resource is served under the host's obligations

A resource URI SHALL begin `ui://`. An app declaring `_meta` SHALL be served with the
profile mime type. An app declaring no `_meta` — serving plain HTML — SHALL be coped
with under the restrictive default, which SHALL NOT be widened to accommodate it.

#### Scenario: A well-formed app

- **WHEN** a resource declares `_meta` with a profile mime type
- **THEN** it is served as such

#### Scenario: A plain-HTML app

- **WHEN** a resource serves plain `text/html` and declares no `_meta`
- **THEN** it is mounted under the restrictive default CSP, and nothing is widened for
  it

### Requirement: The default CSP is restrictive and is not widened

The default policy SHALL deny what an app has not been given: no connections, no
objects, and scripts and styles only from itself. It SHALL NOT be widened to make a
particular app work.

#### Scenario: An app tries to connect out

- **WHEN** an app attempts a network connection it was not granted
- **THEN** the attempt is blocked by the policy

### Requirement: A resource is capped in size

A resource SHALL be refused above a size cap of 5 MiB, and the refusal SHALL be reported
on the card.

#### Scenario: A resource within the cap

- **WHEN** a resource is under 5 MiB
- **THEN** it is served

#### Scenario: A resource above the cap

- **WHEN** a resource exceeds 5 MiB
- **THEN** it is refused and the card says why

### Requirement: A card is torn down only when the document goes

A mounted card SHALL stay mounted for as long as the document is open. Teardown SHALL
happen when the document is closed, and the host SHALL tell the app first.

#### Scenario: The document is closed

- **WHEN** the document goes away
- **THEN** each mounted app is told to tear down before its frame is removed

#### Scenario: Scrolling away

- **WHEN** a mounted card scrolls out of view
- **THEN** it is not torn down

### Requirement: View state is not advertised

The host SHALL NOT advertise view-state persistence in this version.

#### Scenario: An app asks about view state

- **WHEN** an app attempts to persist view state
- **THEN** the host has not advertised the capability, and the app's state is not
  restored across mounts

### Requirement: Mounting is not opening an entrypoint

Rendering a codeblock SHALL NOT be treated as opening a server-declared entrypoint.
Entrypoints are host-UI affordances declared by a server, and mounting a card is neither.

#### Scenario: A server declares entrypoints

- **WHEN** a server declares an entrypoint and a document mounts one of its apps
- **THEN** the mount does not open the entrypoint
