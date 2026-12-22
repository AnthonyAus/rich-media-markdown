/**
 * The bus: an app publishes, matching apps receive.
 *
 * Three decisions shape this and each came from a ticket rather than from taste.
 *
 * **An event does not cross documents.** The sender's document is a boundary: the same app
 * mounted in two documents receives only what its own document published. Without it, two
 * documents holding the same diagram would quietly drive each other.
 *
 * **Identical pushes are delivered twice, not deduplicated.** A repeat is either a genuine
 * second change or a receiver that missed the first; collapsing them would make a real change
 * vanish and would be indistinguishable from a delivery failure. The event's identity is for
 * a receiver to notice a repeat with, not for us to act on.
 *
 * **No consent is asked.** Publishing and delivering are not mounting. An app that was
 * permitted to run has already been asked; asking again per event would be a prompt per
 * keystroke in a form.
 */

import type { BusEvent } from "./event.js";

export interface Receiver {
  /** The document this receiver is mounted in. The boundary. */
  readonly document: string;
  /** Which app this is. */
  readonly sender: string;
  /** The tool it registered to receive events, if any. */
  readonly tool?: string | undefined;
  /** What to call it with. */
  readonly arguments?: Record<string, unknown>;
  deliver(event: BusEvent): Promise<void>;
}

export interface Delivery {
  readonly receiver: Receiver;
  readonly ok: boolean;
  readonly error?: string;
}

export interface Publication {
  readonly delivered: Delivery[];
  /** Nobody in this document was registered to take it. */
  readonly unaccepted: boolean;
}

export class EventBus {
  private readonly receivers: Receiver[] = [];

  register(receiver: Receiver): void {
    this.receivers.push(receiver);
  }

  /** Everything mounted in a document, for teardown when the document goes. */
  unregisterDocument(document: string): number {
    let removed = 0;
    for (let i = this.receivers.length - 1; i >= 0; i--) {
      if (this.receivers[i]!.document === document) {
        this.receivers.splice(i, 1);
        removed++;
      }
    }
    return removed;
  }

  get registered(): number {
    return this.receivers.length;
  }

  /**
   * Publish to every receiver in the sender's document.
   *
   * A failing receiver does not stop the others: one app being broken is not a reason to leave
   * the rest of the document frozen. The failure is reported on the sender's card.
   */
  async publish(event: BusEvent, fromDocument: string): Promise<Publication> {
    const inScope = this.receivers.filter((receiver) => receiver.document === fromDocument);
    if (inScope.length === 0) {
      return { delivered: [], unaccepted: true };
    }

    const delivered: Delivery[] = [];
    for (const receiver of inScope) {
      try {
        await receiver.deliver(event);
        delivered.push({ receiver, ok: true });
      } catch (error) {
        delivered.push({
          receiver,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return { delivered, unaccepted: false };
  }

  /** What a publication should say on the sender's card, in words rather than shapes. */
  static report(publication: Publication): string | undefined {
    if (publication.unaccepted) {
      return "Nothing in this document is set to receive that event.";
    }
    const failed = publication.delivered.filter((d) => !d.ok);
    if (failed.length === 0) return undefined;
    const names = failed.map((d) => d.receiver.sender).join(", ");
    const reasons = failed.map((d) => d.error).join("; ");
    return `Could not deliver to ${names}: ${reasons}`;
  }
}
