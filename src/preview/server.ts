/**
 * The previews origin: a second listener on the same process.
 *
 * An app we mount must not be served from our own origin. The frames the specification asks
 * for need an origin that differs from the host's, and the document inside the frame has to
 * arrive with a real `Content-Security-Policy` **header** — a `<meta>` tag cannot do the job,
 * because a document may widen itself and a header is the server's word.
 *
 * Structure follows FreeHand's `html_preview.py` (MIT; see `NOTICE.md`): grants are issued
 * per mounted app, a grant dies with the card that holds it, and nothing resolves without one.
 */

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes } from "node:crypto";
import { composePolicy, type DeclaredDomains } from "./csp.js";

/** An app above this is refused rather than mounted. */
export const APP_MAX_BYTES = 5 * 1024 * 1024;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export interface Mounted {
  readonly grant: string;
  readonly document: string;
  readonly policy: string;
  readonly assets: Map<string, { body: Buffer; mime: string }>;
}

export interface IssueOptions {
  readonly document: string;
  readonly declared?: DeclaredDomains;
  readonly assets?: Record<string, string | Buffer>;
}

export class PreviewsOrigin {
  private readonly server: Server;
  private readonly mounted = new Map<string, Mounted>();
  private bound = "";

  constructor(private readonly options: { host?: string; port?: number } = {}) {
    this.server = createServer((request, response) => this.handle(request, response));
  }

  /** Start listening. Port 0 means "any free port", which is what a second origin wants. */
  async start(options: { host?: string; port?: number } = {}): Promise<string> {
    const host = options.host ?? this.options.host ?? "127.0.0.1";
    const port = options.port ?? this.options.port ?? 0;
    await new Promise<void>((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(port, host, () => resolve());
    });
    const address = this.server.address() as AddressInfo;
    this.bound = `http://${host}:${address.port}`;
    return this.bound;
  }

  /** The origin apps are served from. It differs from the host's, which is the point. */
  get origin(): string {
    return this.bound;
  }

  /** Issue a grant for one mounted app and return the URL its frame loads. */
  issue(options: IssueOptions): { url: string; policy: string; grant: string } {
    const bytes = Buffer.from(options.document, "utf8");
    if (bytes.byteLength > APP_MAX_BYTES) {
      throw new TooLarge(
        `That app is ${Math.ceil(bytes.byteLength / 1024 / 1024)} MiB, above the ${
          APP_MAX_BYTES / 1024 / 1024
        } MiB a card will mount`,
      );
    }
    const grant = randomBytes(16).toString("hex");
    const assets = new Map<string, { body: Buffer; mime: string }>();
    for (const [name, body] of Object.entries(options.assets ?? {})) {
      const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
      const extension = name.slice(name.lastIndexOf("."));
      assets.set(name, { body: buffer, mime: MIME[extension] ?? "application/octet-stream" });
    }
    const policy = composePolicy(options.declared ?? {}, this.bound);
    this.mounted.set(grant, { grant, document: options.document, policy, assets });
    return { url: `${this.bound}/w/${grant}`, policy, grant };
  }

  /** Revoke a grant. Nothing it served resolves afterwards. */
  revoke(grant: string): boolean {
    return this.mounted.delete(grant);
  }

  isMounted(grant: string): boolean {
    return this.mounted.has(grant);
  }

  async close(): Promise<void> {
    this.mounted.clear();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private handle(
    request: { method?: string | undefined; url?: string | undefined },
    response: {
      writeHead(status: number, headers: Record<string, string>): void;
      end(body?: string | Buffer): void;
    },
  ): void {
    const url = request.url ?? "/";
    const parts = url.split("?")[0]!.split("/").filter((part) => part.length > 0);

    // /w/<grant> — the app's document, with the policy on the response.
    if (parts[0] === "w" && parts[1] !== undefined) {
      const entry = this.mounted.get(parts[1]);
      if (entry === undefined) {
        this.respond(response, 404, "text/plain; charset=utf-8", "No app is mounted at that grant.");
        return;
      }
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": entry.policy,
        "Cache-Control": "no-store",
        // An app's document is not to be embedded anywhere but in the frame we issued for.
        "X-Frame-Options": "SAMEORIGIN",
      });
      response.end(entry.document);
      return;
    }

    // /a/<grant>/<asset> — the app's own files, from its own origin.
    if (parts[0] === "a" && parts[1] !== undefined) {
      const entry = this.mounted.get(parts[1]);
      const name = parts.slice(2).join("/");
      const asset = entry?.assets.get(name);
      if (asset === undefined) {
        this.respond(
          response,
          404,
          "text/plain; charset=utf-8",
          entry === undefined
            ? "No app is mounted at that grant."
            : `That app has no asset named "${name}".`,
        );
        return;
      }
      response.writeHead(200, {
        "Content-Type": asset.mime,
        "Cache-Control": "no-store",
        "Content-Security-Policy": composePolicy({}, this.bound),
      });
      response.end(asset.body);
      return;
    }

    this.respond(response, 404, "text/plain; charset=utf-8", "The previews origin serves mounts.");
  }

  private respond(
    response: { writeHead(status: number, headers: Record<string, string>): void; end(body?: string): void },
    status: number,
    mime: string,
    body: string,
  ): void {
    response.writeHead(status, { "Content-Type": mime, "Cache-Control": "no-store" });
    response.end(body);
  }
}

export class TooLarge extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TooLarge";
  }
}
