/**
 * Configuration: two files, merged, with the Space winning on conflict.
 *
 * The person-level file holds servers and secrets and follows the person between
 * Spaces. The Space-level file sits at the Space root, holds mappings, and may be
 * committed beside the documents it describes — which is why it holds no secrets.
 */

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { Space } from "../space/space.js";

/** Where the person's own configuration lives. */
export const PERSONAL_CONFIG_PATH = path.join(".config", "markdown-mcp", "config.json");

/** Where a Space's own configuration lives, relative to the Space root. */
export const SPACE_CONFIG_NAME = "markdown-mcp.json";

/** Keys that would put a secret in a file that may be committed. */
const SECRET_KEYS = ["secret", "token", "password", "apikey", "api_key", "credential", "privatekey"];

export interface ServerCommand {
  readonly kind: "command";
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly cwd: string | undefined;
  /**
   * Whether a card from this server may be framed with the same origin as its own files.
   *
   * Off unless asked for, because asking for it costs something: the document gains storage on the origin we
   * serve mounts from, and every other app mounted there shares that origin with it. An app that builds
   * workers out of blobs needs exactly this — module workers get an opaque origin otherwise — but deciding it
   * for someone rather than telling them is how permissions get decided by whoever noticed first. FreeHand
   * keeps the same decision beside its servers, off by default, for the same reason.
   */
  readonly allowSameOrigin: boolean;
  /**
   * Whether this server's apps may have WebAssembly compiled for them.
   *
   * Separate from `allowSameOrigin` because they cost different things: one decides where a card stands, the
   * other decides how far its scripts may be evaluated. Measured reason it exists at all: Chrome 159 ignores
   * `wasm-unsafe-eval`, so without `'unsafe-eval'` a wasm app does not run rather than running more narrowly.
   */
  readonly allowUnsafeEval: boolean;
}

export interface ServerUrl {
  readonly kind: "url";
  readonly url: string;
  readonly allowSameOrigin: boolean;
  readonly allowUnsafeEval: boolean;
}

export type ServerEntry = ServerCommand | ServerUrl;

export interface Candidate {
  /** The resource to mount. A candidate names a resource, never a tool. */
  readonly uri: string;
  /** The server that serves it. */
  readonly server: string;
}

export interface Configuration {
  readonly servers: Readonly<Record<string, ServerEntry>>;
  /** Candidates per codeblock language, in the order written. */
  readonly mappings: Readonly<Record<string, readonly Candidate[]>>;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export class SecretInSpace extends ConfigError {
  constructor(message: string) {
    super(message);
    this.name = "SecretInSpace";
  }
}

export interface LoadOptions {
  /** Where the person's file is. Defaults to the real one. */
  personalPath?: string;
}

function readJson(file: string): unknown {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new ConfigError(`${file} is not valid JSON: ${String(error)}`);
  }
}

function looksLikeSecret(key: string): boolean {
  const lowered = key.toLowerCase().replace(/[-\s]/g, "");
  return SECRET_KEYS.some((needle) => lowered.includes(needle));
}

function assertNoSecrets(value: unknown, file: string, trail: string[] = []): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoSecrets(item, file, [...trail, String(index)]));
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (looksLikeSecret(key)) {
      throw new SecretInSpace(
        `${[...trail, key].join(".")} in ${file} looks like a secret. Secrets belong in the person-level file, ` +
          `because the Space may be committed.`,
      );
    }
    assertNoSecrets(child, file, [...trail, key]);
  }
}

function readTrust(name: string, record: Record<string, unknown>, key: string): boolean {
  const found = record[key];
  if (found === undefined) return false;
  if (typeof found !== "boolean") {
    throw new ConfigError(`Server "${name}" sets ${key} to something that is not true or false.`);
  }
  return found;
}

