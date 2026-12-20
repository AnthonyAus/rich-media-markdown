# How is the Codeblock Preference encoded, and who is allowed to write it?

Type: grilling
Status: open

## Question

This is the most load-bearing decision in the effort. Charting settled that the
person's choice of **Active Codeblock App** is written back into the document
itself rather than kept beside it, so it survives git, clones and other editors.

That means *viewing* a document can write to it. Settle:

- The exact encoding in the info string, and the rule that a renderer which does
  not understand it still reads the block as plain content of that language.
- Whether the write happens on toggle only, and whether it is ever batched or
  deferred.
- Who may write: the viewer, the source editor, the **Workspace Server** (charting
  ruled it read-only, so presumably nobody), and what happens if two writers race.
- How a write is made safe: atomic replace, preservation of everything else in the
  file byte-for-byte, and behaviour when the file changed underneath.
- Whether an unmapped or unknown app name is refused, kept, or cleaned up.

Test the encoding against real documents: nested ticks, a language already carrying
attributes, an indented block inside a list, and a block inside HTML.
