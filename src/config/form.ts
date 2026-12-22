/**
 * The configuration form is a view over the file, not a second copy of it. It holds no
 * state of its own: every `show()` re-reads, so a hand edit made outside the form is
 * what the form displays, and a save goes through the same read-check-write path a
 * document save uses — so a save cannot clobber a hand edit made mid-session.
 */

import { homedir } from "node:os";
import path from "node:path";
import { fingerprintOf, writeChecked, type Expected } from "../io/atomic.js";
import { Space } from "../space/space.js";
import { ConfigError, SecretInSpace, loadConfiguration, type Configuration } from "./config.js";

export interface FormSnapshot {
  readonly configuration: Configuration;
  /** What the Space file looked like when it was read. A save is checked against it. */
  readonly expected: Expected;
}

const SECRET_NEEDLES = [
  "secret",
  "token",
  "password",
  "apikey",
  "api_key",
  "credential",
  "privatekey",
];

export class ConfigForm {
  private personalPath = path.join(homedir(), ".config", "markdown-mcp", "config.json");

  constructor(private readonly space: Space) {}

  get spaceFile(): string {
    return path.join(this.space.root, "markdown-mcp.json");
  }

  /** Point the form at a different person-level file. */
  usePersonalFile(file: string): this {
    this.personalPath = file;
    return this;
  }

  /** Read the file as it is now. Nothing is cached between calls. */
  show(): FormSnapshot {
    return {
      configuration: loadConfiguration(this.space, { personalPath: this.personalPath }),
      expected: fingerprintOf(this.spaceFile),
    };
  }

  /**
   * Write what is offered, unless the Space file has changed since it was read. The
   * payload is validated before anything is written: a form that writes what it cannot
   * read back is worse than one that refuses. Only mappings are written — see
   * {@link toJson}.
   */
  save(next: Configuration, expected: Expected): void {
    const serialised = `${JSON.stringify(toJson(next), null, 2)}\n`;
    let parsed: unknown;
    try {
      parsed = JSON.parse(serialised);
    } catch (error) {
      throw new ConfigError(`The configuration could not be written back: ${String(error)}`);
    }
    assertNoSecrets(parsed);
    // Checked against what the caller read, not against what is there now: re-reading
    // here would always match, and the check would be theatre.
    writeChecked(this.spaceFile, expected, new TextEncoder().encode(serialised));
  }
}

/**
 * What the Space file owns: mappings. Servers and secrets are the person's, and writing
 * the merged set here would copy the person's server definitions — and whatever their
 * environment holds — into a file that may be committed beside the documents.
 */
function toJson(next: Configuration): unknown {
  return { mappings: next.mappings };
}

function assertNoSecrets(value: unknown, trail: string[] = []): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoSecrets(item, [...trail, String(index)]));
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const lowered = key.toLowerCase().replace(/[-\s]/g, "");
    if (SECRET_NEEDLES.some((needle) => lowered.includes(needle))) {
      throw new SecretInSpace(
        `${[...trail, key].join(".")} looks like a secret. Secrets belong in the person-level file, ` +
          `because the Space may be committed.`,
      );
    }
    assertNoSecrets(child, [...trail, key]);
  }
}
