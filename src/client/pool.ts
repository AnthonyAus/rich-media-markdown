/**
 * Our side of speaking MCP to *other* servers.
 *
 * We are two things at once, and this is the second: an MCP server towards the harness, and
 * an MCP client towards the servers our mappings name — because a codeblock's app lives on
 * somebody else's server, and nothing can be mounted until we can ask for it.
 *
 * Connections are made when first needed and kept. A document with three diagrams from one
 * server should not start that server three times, and closing a connection between cards
 * would mean paying to start a process again for every scroll.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { DeclaredDomains } from "../preview/csp.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ListToolsResultSchema, ReadResourceResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Candidate, Configuration, ServerCommand, ServerEntry } from "../config/config.js";
import { choosePorts, type Substituted } from "./ports.js";

export interface Connected {
  readonly client: Client;
  close(): Promise<void>;
}

export interface PoolDeps {
  configuration(): Configuration;
  /**
   * How a connection is made. Injected so a test can hand over an in-process server rather
   * than starting a process; absent means the real transports.
   */
  connect?(name: string, entry: ServerEntry): Promise<Connected>;
}

export class ServerNotConfigured extends Error {
  constructor(readonly server: string) {
    super(`No server named "${server}" is configured`);
    this.name = "ServerNotConfigured";
  }
}

export class ServerPool {
  private readonly connections = new Map<string, Promise<Connected>>();
  private readonly opened: Connected[] = [];

  constructor(private readonly deps: PoolDeps) {}

  /** Every server this pool has connected to, so a test can prove it was not started twice. */
  get connectedServers(): readonly string[] {
    return [...this.connections.keys()];
  }

  /**
   * What an app declared about itself beside its document — the domains it needs, in the shape MCP Apps
   * uses. An app that declares nothing gets none, which is the strictest reading and the honest one: a
   * permission granted on our side rather than asked for on theirs would be ours to defend.
   */
  async declaredFor(candidate: Candidate): Promise<DeclaredDomains | undefined> {
    const connection = await this.connection(candidate.server);
    const result = await connection.client.request(
      { method: "resources/read", params: { uri: candidate.uri } },
      ReadResourceResultSchema,
    );
    const meta = (result.contents?.[0] as { _meta?: Record<string, unknown> } | undefined)?._meta;
    const ui = meta?.["ui"] as Record<string, unknown> | undefined;
    const csp = ui?.["csp"] as Record<string, unknown> | undefined;
    if (csp === undefined) return undefined;
    const listed = (key: string): readonly string[] | undefined => {
      const value = csp[key];
      return Array.isArray(value) ? value.map(String) : undefined;
    };
    return {
      ...(listed("resourceDomains") !== undefined ? { resourceDomains: listed("resourceDomains")! } : {}),
      ...(listed("connectDomains") !== undefined ? { connectDomains: listed("connectDomains")! } : {}),
      ...(listed("frameDomains") !== undefined ? { frameDomains: listed("frameDomains")! } : {}),
      ...(listed("baseUriDomains") !== undefined ? { baseUriDomains: listed("baseUriDomains")! } : {}),
    };
  }

  /** The resource a candidate names, read from the server that serves it. */
  async resource(candidate: Candidate): Promise<string> {
    const connection = await this.connection(candidate.server);
    const result = await connection.client.request(
      { method: "resources/read", params: { uri: candidate.uri } },
      ReadResourceResultSchema,
    );
    const first = result.contents?.[0] as { text?: string } | undefined;
    if (first?.text === undefined) {
      throw new Error(`That server served nothing at ${candidate.uri}`);
    }
    return first.text;
  }

  /**
   * The tools an app's server registered.
   *
   * A receiver is found by the tool it registered, and the only way to know which that is is
   * to ask. Learning it once per connection is enough: a server that gains a tool while we are
   * connected is a change nobody asked us to track.
   */
  async toolsFor(server: string): Promise<{ name: string; description?: string | undefined }[]> {
    const connection = await this.connection(server);
    const result = await connection.client.request(
      { method: "tools/list", params: {} },
      ListToolsResultSchema,
    );
    return result.tools.map((tool) => ({ name: tool.name, description: tool.description ?? undefined }));
  }

  /** Whether this pool can even begin: the named server must be configured. */
  isConfigured(server: string): boolean {
    return this.deps.configuration().servers[server] !== undefined;
  }

