# Proposal

## Why

The Space can be read and its documents reached, but nothing shows one. Until a
document renders in a shell a person can move through, every later decision — where a
card sits, what a toggle costs — has nowhere to land.

## What Changes

- A shell: a file tree beside the document, the document's path in the URL so it can be
  linked and bookmarked, and one document at a time with back and forward.
- A command bar holding the view/edit toggle, the save state, the way into
  configuration, a table-of-contents popup, and the comment affordance.
- **View mode** renders the document; the source of a codeblock is shown until an app
  mounts over it.
- Our own `code_block` node in place of the preset's, so the info string's attributes
  survive rendering and serialising. T16 found milkdown drops them.
- An empty Space says what it is and how to configure it, rather than showing a blank
  page.

## Capabilities

### New Capabilities
- `document-viewer`: the shell, the modes over one document, what a rendered document
  contains, and the fidelity the editor owes the file it came from.

### Modified Capabilities

None.

## Impact

- **milkdown** (`@milkdown/*`, MIT) renders and edits; the crepe assembly is the
  candidate, with `preserveSource` on for blocks we do not model.
- We own the two runners, the input rule and the create command that the preset's
  code-block plugin would otherwise provide, because its `composed/schema.ts` bundles
  its own node and two definitions would collide.
- **The cost named in T18:** we own code block fidelity across milkdown versions. When
  a milkdown release changes what a code block does, the change is ours to make.
- FreeHand's workbench is **not** taken. Its shell is built around a chat session.
- Out of scope: mounting apps over codeblocks (`add-codeblock-apps`), writing edits back
  (`add-source-editing`), and the comment mini-chat behind the affordance (T19,
  unmapped).
