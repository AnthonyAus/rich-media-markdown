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
  /** The origin this app alone is served from. */
  readonly slot: string;
  readonly content: string | undefined;
  readonly document: string;
  readonly policy: string;
  readonly assets: Map<string, AssetFile>;
}

/** One file belonging to a mounted app. */
interface AssetFile {
  readonly body: Buffer;
  readonly mime: string;
  readonly sameOrigin: boolean;
  readonly unsafeEval: boolean;
}

export interface IssueOptions {
  readonly document: string;
  /**
   * The card's own text, available to the app at a name it already looks for.
   *
   * An app decides what to draw from its surroundings rather than from anything we hand it: this one reads
   * `?doc=current.d23d` off its address and otherwise falls back to an example shipped beside it — which on our
   * origin is nobody's, and came back as a forty-four-character refusal that d2 then tried to parse as a diagram.
   * Serving the block's text under the name it was already going to ask for closes that gap without asking the
   * app to know we exist. Scoped to one grant, so two cards never read each other's lines.
   */
  readonly content?: string | undefined;
  /** Asked for by a server's own configuration. Absent means no: see `ServerCommand.allowSameOrigin`. */
  readonly sameOrigin?: boolean | undefined;
  /** Likewise, for the token WebAssembly needs: see `PolicyOptions.unsafeEval`. */
  readonly unsafeEval?: boolean | undefined;
  readonly declared?: DeclaredDomains;
  readonly assets?: Record<string, string | Buffer>;
}

/** How many cards can be mounted at once before a card has nowhere to be served from. */
export const MOUNT_SLOTS = 6;

/** One listener, holding at most one app. A slot is busy while a grant sits in it. */
interface Slot {
  readonly server: Server;
  /** Filled in when the listener binds, since a port of 0 is only answered afterwards. */
  bound: string;
  /** The grant this slot is serving, or nothing when the slot is idle. */
  holding: string | null;
}

export class PreviewsOrigin {
  private readonly slots: Slot[] = [];
  private readonly mounted = new Map<string, Mounted>();

  constructor(
    private readonly options: { host?: string; port?: number; slots?: number; prefer?: readonly number[] } = {},
  ) {}

  /**
   * Start listening — several times over, because each mount gets its own origin.
   *
   * One origin for every card would be cheaper and would put every app on ground shared with every other,
   * which is precisely what `allow-same-origin` makes dangerous: storage there belongs to whoever left it.
   * Giving each mount its own port means an opted-in document's "same origin" is only ever itself. Measured
   * in `prototype/per-mount-origin.mjs`: two such frames each keep their own storage and neither can read the
   * other's files, where sharing one origin would let both.
   *
   * Ports are taken before any app asks, not after, because a host is told which origins may be framed when
   * we register rather than whenever a card mounts — a wildcard is refused by every host worth honouring, and
   * naming a port nobody discovered yet would be a promise we cannot keep. So a handful are held open from
   * the start, all of them declared, and handed out as cards arrive.
   */
  async start(options: { host?: string; port?: number } = {}): Promise<string> {
    const host = options.host ?? this.options.host ?? "127.0.0.1";
    const port = options.port ?? this.options.port ?? 0;
    // An explicitly named port is one port: asking for sixty-four fixed numbers would fail on the second.
    const wanted = port === 0 ? (this.options.slots ?? MOUNT_SLOTS) : 1;
    for (let index = 0; index < wanted; index += 1) {
      const server = createServer();
      const slot: Slot = { server, bound: "", holding: null };
      server.on("request", (request, response) => this.handle(request, response, slot));
      // Numbers from last time are tried before fresh ones.
      //
      // A host is told which addresses may frame us once, when it reads our metadata, and does not ask again. Bind
      // different numbers after a restart and every window still holding the old list sees "This content is
      // blocked" wherever a card lands — mounted and permitted here, refused over there. So what we used before is
      // offered first, and a taken number falls back to whatever the system will hand out rather than failing the
      // start, because refusing to serve at all is worse than serving somewhere slightly newer.
      const asked = index === 0 ? port : 0;
      const preferred = this.options.prefer?.[index];
      // A named port is one port, so it wins outright. Otherwise the number we used last comes before "any", which
      // is the whole point: offered second it would never be reached.
      const usable = Number.isInteger(preferred) && (preferred ?? 0) > 0;
      const offers = asked !== 0 ? [asked] : usable ? [preferred as number, 0] : [0];
      let trouble: unknown;
      for (const offer of offers) {
        try {
          await new Promise<void>((resolve, reject) => {
            server.once("error", reject);
            server.listen(offer, host, () => resolve());
          });
          trouble = undefined;
          break;
        } catch (why) {
          trouble = why;
        }
      }
      if (trouble !== undefined) throw trouble;
      const address = server.address() as AddressInfo;
      slot.bound = `http://${host}:${address.port}`;
      this.slots.push(slot);
    }
    return this.origin;
  }

