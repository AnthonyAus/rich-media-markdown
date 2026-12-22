# event-bus Specification

## Purpose

The event bus carries something an app has to say to another app in the same document,
over channels the standard already defines.

## Requirements

### Requirement: An event carries five things

An event SHALL carry an EventId, an Event Action, the subject's value, the sender's
identity, and a stable identifier for the codeblock it came from.

#### Scenario: An event is published

- **WHEN** an app publishes an event
- **THEN** all five are present on what the host receives

#### Scenario: A field is missing

- **WHEN** an event arrives without one of them
- **THEN** it is not delivered, and the sender's card says why

### Requirement: The bus rides the standard's channels

An app SHALL push an event with `ui/update-model-context`, carrying its event as
structured content. The host SHALL deliver it with `tools/call` to the receiving app's
registered tool, which it learns from `tools/list`. A prompt for the harness SHALL ride
`ui/message`. No message of our own invention SHALL be added.

#### Scenario: An app publishes

- **WHEN** an app pushes an event
- **THEN** the host receives it as structured content on the standard channel

#### Scenario: Delivery to a receiver

- **WHEN** the host delivers the event
- **THEN** it calls the receiving app's registered tool with the event

### Requirement: Every matching app receives the event

An event SHALL be delivered to every mounted app whose registered tool matches the
configured mapping for the sender's language. Delivery SHALL be a broadcast, not a
choice of one.

#### Scenario: Two apps are mapped

- **WHEN** two mounted apps match the mapping
- **THEN** both receive the event

#### Scenario: An app is mapped but not mounted

- **WHEN** a mapped app is not currently mounted
- **THEN** it does not receive the event, and the sender is not told it was missed

### Requirement: An event stays inside its document

An event SHALL be delivered only within the document that produced it. An app in
another document SHALL NOT receive it.

#### Scenario: The same app in two documents

- **WHEN** an event is published in one of two documents holding the same app
- **THEN** only the first document's apps receive it

### Requirement: An event is never swallowed

An event the host cannot deliver SHALL be reported on the sender's card, naming what was
not accepted and why.

#### Scenario: No app is mapped to receive

- **WHEN** an event is published and no mounted app matches the mapping
- **THEN** the sender's card reports that nothing accepted it

#### Scenario: The receiver's tool fails

- **WHEN** delivery to a receiver fails
- **THEN** the sender's card reports the failure

### Requirement: Identical pushes are not deduplicated

The host SHALL NOT suppress two identical pushes from an app. The standard permits them
and an app may mean to send the same thing twice.

#### Scenario: The same event twice

- **WHEN** an app pushes an identical event twice
- **THEN** both are delivered

### Requirement: An event asks no consent

Publishing and delivering an event SHALL NOT ask for consent. Consent was given when the
app was mounted.

#### Scenario: An event from a consented app

- **WHEN** an app that was consented to at mount publishes an event
- **THEN** no consent is asked

### Requirement: An event may prompt but never send a turn

An event directed at the harness SHALL put a prompt in its composer. It SHALL NOT send a
turn on an app's word.

#### Scenario: An app asks for a prompt

- **WHEN** an app publishes an event asking the harness for a prompt
- **THEN** the prompt appears in the composer for the person to send

### Requirement: A mounted app is told what it was given

A mounted app SHALL receive the tool input carrying its complete arguments after it
initialises, and a tool result when execution completes.

#### Scenario: An app mounts with arguments

- **WHEN** an app is mounted with arguments
- **THEN** it receives them as tool input after initialising

#### Scenario: Execution completes

- **WHEN** the app's execution completes
- **THEN** it receives the result

### Requirement: A feedable candidate declares its argument mapping

A candidate that may be fed by an event SHALL declare an argument mapping in
configuration. There SHALL be no conventional key assumed in its absence.

#### Scenario: A mapping is declared

- **WHEN** a candidate declares how its arguments are filled
- **THEN** events fill those arguments

#### Scenario: No mapping is declared

- **WHEN** a candidate declares no mapping
- **THEN** mounting still works and feeding is reported as unavailable rather than
  guessed at
