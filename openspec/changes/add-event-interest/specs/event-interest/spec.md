# Spec Delta

## Purpose

What a mounted app says it wants to hear from the bus, what the default is when it says nothing,
the one narrowing allowed, and what the host owes a receiver that arrives late — so two apps in one
document stay in step without anyone wiring them together by hand.

## ADDED Requirements

### Requirement: An app expresses interest by registering a tool to be called

An app SHALL express what it wants to hear by registering a tool the host may call with an event.
An app that registers no such tool SHALL NOT receive events. There SHALL be no second declaration
format beside the tool the app already serves.

#### Scenario: An app registers a tool

- **WHEN** a mounted app registers a tool the host can call with an event
- **THEN** it is a receiver of events in its document

#### Scenario: An app registers none

- **WHEN** a mounted app registers no tool
- **THEN** it renders as usual and receives no event

### Requirement: The default is every event in the document

A receiver SHALL receive every event published in its document unless it declares otherwise.
Receiving everything SHALL NOT require any authoring, file, or consent beyond mounting.

#### Scenario: Two receivers declare nothing

- **WHEN** two mounted apps register tools and neither narrows anything
- **THEN** both receive an event published by either

#### Scenario: A third cell joins later

- **WHEN** another app mounts in the same document with a tool to be called
- **THEN** it receives events without anybody editing a mapping

### Requirement: Interest narrows by whole names only

A receiver MAY narrow what it receives to a list of EventIds it names itself. Matching SHALL
compare whole names for equality and SHALL NOT interpret patterns, paths into an event's payload,
or conditions on their contents. An EventId named that matches nothing SHALL be kept rather than
reported as an error.

#### Scenario: A receiver names one subject

- **WHEN** a receiver lists one EventId and an event about another arrives
- **THEN** it is not delivered to that receiver and is still delivered to others

#### Scenario: A partial name is not a match

- **WHEN** a receiver names `scene.selection` and an event about `scene.selection.done` arrives
- **THEN** it is not delivered to that receiver

### Requirement: Interest is restated at runtime and kept nowhere but memory

A receiver SHALL be able to restate its interest after it initialises, and each restatement SHALL
replace the interest held for it rather than add to it. Interest SHALL NOT be written to a Document,
to a configuration file, or anywhere that outlives the mount.

#### Scenario: A receiver restates

- **WHEN** a mounted app restates its interest
- **THEN** the interest held for it becomes exactly what it just said

#### Scenario: An app unmounts

- **WHEN** a mounted app goes away with its document torn down
- **THEN** no record of its interest remains

### Requirement: The host fills a late receiver from the latest value per subject

The host SHALL hold the most recent event for each subject in its document, and SHALL fill a
receiver with those latest values when the receiver first answers for a subject it has not yet been
told about. Filling SHALL happen after the receiver initialises, never before.

#### Scenario: A cell mounts after the event

- **WHEN** an event is published and an app with a tool to be called mounts afterwards
- **THEN** that app is called with the latest value for the subjects it declared

#### Scenario: Nothing was ever published for a subject

- **WHEN** a receiver is filled and no event exists for a subject it named
- **THEN** it is told nothing about that subject rather than sent an invented value

### Requirement: Replayed values collapse, delivered events do not

Consecutive identical values held for one subject SHALL be collapsed into the single latest one, so
replay does not repeat what a receiver already holds. This SHALL NOT apply to delivery: an event an
app publishes SHALL reach its receivers however alike it is to the last one.

#### Scenario: The same value twice

- **WHEN** two events for one subject carry the same value and a receiver is filled afterwards
- **THEN** the receiver is called once for that subject

#### Scenario: A repeated publication still arrives

- **WHEN** an app publishes an event identical to the previous one
- **THEN** every receiver gets it again

### Requirement: Interest changes nothing about boundaries

Narrowing, replay and filling SHALL stay inside the document that produced the events. A receiver
SHALL NOT be filled from a value published in another document.

#### Scenario: The same app in two documents

- **WHEN** an app mounts in a second document holding the same subjects
- **THEN** it is filled only from values its own document produced
