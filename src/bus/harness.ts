/**
 * What an event does in the harness, and what it is not allowed to do.
 *
 * An app may offer a prompt along with its event. That prompt goes into the harness's composer
 * and **stops there**. Sending it would mean an app inside a card starting a turn in a chat the
 * person is having — the app would be speaking to their assistant in their name, which is not
 * something an app that was mounted to draw a diagram has any business doing.
 *
 * So the only thing this does is offer. Whether anything happens is the person's.
 */

import type { BusEvent } from "./event.js";

export interface Composer {
  /** Show text for the person to send, or not. */
  offer(text: string): void;
}

export class Harness {
  private offered: string | undefined;
  private turnsSent = 0;

  constructor(private readonly composer?: Composer) {}

  /** What the composer is holding, if anything. */
  get inComposer(): string | undefined {
    return this.offered;
  }

  /**
   * How many turns have been sent. Always zero, and counted so a test can prove it stays so:
   * "we never send it" is a claim about behaviour over time, and a counter is the cheapest way
   * to make that falsifiable.
   */
  get turnsSentCount(): number {
    return this.turnsSent;
  }

  /** Offer an event's prompt. Returns whether there was one to offer. */
  offer(event: BusEvent): boolean {
    if (event.prompt === undefined) return false;
    this.offered = event.prompt;
    this.composer?.offer(event.prompt);
    return true;
  }

  /** An event with no prompt changes nothing in the harness. */
  clear(): void {
    this.offered = undefined;
  }
}

/**
 * Hand a mounted app its arguments once it has initialised.
 *
 * An app is told what it is showing before it is asked to do anything with it, and the result of
 * that first call is reported rather than dropped — a receiver that cannot be reached is a fault
 * worth naming on the card, not a silence.
 */
export interface FirstCall {
  deliver(arguments_: Record<string, unknown>): Promise<unknown>;
}

export async function initialiseWith(
  receiver: FirstCall,
  arguments_: Record<string, unknown>,
): Promise<{ ok: true; result: unknown } | { ok: false; error: string }> {
  try {
    const result = await receiver.deliver(arguments_);
    return { ok: true, result };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
