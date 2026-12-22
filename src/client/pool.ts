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
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ListToolsResultSchema, ReadResourceResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Candidate, Configuration, ServerEntry } from "../config/config.js";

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

  async connection(server: string): Promise<Connected> {
    const existing = this.connections.get(server);
    if (existing !== undefined) return existing;

    const entry = this.deps.configuration().servers[server];
    if (entry === undefined) throw new ServerNotConfigured(server);

    const making = (this.deps.connect?.(server, entry) ?? openReal(entry)).catch((error: unknown) => {
      // A failed connection is not remembered: the next card should be able to try again
      // rather than inheriting the first card's failure forever.
      this.connections.delete(server);
      throw error;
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