  /** Every origin we serve mounts from, which is every origin a host must be told may frame us. */
  get origins(): readonly string[] {
    return this.slots.map((slot) => slot.bound);
  }

  /** The origin apps are served from. It differs from the host's, which is the point. */
  get origin(): string {
    return this.origins[0] ?? "";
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
    const assets = new Map<string, AssetFile>();
    for (const [name, body] of Object.entries(options.assets ?? {})) {
      const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
      const extension = name.slice(name.lastIndexOf("."));
      assets.set(name, {
        body: buffer,
        mime: MIME[extension] ?? "application/octet-stream",
        sameOrigin: options.sameOrigin === true,
        unsafeEval: options.unsafeEval === true,
      });
    }
    // Our own origin goes into `baseUriDomains` whatever the app declared. Without it the policy says
    // `base-uri 'none'`, which the browser enforces by ignoring the very `<base>` element a mounted
    // document needs to find its own files — so a rule meant to tighten things caused the failure above,
    // invisibly: the tag was in the markup and simply did not apply. Naming the origin we serve from is
    // not permission borrowed from anyone else.
    const named = options.declared ?? {};
    const landing = this.slots.find((candidate) => candidate.holding === null)?.bound ?? this.origin;
    const allowedBases = [...new Set([...(named.baseUriDomains ?? []), landing])];
    // Both widening tokens come from a person's own configuration and are never decided here — see
    // ServerCommand.allowSameOrigin and the note on PolicyOptions.unsafeEval for what each costs.
    const policy = composePolicy({ ...named, baseUriDomains: allowedBases }, landing, {
      sameOrigin: options.sameOrigin === true,
      unsafeEval: options.unsafeEval === true,
    });
    // Taken before the entry exists, so a slot never serves an app it was not issued for.
    const slot = this.slots.find((candidate) => candidate.holding === null);
    if (slot === undefined) {
      throw new TooLarge(
        `${this.slots.length} cards are already mounted, and no more are mounted at once — a card closing ` +
          `frees one. Unmount something, or raise the slot count if that is too few for how you work.`,
      );
    }
    slot.holding = grant;
    this.mounted.set(grant, {
      grant,
      slot: slot.bound,
      content: options.content,
      document: options.document,
      policy,
      assets,
    });
    return { url: `${slot.bound}/w/${grant}`, policy, grant };
  }

  /** Revoke a grant. Nothing it served resolves afterwards, and its origin goes back to being unheld. */
  revoke(grant: string): boolean {
    const entry = this.mounted.get(grant);
    if (entry !== undefined) {
      const slot = this.slots.find((candidate) => candidate.bound === entry.slot);
      if (slot !== null && slot?.holding === grant) slot.holding = null;
    }
    return this.mounted.delete(grant);
  }

  isMounted(grant: string): boolean {
    return this.mounted.has(grant);
  }

  async close(): Promise<void> {
    this.mounted.clear();
    for (const slot of this.slots) slot.holding = null;
    await Promise.all(
      this.slots.map(
        (slot) =>
          new Promise<void>((resolve) => {
            slot.server.close(() => resolve());
          }),
      ),
    );
    this.slots.length = 0;
  }

