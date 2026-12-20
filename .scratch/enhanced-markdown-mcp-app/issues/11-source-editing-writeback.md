# How does source editing write back to the Space?

Type: grilling
Status: open
Blocked by: 04, 06

## Question

The v1 app edits: a text editor over a **Document**, writing back into the
**Space**. Charting settled that a **Codeblock Preference** write already touches
the file, so editing and preference-writing are the same problem wearing two hats.

Settle: when a write happens (on save, on blur, continuously), whether writes are
atomic and what happens to a partially written file; how the app notices its own
write versus an external one; conflict behaviour when the file changed underneath;
undo, and whether undo survives a reload; and what the editor is — a ported or
existing component versus something written here — with the rich editor ruled out
of scope for now, so the choice must not foreclose it.
