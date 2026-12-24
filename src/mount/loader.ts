/**
 * Getting an app from someone else's server onto our previews origin.
 *
 * This is the whole reason we are a client as well as a server: a card names a resource that
 * lives on a third party's server, and a frame may not be pointed at it directly. The bytes
 * come from there and are served from here, on an origin that differs from ours, under a
 * policy set on the response.
 *
 * What the origin does *not* decide is how the resulting URL reaches the frame. That is a
 * question about who is holding the frame, and it is not settled — see the note in
 * `openspec/MAP.md`.
 */

import type { Candidate } from "../config/config.js";
import type { ServerPool } from "../client/pool.js";
import type { DeclaredDomains } from "../preview/csp.js";
import type { PreviewsOrigin } from "../preview/server.js";
import { mirrorAssets, type MirrorDeps } from "./assets.js";

export interface LoaderDeps {
  readonly pool: ServerPool;
  readonly previews: PreviewsOrigin;
  /** What an app declared about itself. Absent means it declared nothing, and gets the floor. */
  declared?(candidate: Candidate): Promise<DeclaredDomains | undefined>;
  /**
   * Where this app serves its own files from, which is what mirroring fetches. Absent means nowhere
   * known, and a document whose relative names cannot be answered is served anyway with the misses named.
   */
  readonly origin?: ((candidate: Candidate, document: string) => Promise<string | undefined>) | undefined;
  /** How far fetching goes, so a hung port is not waited on forever. */
  readonly mirror?: MirrorDeps["fetch"] | undefined;
  /** Ports that had to move for this server's app, spelled `ISO_PORT 8831 -> 54321`. */
  readonly portNotes?: ((candidate: Candidate) => readonly string[]) | undefined;
  /** Likewise whether its apps may have WebAssembly compiled for them. */
  readonly unsafeEval?: ((candidate: Candidate) => boolean) | undefined;
  /** Whether this server was configured to keep its cards on the origin serving them. */
  readonly sameOrigin?: ((candidate: Candidate) => boolean) | undefined;
}

export interface Loaded {
  readonly url: string;
  readonly policy: string;
  readonly bytes: number;
  /** What to revoke when the card goes. A grant must not outlive it. */
  readonly grant: string;
  /**
   * Files this app named that we could not fetch — too large, absent, or nowhere to ask. Said rather than
   * dropped: a card mounted halfway and silent reads as a broken app, which is exactly what happened here.
   */
  readonly missing: readonly string[];
  /** Ports moved out from under the app because something else held them, said as `${variable} ${wanted}→${given}`. */
  readonly ports?: readonly string[] | undefined;
}

export class AppLoader {
  constructor(private readonly deps: LoaderDeps) {}

  /** Names asked for but not answered, which a person would otherwise debug by eye in the card. */
  private lastMissing: string[] = [];

  /** Which files this load could not fetch. Empty unless something was left behind. */
  get missing(): readonly string[] {
    return this.lastMissing;
  }

  async load(candidate: Candidate, content?: string): Promise<Loaded> {
    const html = await this.deps.pool.resource(candidate);
    const where = await this.deps.origin?.(candidate, html);
    const mirrored = await mirrorAssets(html, { origin: where, fetch: this.deps.mirror });
    this.lastMissing = mirrored.missing;
    const { url, policy, grant } = this.deps.previews.issue({
      document: html,
      ...(content === undefined ? {} : { content }),
      declared: (await this.deps.declared?.(candidate)) ?? {},
      // Read from the server's own entry rather than decided here; false when nobody said otherwise.
      sameOrigin: this.deps.sameOrigin?.(candidate) === true,
      unsafeEval: this.deps.unsafeEval?.(candidate) === true,
      assets: mirrored.assets,
    });
    return {
      url,
      policy,
      bytes: new TextEncoder().encode(html).byteLength,
      grant,
      missing: mirrored.missing,
      // Read after the connection exists: a port is only known to have moved once we tried.
      ...(this.deps.portNotes === undefined ? {} : { ports: this.deps.portNotes(candidate) }),
    };
  }
}
