# Design: add-teach-mode

## Context

See proposal.md — Why. What shapes the approach is what already exists:

- **The View cannot be pushed to.** A card receives no push from anywhere; what leaves the frame
  is a record, and what comes back is read by id — the discipline the offer queue, the edit
  records and the comment board all keep (`.markdown-mcp/offers.jsonl`, `comments.jsonl`). The
  View already polls the board for replies beside its comment poll, every `commentPollIntervalMs`
  (2500 ms by default).
- **A mounting call's arguments arrive once**, at boot, via `ui/notifications/tool-input`, and the
  bridge keeps what it hears from the second the page loads (`settleMount`). The View already reads
  its opening document this way.
- **The skill is published with the server** — SKILL.md plus `references/`, manifest computed from
  the bytes served, and a guidance test that asserts every name the skill carries is load-bearing.
- **The display mode is already held.** The View learns what the host has at the handshake
  (`hostContext.availableDisplayModes`) and changes mode through `ui/request-display-mode`, the
  host answering with the mode it *ended* in — not always the one asked for. The bar's fullscreen
  control and the shell's fullscreen handling ride that same channel.
- **The surfaces to teach already exist**: the command bar's eight controls, the comment thread,
  the card's candidate chooser, the TOC popup, the context-menu keys (ContextMenu / Shift+F10 /
  Cmd+Shift+M), and the byte-fidelity save path that only writes in Edit Mode on a person's save.

## Goals / Non-Goals

**Goals:**

- A request filed from either channel is performed by the View the person is looking at, once, in
  the whole window when the host has one.
- The walkthrough is honest: what it flashes is what happens, and what happens leaves no trace —
  the document ends byte for byte as it began.
- The player knows nothing about this app: scripts in, surface adapter out, recipes as data served
  from one source. The dashboard (or any later surface) reuses it by supplying targets and recipes.

**Non-Goals:**

- No new channel into the frame (no server-push, no new transport) — the board and the mount
  arguments are the channels, and both already exist.
- No teaching of surfaces that do not exist yet (vim mode, the verbatim surface, the dashboard
  canvas). Recipes for them are later catalogue entries, which is the point of recipes being data.
- No on-screen confirmation gate: confirmation is the agent's contract with the person, made in
  the thread or the prompt before the request is filed (D6).
- No expiry or cancellation tool for waiting requests in v1 (D9).

## Decisions

**D1 — A request rides a board, not a tool result.** The agent files `teach` and the request waits
on a board like an offer; an open View claims it by polling. The alternative — teaching solely
through the mounting call's arguments — covers the cold mount but not the View that is already
open, which is the common case for the comment path: the person is looking at the document when
they ask. Polling beside the comment poll costs one more `tools/call` per interval over a tiny
file, the same shape as `_comment_replies` already pays. The `teach` tool still declares
`_meta.ui` like our other tools, so a request filed from the harness prompt opens the View on the
asked document and teaches at boot from the mount arguments — both channels, one record, deduped
by id.

**D2 — The script is served by the server, on claim.** `take_teach` hands back the request and its
script; the View holds no recipes. One source means the catalogue test can walk the same data the
player performs, and a recipe added to the server is teachable with no View release. Scripts are
data (D3), validated with the same zod strictness the rest of the server uses.

**D3 — The player is a module with a surface adapter.** `src/teach/` holds the script types, the
player, and the rich-media recipes. The player takes: a script; a resolver (target name → element
or region); a dispatcher (perform a step's action, dispatch a chord); a card host (place the
flash card, show progress); and a clock. Everything else — cursor travel, the pre-action flash,
the perform/demonstrate rule, Escape precedence, what was opened and must be closed on exit — is
the player's. The shell supplies the adapter for its command bar, editor and cards; a unit test
drives the player over a stand-in surface to prove the split. Reuse later is a new adapter and new
recipes, never a fork of the player.

**D4 — Steps perform, except the ones that write.** The person's ask is to watch the interface
work, so steps fire for real: the TOC opens, the chooser toggles, the mode switch moves. The line
is the write path — a step whose action would change the document, save, reconfigure or
mount/unmount is marked `demonstrate`: it flashes and the card explains, nothing fires. The
guarantee is testable: every catalogue recipe, performed to its end on a clean document, leaves
the fingerprint unchanged and the document undirty. The save recipe teaches the *location* of
Save and when it writes; it does not write. (Clicking Save on a clean document would be a no-op
today, but the recipe does not lean on that — the guarantee is the script's, not the shell's
accident.)