  /** Ports moved out from under a server's configuration, which is worth telling whoever mounted it. */
  private readonly moved = new Map<string, readonly Substituted[]>();

  portNotes(server: string): readonly Substituted[] {
    return this.moved.get(server) ?? [];
  }

  async connection(server: string): Promise<Connected> {
    const existing = this.connections.get(server);
    if (existing !== undefined) return existing;

    const entry = this.deps.configuration().servers[server];
    if (entry === undefined) throw new ServerNotConfigured(server);

    // A configured command gets its ports chosen first; a url has no child to send anywhere else.
    const starting: Promise<Connected> = this.deps.connect
      ? this.deps.connect(server, entry)
      : entry.kind === "command"
        ? openRealConfigured(entry).then(({ connected, substituted }) => {
            this.moved.set(server, substituted);
            return connected;
          })
        : openReal(entry);
    const making = starting.catch((error: unknown) => {
      // A failed connection is not remembered: the next card should be able to try again
      // rather than inheriting the first card's failure forever.
      this.connections.delete(server);
      throw withStartupHint(server, entry, error);
    });
    this.connections.set(server, making);
    const made = await making;
    this.opened.push(made);
    return made;
  }

  async close(): Promise<void> {
    for (const connection of this.opened.splice(0)) {
      await connection.close();
    }
    this.connections.clear();
  }
}

/**
 * Open a server, moving it off any port someone else already holds.
 *
 * Async because finding a free number means asking the operating system rather than counting.
 */
async function openRealConfigured(
  entry: ServerCommand,
): Promise<{ connected: Connected; substituted: readonly Substituted[] }> {
  const chosen = await choosePorts(entry.env);
  try {
    const real = await openReal({ ...entry, env: chosen.env });
    return { connected: real, substituted: chosen.substituted };
  } catch (first) {
    // Two hosts starting the same app at the same moment both find its port free, both are sent to it, and one
    // of them is told the truth by an operating system that answers "address in use" with a closed pipe. Retrying
    // on numbers nobody holds turns that coincidence into a slower start rather than a card that cannot mount.
    const forced = await choosePorts(entry.env, { force: true });
    const real = await openReal({ ...entry, env: forced.env });
    return { connected: real, substituted: [...chosen.substituted, ...forced.substituted] };
  }
}

function openReal(entry: ServerEntry): Promise<Connected> {
  if (entry.kind === "command") {
    const parameters: ConstructorParameters<typeof StdioClientTransport>[0] = {
      command: entry.command,
      args: [...entry.args],
      env: { ...process.env, ...entry.env } as Record<string, string>,
    };
    // An absent cwd is left absent: passing undefined where the type says string|undefined
    // is the same word spelled two ways, and only one of them typechecks.
    if (entry.cwd !== undefined) parameters.cwd = entry.cwd;
    const transport = new StdioClientTransport(parameters);
    const client = new Client({ name: "rich-media-markdown", version: "0.0.0" });
    return client.connect(transport).then(() => ({
      client,
      close: () => transport.close(),
    }));
  }
  const transport = new StreamableHTTPClientTransport(new URL(entry.url));
  const client = new Client({ name: "rich-media-markdown", version: "0.0.0" });
  return client.connect(transport).then(() => ({
    client,
    close: () => transport.close(),
  }));
}

/**
 * Saying more than "connection closed" when an app's server never came up.
 *
 * A server that cannot bind answers by dying, and what reaches us is a transport error about a
 * pipe that closed. The usual reason is that another copy already holds the port this one was
 * told to bind — which happens exactly when an earlier session left one running — so the ports in
 * this server's own environment are named along with how to look. Guessed at, therefore said as a
 * guess rather than as the cause.
 */
function withStartupHint(server: string, entry: ServerEntry, error: unknown): unknown {
  const said = error instanceof Error ? error.message : String(error);
  if (entry.kind !== "command") return error;
  const ports = Object.values(entry.env ?? {})
    .filter((value): value is string => typeof value === "string" && /^\d{2,5}$/.test(value))
    .map((value) => Number(value));
  const unique = [...new Set(ports)];
  if (unique.length === 0) return error;
  const names = unique.map((port) => `lsof -ti:${port}`).join(" or ");
  return new Error(
    `${server} did not start (${said}). It was told to bind ${unique.join(", ")}, and if an earlier ` +
      `session is still running it holds that port: check with \`${names}\`, which prints the process id.`,
  );
}
