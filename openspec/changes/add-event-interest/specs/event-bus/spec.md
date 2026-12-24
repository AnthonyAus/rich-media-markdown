# Spec Delta

## MODIFIED Requirements

### Requirement: Every matching app receives the event

An event SHALL be delivered to every mounted app that has registered a tool the host may call with
it, within the document that produced it. A receiver narrows what it takes by naming EventIds of its
own; an app that names none receives everything. Delivery SHALL remain a broadcast rather than a
choice of one, and no configuration mapping SHALL be required for an app to receive an event.

#### Scenario: Two apps are mapped

- **WHEN** two mounted apps register a tool the host may call with an event
- **THEN** both receive the event

#### Scenario: One app narrows itself

- **WHEN** one of the two apps names EventIds it cares about and an event arrives about another
- **THEN** only the app that named nothing receives it

#### Scenario: An app registers no tool

- **WHEN** an app in the document registers no tool to be called with an event
- **THEN** it does not receive the event, and the sender is told nothing accepted it

#### Scenario: An app is mapped but not mounted

- **WHEN** an app that would receive is not currently mounted
- **THEN** it does not receive the event, and the sender is not told it was missed

### Requirement: An event carries five things

An event SHALL carry an EventId, an Event Action, the subject's current value as a whole, the
sender's identity, and a stable identifier for the codeblock it came from. The value SHALL be what
the subject is now rather than a difference from what it was, so that receiving an event twice or
out of order leaves a receiver holding the same state.

#### Scenario: An event is published

- **WHEN** an app publishes an event
- **THEN** all five are present on what the host receives, and the value stands alone

#### Scenario: A field is missing

- **WHEN** an event arrives without one of them
- **THEN** it is not delivered, and the sender's card says why

#### Scenario: A receiver holds a repeat out of order

- **WHEN** a receiver gets an older value for a subject after a newer one
- **THEN** it can tell which is newer from what it holds, because the value is whole rather than a step
