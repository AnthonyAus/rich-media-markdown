/**
 * Adding a concept from a selection.
 *
 * The prompt this offers is written for the knowledge skill: the words the person highlighted, and
 * where they came from, so that what comes back can be linked from them rather than merely mentioned.
 */
export interface ConceptRequest {
  /** The words as highlighted. */
  readonly selection: string;
  /** The document they were highlighted in, relative to the Space. */
  readonly from: string;
  /** What the person wrote in the box, if anything. */
  readonly description: string;
}

/** The prompt, and why it says what it says. */
export function conceptPrompt(request: ConceptRequest): string {
  const description = request.description.trim();
  const lines = [
    "Use the knowledge skill to add this as a new concept and place it in the Space.",
    "",
    `Concept from the highlighted text in ${request.from}:`,
    `> ${request.selection}`,
  ];
  if (description.length > 0) lines.push("", "Description given:", description);
  lines.push(
    "",
    "Then reply with the new page's relative path so the document can link to it.",
  );
  return lines.join("\n");
}

/**
 * What the button has said, in order.
 *
 * Stages are named by what has happened rather than by a spinner: a button that says "sending" and
 * then "done" without saying to what is a button whose states nobody can tell apart.
 */
export type ConceptStage = "ask" | "queued" | "failed";

/** The words on the button at each stage. */
export function conceptStageLabel(stage: ConceptStage, harness: string): string {
  switch (stage) {
    case "ask":
      return `send to ${harness}`;
    case "queued":
      // Said by what has happened: the offer waits in the Space's own queue, and the harness sees
      // waiting offers on its next turn. Nothing was sent into anyone's chat.
      return `queued for ${harness}`;
    case "failed":
      return `not offered — try again`;
  }
}
