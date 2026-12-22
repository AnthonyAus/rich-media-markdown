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

export interface LoaderDeps {
  readonly pool: ServerPool;
  readonly previews: PreviewsOrigin;
  /** What an app declared about itself. Absent means it declared nothing, and gets the floor. */
  declared?(candidate: Candidate): DeclaredDomains | undefined;
}

export interface Loaded {
  readonly url: string;
  readonly policy: string;
  readonly bytes: number;
  /** What to revoke when the card goes. A grant must not outlive it. */
  readonly grant: string;
}

export class AppLoader {
  constructor(private readonly deps: LoaderDeps) {}

  async load(candidate: Candidate): Promise<Loaded> {
    const html = await this.deps.pool.resource(candidate);
    const { url, policy, grant } = this.deps.previews.issue({
      document: html,
      declared: this.deps.declared?.(candidate) ?? {},
    });
    return { url, policy, bytes: new TextEncoder().encode(html).byteLength, grant };
  }
}