**D5 — Chords are dispatched when the recipe says they can be.** A performable chord step sends
its key sequence to the surface as synthetic key events; our listeners do not check
`isTrusted`, so the context menu opens as if pressed. A chord the recipe marks demonstrated shows
the key caps only. The risk is a host that swallows synthetic events into its own frame — that is
what the FreeHand spike (tasks 1.1) is for; the popup-only fallback needs no code change, only a
recipe flag.

**D6 — Confirmation is the skill's contract, echoed on screen.** The skill directs the agent: when
a comment or the prompt carries "show me how" / "teach me how", answer what was asked for — on the
thread or in the chat — and only then file the request. The server does not police it: a
`confirmed` flag the agent could always set is theater. What the View owes is the echo — the first
flash card restates the request ("You asked: teach me how to save"), so what the person confirmed
is what performs.

**D7 — Escape belongs to the session while one runs.** Today Escape leaves comment mode and closes
menus. While a session runs the player holds the keyboard for Escape: one press ends the session,
and the next press behaves as it would have. The player captures on the same page-level listener
pattern the comment mode uses, ordered ahead of it.

**D8 — The tool family mirrors the boards.** `teach` (file), `pending_teach` (list, filtered by
document), `take_teach` (claim, returns script), `complete_teach` (report outcome, removes),
`list_teach_recipes` (catalogue). Names follow `pending_offers`/`take_offers` and
`pending_comments`/`reply_comment`; a reader of one board reads the next the same way. The take
marks the claimant, so a request is performed once even if two Views look at once.

**D9 — Waiting requests wait.** No TTL, no expiry, no drop tool in v1: a request for a document
nobody opens is machine state beside the documents, safe to delete with the board, and visible in
`pending_teach` so the agent can say plainly that nobody has taught it yet. Expiry is a question of
numbers later, like the frames-per-document ceiling.

**D10 — Fullscreen first, and the mode is the person's afterwards.** A session asks for fullscreen
before its first step, through the display-mode channel the shell already holds — no new protocol
message. The ask is bounded: the host answers with the mode it ended in, and if that is not
fullscreen — or the host has no fullscreen at all — the session performs in the mode it has.
Teaching is never blocked by the window; a walkthrough that refuses to start because a host lacks
a mode would be worse than a walkthrough in an inline frame. The alternative — restoring the
previous mode when the session ends — was rejected: the person asked to be taught in the whole
window and gets to keep it; leaving fullscreen is theirs to do, by the host's own gesture or the
bar's control, once the cursor is gone. Escape's precedence is unchanged: one press ends the
session, and the host's own Escape behaviour for fullscreen belongs to the host.

## Risks / Trade-offs

- **A host swallows synthetic key events** (D5) → the FreeHand spike settles it before the player
  is built; the demonstrated-chord fallback is a recipe flag, not a redesign.
- **FreeHand opens a second View card for a `teach` call while one is already open** → the claim
  is by id and once (D1/D8); a second card that finds the request claimed simply holds its
  document. The spike also answers what the host does.
- **A session performs while the person is mid-edit** → the player never touches the editor and
  never writes (D4); the pointer is held, the document is not. A recipe that would switch modes
  checks the shell's dirty state and skips its switch rather than racing the person's words.
- **Poll cost grows with the board** → the board holds waiting requests only, completed ones are
  removed, and the interval is the comment poll's. Cost at scale is the same fog entry as frames
  per document, not a new one.
- **A host refuses fullscreen or lands elsewhere** (D10) → the session performs in the mode the
  host has; the spike (1.1) confirms the request lands from a frame at all, and the refusal path
  needs no special handling because the answer is already read as "the mode the host ended in".
- **Recipes drift from the surfaces they teach** → the catalogue test walks every step target
  against the surface registry, so a renamed icon or moved chord fails the test, the way the
  guidance test fails on a renamed tool.

## Migration Plan

Additive: no existing behaviour moves, no data migrates. Rollback is removing the five tools, the
board file and the player — the board is machine state, safe to delete, and no document carries
teach state.

## Open Questions

- Whether a session should end in "your turn" — the cursor hands back and the next recipe's first
  step waits for the person's own press. Feels right; changes no requirement, it is a recipe flag.
- Whether the chooser recipe should toggle a real candidate (it is non-persistent by decision, so
  a real toggle is safe) or demonstrate. Leans real; settles with the first recipe authoring pass.
- What the dashboard's adapter owes the player once someone builds one — canvas targets, card
  frames, its own chords. Named here so the player's seams are cut for it, answered when it is
  built.
