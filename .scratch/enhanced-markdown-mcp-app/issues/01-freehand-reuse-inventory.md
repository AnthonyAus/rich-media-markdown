# What exactly do we take from FreeHand, and in what form?

Type: research
Status: open

## Question

Charting settled on reusing as much of Microsoft FreeHand as possible, ported to
TypeScript rather than forked. FreeHand is MIT (Microsoft Corporation), so
reusing it is a licensing question only about attribution.

Inventory the four candidate pieces and answer, for each: take it as-is, port it,
rewrite it, or leave it behind — and what it costs to do so.

- `src/freehand/web/md.js` — the hand-rolled Markdown renderer with its own
  syntax highlighter. Is it separable from FreeHand's app state, and how much of
  it does a document viewer actually need?
- `src/freehand/web/app.js` — `WidgetBridge`, `mountWidget`, and the
  `ui/initialize` / `ui/notifications/size-changed` conversation.
- `src/freehand/html_preview.py` — the previews origin: per-instance grants, CSP
  composition from declared domains, size ceilings.
- `src/freehand/mcp.py` — the JSON-RPC client and how it declares the extension.

Also settle: where attribution lives in our repo, and whether any of it carries
third-party works of its own (see FreeHand's `THIRD_PARTY_NOTICES.md`, which
already tracks items inside `md.js`).

Findings land on a throwaway `research/freehand-reuse-inventory` branch, never
merged; this ticket keeps a pointer to them.
