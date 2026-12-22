/**
 * When a card mounts, and when it stops being.
 *
 * A card mounts when it scrolls into view and not before: a long document with ten diagrams
 * should not fetch and start ten apps on open. Once mounted it *stays* mounted — remounting
 * on every scroll past would throw away an app's state and re-run it, which reads as the
 * document flickering and is indistinguishable from broken.
 *
 * Teardown happens when the document goes, not when it scrolls away. That distinction is the
 * whole reason this file exists.
 */

import { Card } from "./card.js";
import { faultFor } from "./failures.js";

/** IntersectionObserver-shaped, so a test can drive it without a layout engine. */
export type ObserverFactory = (
  onIntersect: (entry: { target: HTMLElement; isIntersecting: boolean }) => void,
) => { observe(target: HTMLElement): void; disconnect(): void };

export interface MounterDeps {
  readonly observe?: ObserverFactory | undefined;
  /** Mount one card. Rejecting means the card reports the failure. */
  mount(card: Card): Promise<void>;
  /** Tell an app it is going away, before its frame is removed. */
  teardown?(card: Card): void | undefined;
}

export class Mounter {
  private readonly watching = new Map<Card, { disconnect: () => void }>();
  private readonly mounted = new Set<Card>();
  private observer?: ReturnType<ObserverFactory> | undefined;

  constructor(private readonly deps: MounterDeps) {}

  /**
   * Built when first needed, not at construction. A layout engine may not be present — a
   * document rendered without one, or a test — and a mounter that demands one is a mounter
   * that cannot be constructed at all.
   */
  private watching2(): ReturnType<ObserverFactory> {
    this.observer ??= (this.deps.observe ?? defaultObserve)((entry) => {
      if (!entry.isIntersecting) return;
      const card = this.findCard(entry.target);
      if (card !== undefined) void this.mount(card);
    });
    return this.observer;
  }

  /** Start watching a card. Nothing happens until it is in view. */
  watch(card: Card): void {
    if (this.watching.has(card)) return;
    // Where there is no layout engine there is no "in view", and a document that cannot be
    // scrolled should not throw on open. It shows its sources and can be mounted by hand.
    if (this.deps.observe === undefined && typeof IntersectionObserver === "undefined") return;
    const observer = this.watching2();
    observer.observe(card.element);
    this.watching.set(card, { disconnect: () => observer.disconnect() });
  }

  /** Whether cards can be noticed to come into view at all. */
  get canWatch(): boolean {
    return this.deps.observe !== undefined || typeof IntersectionObserver !== "undefined";
  }

  /** Stop watching without unmounting. */
  stopWatching(card: Card): void {
    this.watching.delete(card);
  }

  get mountedCards(): readonly Card[] {
    return [...this.mounted];
  }

  get isWatched(): number {
    return this.watching.size;
  }

  async mount(card: Card): Promise<void> {
    if (this.mounted.has(card) || card.state === "mounting" || card.state === "mounted") return;
    card.beginMount();
    try {
      await this.deps.mount(card);
      this.mounted.add(card);
    } catch (error) {
      // Named rather than quoted: "spawn ENOENT" tells a person nothing, and the source below
      // is theirs either way.
      const fault = faultFor(error);
      card.fail(fault.message, fault.fix);
    }
  }

  /**
   * The document is going. Every mounted card is told before its frame is removed, and the
   * watching stops — an observer left running against a document that no longer exists is a
   * leak with a callback in it.
   */
  teardownDocument(): void {
    for (const card of [...this.mounted]) {
      this.deps.teardown?.(card);
      card.unmount();
    }
    this.mounted.clear();
    for (const [, entry] of this.watching) entry.disconnect();
    this.watching.clear();
    this.observer = undefined;
  }

  private findCard(element: HTMLElement): Card | undefined {
    for (const card of this.watching.keys()) if (card.element === element) return card;
    return undefined;
  }
}

/** The real thing, where there is a layout engine to do it. */
const defaultObserve: ObserverFactory = (onIntersect) => {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries)
      onIntersect({ target: entry.target as HTMLElement, isIntersecting: entry.isIntersecting });
  });
  return { observe: (target) => observer.observe(target), disconnect: () => observer.disconnect() };
};
