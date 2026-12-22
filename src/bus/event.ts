/**
 * What an app may publish, and what makes it an event rather than noise.
 *
 * Five fields are required: an identity for this event, what happened, what it is about, who
 * sent it, and which codeblock sent it. Each earns its place. The identity is what lets a
 * receiver notice a repeat. The action is what a receiver routes on. The subject is what a
 * receiver checks it can act on at all. The sender and the codeblock are what keeps one app's
 * event out of another's, and what lets a card report "your neighbour published something"
 * instead of nothing happening.
 */

export interface BusEvent {
  /** An identity for this event. Not a deduplication key — see `EventBus`. */
  readonly eventId: string;
  /** What happened: a form changed, a node moved, a selection was made. */
  readonly action: string;
  /** What it is about. */
  readonly subject: string;
  /** Who published it. */
  readonly sender: string;
  /** Which codeblock published it. */
  readonly codeblock: string;
  /** Whatever the app chose to say beyond the five. */
  readonly payload?: unknown;
  /** A prompt for the harness, if the app offered one. Never sent by us. */
  readonly prompt?: string | undefined;
}

export class EventIncomplete extends Error {
  constructor(readonly missing: readonly string[]) {
    super(`That event is missing ${missing.join(", ")}, and cannot be routed without it`);
    this.name = "EventIncomplete";
  }
}

const REQUIRED = ["eventId", "action", "subject", "sender", "codeblock"] as const;

/**
 * Read an event from what an app pushed.
 *
 * The fields may arrive nested under the push's structured content, because that is where a
 * tool's result carries structure; a flat object is accepted too, because an app should not
 * have to know which shape we prefer.
 */
export function readEvent(message: unknown): BusEvent {
  const source = structuredContentOf(message) ?? asObject(message);
  const missing = REQUIRED.filter((field) => {
    const value = source[field];
    return typeof value !== "string" || value.length === 0;
  });
  if (missing.length > 0) throw new EventIncomplete(missing);

  return {
    eventId: source["eventId"] as string,
    action: source["action"] as string,
    subject: source["subject"] as string,
    sender: source["sender"] as string,
    codeblock: source["codeblock"] as string,
    payload: source["payload"],
    prompt: typeof source["prompt"] === "string" ? source["prompt"] : undefined,
  };
}

function structuredContentOf(message: unknown): Record<string, unknown> | undefined {
  const outer = asObject(message);
  const inner = outer["structuredContent"];
  if (inner === undefined || inner === null || typeof inner !== "object") return undefined;
  return inner as Record<string, unknown>;
}

function asObject(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export const REQUIRED_FIELDS = REQUIRED;