  private handle(
    request: { method?: string | undefined; url?: string | undefined },
    response: {
      writeHead(status: number, headers: Record<string, string>): void;
      end(body?: string | Buffer): void;
    },
    slot: Slot,
  ): void {
    const url = request.url ?? "/";
    const parts = url.split("?")[0]!.split("/").filter((part) => part.length > 0);

    // /w/<grant> — the app's document, with the policy on the response.
    if (parts[0] === "w" && parts[1] !== undefined) {
      const grant = parts[1];
      // Only the app this listener holds answers here. Another card's grant arrives at the wrong door and
      // finds nobody, which is the isolation the extra listener bought.
      const entry = slot.holding === grant ? this.mounted.get(grant) : undefined;
      if (entry === undefined) {
        this.respond(response, 404, "text/plain; charset=utf-8", "No app is mounted at that grant.");
        return;
      }
      // No X-Frame-Options here, and that omission is the point of this paragraph rather than an
      // oversight. The only thing that frames a mount is the View — which lives inside the *host*, on
      // whatever origin the host chose, and so is never same-origin with these previews. Sending
      // SAMEORIGIN blocked every real host and left "This content is blocked" in the card: the rule
      // was defending against embedding by anyone while guaranteeing nobody could see it either.
      //
      // What actually confines a mount is the grant, which is thirty-two unguessable hex characters
      // handed out once per mount request, plus the CSP below, which decides what the document may
      // run once it is framed. A page fetched without a grant gets 404 and has nothing to embed.
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": entry.policy,
        "Cache-Control": "no-store",
      });
      response.end(pointedAtItsOwnFiles(entry.document, grant));
      return;
    }

    // /current.d23d — the block's own text, under the name an app looks for when a host hands it over. Served
    // only where a grant holds this listener, and only while one does: the text dies with the card, like every
    // other byte here.
    if (parts[0] === "current.d23d" || parts[0] === "doc.d23d") {
      const entry = slot.holding !== null ? this.mounted.get(slot.holding) : undefined;
      if (entry?.content === undefined) {
        this.respond(response, 404, "text/plain; charset=utf-8", "This card handed over no text.");
        return;
      }
      response.writeHead(200, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      });
      response.end(entry.content);
      return;
    }

    // /a/<grant>/<asset> — the app's own files, from its own origin.
    if (parts[0] === "a" && parts[1] !== undefined) {
      const grant = parts[1];
      const entry = slot.holding === grant ? this.mounted.get(grant) : undefined;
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
        "Content-Security-Policy": composePolicy({}, slot.bound, { sameOrigin: asset.sameOrigin, unsafeEval: asset.unsafeEval }),
        // A card's frame is sandboxed without `allow-same-origin` unless its server asked for otherwise, and
        // that leaves it an opaque origin — so ES modules are fetched under CORS however similar their URLs
        // look. These bytes are one app's own files on an origin no other card can reach, which makes saying
        // who may read them cheaper than taking the sandbox away.
        "Access-Control-Allow-Origin": "*",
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

/**
 * An app's document arrives as its author wrote it: relative script and asset names, which resolve
 * against wherever the document is served from. Here that is `/w/<grant>`, so `vendor/d2.browser.js`
 * was fetched as `/w/vendor/d2.browser.js` and refused — the frame opened and then failed to fetch
 * the module it exists to run, which reads as a broken app rather than as a missing rule about where
 * its own files live.
 *
 * Naming the directory its files are served from fixes every relative name at once, including one used
 * by a dynamic import, which resolves against the document's base and not against anything we could
 * rewrite here without understanding the app. An absolute path (`/assets/x.js`) is a different claim
 * about identity and is not silently rewritten; nothing has claimed to serve one yet.
 */
export function pointedAtItsOwnFiles(document: string, grant: string): string {
  if (/<base\b/i.test(document)) return document;
  // Root-relative rather than `./`: the document arrives at `/w/<grant>`, a path with no directory of its
  // own, so a leading dot resolved to `/w/a/<grant>/` — a place nothing is served from, discovered by a
  // card reporting the very failure this rule exists to prevent. Naming from the root says what is meant.
  const base = `<base href="/a/${encodeURIComponent(grant)}/">`;
  const head = /<head[^>]*>/i.exec(document);
  if (head !== null) return `${document.slice(0, head.index + head[0].length)}${base}${document.slice(head.index + head[0].length)}`;
  const html = /<html[^>]*>/i.exec(document);
  if (html !== null) return `${document.slice(0, html.index + html[0].length)}${base}${document.slice(html.index + html[0].length)}`;
  return `${base}${document}`;
}
