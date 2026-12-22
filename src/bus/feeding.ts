/**
 * Which apps can be *told* something, which is not the same as which can be shown.
 *
 * An app that registers no tool to receive events is perfectly mountable — it renders, it just
 * has nothing to say and nothing to be said to. Reporting that as "not mapped" would conflate
 * two different absences, and telling the person to fix a mapping would send them looking for a
 * fault that is not there.
 */

import type { Candidate } from "../config/config.js";
import type { BusEvent } from "./event.js";

export interface Feedable {
  readonly candidate: Candidate;
  readonly tool?: string | undefined;
  readonly reason?: string | undefined;
}

export interface ToolInfo {
  readonly name: string;
  readonly description?: string | undefined;
}

/**
 * How an event is filled into a receiver's arguments.
 *
 * The event's own fields go across by name; a receiver that declared a mapping gets what the
 * mapping says. Anything the receiver did not ask for is not sent, because an app handed
 * arguments it never declared is an app being handed surprises.
 */
export function argumentsFor(event: BusEvent, mapping?: Record<string, string>): Record<string, unknown> {
  const fromEvent: Record<string, unknown> = {
    eventId: event.eventId,
    action: event.action,
    subject: event.subject,
    sender: event.sender,
    codeblock: event.codeblock,
  };
  if (mapping === undefined) return fromEvent;

  const filled: Record<string, unknown> = {};
  for (const [argument, field] of Object.entries(mapping)) {
    if (field in fromEvent) filled[argument] = fromEvent[field];
  }
  return filled;
}

/** Whether a candidate can be fed, and if not why not. */
export function feedabilityFor(
  candidate: Candidate,
  tools: readonly ToolInfo[],
  receiveTool?: string | undefined,
): Feedable {
  if (receiveTool !== undefined) {
    const found = tools.find((tool) => tool.name === receiveTool);
    if (found !== undefined) return { candidate, tool: found.name };
    return {
      candidate,
      reason: `That app registers no tool named "${receiveTool}", so it can be shown but not told anything.`,
    };
  }
  if (tools.length === 0) {
    return {
      candidate,
      reason: "That app registers no tools, so it can be shown but not told anything.",
    };
  }
  return { candidate, tool: tools[0]!.name };
}