function parseServer(name: string, raw: unknown): ServerEntry {
  if (raw === null || typeof raw !== "object") {
    throw new ConfigError(`Server "${name}" is not an object`);
  }
  const record = raw as Record<string, unknown>;
  if (typeof record["url"] === "string") {
    return {
      kind: "url",
      url: record["url"],
      allowSameOrigin: readTrust(name, record, "allowSameOrigin"),
      allowUnsafeEval: readTrust(name, record, "allowUnsafeEval"),
    };
  }
  if (typeof record["command"] === "string") {
    return {
      kind: "command",
      command: record["command"],
      args: Array.isArray(record["args"]) ? (record["args"] as unknown[]).map(String) : [],
      env:
        record["env"] !== null && typeof record["env"] === "object"
          ? Object.fromEntries(
              Object.entries(record["env"] as Record<string, unknown>).map(([k, v]) => [k, String(v)]),
            )
          : {},
      cwd: typeof record["cwd"] === "string" ? record["cwd"] : undefined,
      allowSameOrigin: readTrust(name, record, "allowSameOrigin"),
      allowUnsafeEval: readTrust(name, record, "allowUnsafeEval"),
    };
  }
  throw new ConfigError(
    `Server "${name}" names neither a command nor a url. A server entry is either a command ` +
      `with its arguments and environment, or a url to connect to.`,
  );
}

function parseCandidate(language: string, raw: unknown, index: number): Candidate {
  if (raw === null || typeof raw !== "object") {
    throw new ConfigError(`Candidate ${index} for "${language}" is not an object`);
  }
  const record = raw as Record<string, unknown>;
  if (typeof record["tool"] === "string" && typeof record["uri"] !== "string") {
    throw new ConfigError(
      `Candidate ${index} for "${language}" names a tool. A candidate names a resource URI and the ` +
        `server that serves it, because a tool is something to call and a resource is something to mount.`,
    );
  }
  if (typeof record["uri"] !== "string" || typeof record["server"] !== "string") {
    throw new ConfigError(
      `Candidate ${index} for "${language}" must name a uri and a server.`,
    );
  }
  if (!record["uri"].startsWith("ui://")) {
    throw new ConfigError(
      `Candidate ${index} for "${language}" names "${record["uri"]}". A resource URI must begin ui://.`,
    );
  }
  return { uri: record["uri"], server: record["server"] };
}

function parseCandidates(language: string, raw: unknown): readonly Candidate[] {
  if (!Array.isArray(raw)) {
    throw new ConfigError(`The mapping for "${language}" is not a list of candidates`);
  }
  return raw.map((item, index) => parseCandidate(language, item, index));
}

/**
 * Load and merge. A missing file is empty rather than an error, and the Space's value
 * wins wherever both name the same thing.
 */
export function loadConfiguration(space: Space, options: LoadOptions = {}): Configuration {
  const personalPath = options.personalPath ?? path.join(homedir(), PERSONAL_CONFIG_PATH);
  const spacePath = path.join(space.root, SPACE_CONFIG_NAME);

  const personal = readJson(personalPath);
  const inSpace = readJson(spacePath);

  assertNoSecrets(inSpace, SPACE_CONFIG_NAME);

  const servers: Record<string, ServerEntry> = {};
  const mappings: Record<string, readonly Candidate[]> = {};

  for (const source of [personal, inSpace]) {
    if (source === undefined) continue;
    if (source === null || typeof source !== "object") {
      throw new ConfigError("A configuration file is not an object");
    }
    const record = source as Record<string, unknown>;
    if (record["servers"] !== undefined) {
      const raw = record["servers"];
      if (raw === null || typeof raw !== "object") {
        throw new ConfigError(`"servers" is not an object in one of the configuration files`);
      }
      for (const [name, entry] of Object.entries(raw as Record<string, unknown>)) {
        servers[name] = parseServer(name, entry);
      }
    }
    if (record["mappings"] !== undefined) {
      const raw = record["mappings"];
      if (raw === null || typeof raw !== "object") {
        throw new ConfigError(`"mappings" is not an object in one of the configuration files`);
      }
      for (const [language, candidates] of Object.entries(raw as Record<string, unknown>)) {
        mappings[language] = parseCandidates(language, candidates);
      }
    }
  }

  return { servers, mappings };
}

/**
 * The candidates offered for a language, in the order written. The first is the
 * fallback when nothing has been chosen — and nothing is written on the person's
 * behalf to make that choice.
 */
export function candidatesFor(configuration: Configuration, language: string): readonly Candidate[] {
  return configuration.mappings[language] ?? [];
}

export function fallbackCandidate(
  configuration: Configuration,
  language: string,
): Candidate | undefined {
  return candidatesFor(configuration, language)[0];
}
