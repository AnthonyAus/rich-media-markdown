/**
 * Faults are reported against the codeblocks that need them. A wall of errors at
 * start-up tells a person nothing about which document is broken; attaching a fault to
 * the blocks that need it means the document keeps rendering and the fault is reported
 * where it is noticed.
 */

import type { Configuration } from "./config.js";

export interface Fault {
  /** Short, stable code for the kind of fault. */
  readonly code: string;
  /** What is wrong, in words a person can act on. */
  readonly message: string;
  /** What to do about it. */
  readonly fix: string;
  /** The languages this fault prevents from having an app. Empty means it affects all. */
  readonly languages: readonly string[];
}

/** Somewhere a server may or may not answer. Injected so a fault can be tested. */
export interface ServerHealth {
  reachable(server: string): Promise<boolean>;
}

export class ConfigurationFaults {
  constructor(
    private readonly configuration: Configuration,
    private readonly health: ServerHealth = { reachable: async () => true },
  ) {}

  /** The faults that stop a language from having an app, and why. */
  async forLanguage(language: string): Promise<Fault[]> {
    const faults: Fault[] = [];
    const candidates = this.configuration.mappings[language];

    if (candidates === undefined || candidates.length === 0) {
      faults.push({
        code: "no-candidates",
        message: `No app is mapped to ${language}.`,
        fix: `Add a candidate for ${language} in ${"markdown-mcp.json"} at the Space root.`,
        languages: [language],
      });
      return faults;
    }

    for (const candidate of candidates) {
      if (this.configuration.servers[candidate.server] === undefined) {
        faults.push({
          code: "unknown-server",
          message: `The candidate for ${language} names a server "${candidate.server}" that is not configured.`,
          fix: `Add a server named "${candidate.server}", or map ${language} to a server you have.`,
          languages: [language],
        });
        continue;
      }
      if (!(await this.health.reachable(candidate.server))) {
        faults.push({
          code: "server-unreachable",
          message: `The server "${candidate.server}" cannot be reached, so ${candidate.uri} cannot be mounted.`,
          fix: `Start or fix "${candidate.server}", then reload.`,
          languages: [language],
        });
      }
    }
    return faults;
  }

  /**
   * Whether a language can be mounted at all. A fault in one language says nothing
   * about another, which is what keeps unaffected blocks untouched.
   */
  async canMount(language: string): Promise<boolean> {
    const faults = await this.forLanguage(language);
    return !faults.some((fault) => fault.code !== "no-candidates");
  }
}
