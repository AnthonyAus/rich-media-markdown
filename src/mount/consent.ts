/**
 * Consent, asked once per server and remembered.
 *
 * A person is asked whether an app from a given server may run, not once per app — asking
 * again for the second diagram from a server they already approved would be a tax on the
 * thing we are trying to protect, and it trains people to click yes without reading.
 *
 * What "remembered" means over time is still unknown; this ledger remembers for as long as
 * it lives, which is the document's session and no further. Recording a longer-lived consent
 * is a decision nobody has made.
 */

export type Consent = "granted" | "asked" | "refused";

export class ConsentLedger {
  private readonly outcomes = new Map<string, boolean>();
  private asked = 0;

  constructor(private readonly ask: (server: string) => Promise<boolean> | boolean) {}

  /** How many times a person was actually asked. The observable part of "once". */
  get timesAsked(): number {
    return this.asked;
  }

  async mayMount(server: string): Promise<Consent> {
    const known = this.outcomes.get(server);
    if (known !== undefined) return known ? "granted" : "refused";

    this.asked++;
    const answer = await this.ask(server);
    this.outcomes.set(server, answer);
    return answer ? "granted" : "refused";
  }

  /** Forget a server, so the next app from it asks again. */
  forget(server: string): void {
    this.outcomes.delete(server);
  }
}
