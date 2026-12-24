/**
 * An app's files, brought onto the origin that serves it.
 *
 * An app writes its script and style names for wherever it thinks it lives — `vendor/d2.browser.js`, or
 * `/vendor/d2.browser.js` once it knows its port. Moved onto our previews origin, those names resolve
 * against a directory we have never given them anything, so the frame opens and then reports that it
 * could not fetch the module it exists to run. That is not a broken app; it is a document serving as an
 * address without the buildings it pointed at.
 *
 * So the files are fetched from the app's own server and served back under the same grant. Same-origin
 * afterwards, which matters more than it sounds: ES modules loaded across origins require CORS headers on
 * the responding side, and plenty of app servers send none — this one included. Mirroring keeps every
 * request inside one origin, so no other program has to change.
 *
 * What is fetched is bounded three ways: only names the document itself wrote, only up to a ceiling in
 * total bytes, and only from the origin the app was found at — never a URL that arrived from somewhere
 * else. A reference we cannot answer is left alone rather than guessed at, because a card showing a half
 * working app with nothing said beats a silent substitution nobody could diagnose.
 */

/**
 * How far a mount may reach for files. The document itself is capped elsewhere and more tightly: those
 * are bytes we were handed once, where these are however many the app decides to load, and the largest
 * single one out there is a graphics runtime — six megabytes of it sits behind the diagram this was written
 * for. A flat five-megabyte budget therefore refused exactly the file an app exists to run, which is not
 * protection but a way of failing quietly. So: generous in total, bounded per file, and said aloud rather
 * than dropped in silence when either is reached.
 */
export const MIRROR_TOTAL_BYTES = 32 * 1024 * 1024;
export const MIRROR_FILE_BYTES = 8 * 1024 * 1024;

/** Names a document refers to locally: root-relative or relative, and not another site's. */
export function referencesIn(document: string): string[] {
  const found = new Set<string>();
  // Both quoting styles, because an app is written by whoever wrote it: the diagram's own document says
  // `import('./vendor/d2.browser.js')` in single quotes, and reading only double ones meant finding
  // nothing to fetch and serving a card whose module could not be found.
  const patterns = [
    /<(?:script|img|iframe|source|video|audio)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi,
    /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi,
    /\bimport\s*\(\s*["']([^"']+)["']/g,
    /\bfrom\s+["'](\.?[^"']*)["']/g,
    // A bundle points at its own parts without importing them in a way we can read: `new URL("./x.js",
    // import.meta.url)` is how a worker gets named, and missing it means a card that imports fine and then
    // fails three layers later with an error about the worker rather than about the file.
    /new\s+URL\(\s*["']([^"']+)["']/g,
    /["'](\.\.?\/[^"']{1,120})["']/g,
  ];
  for (const pattern of patterns) {
    for (const match of document.matchAll(pattern)) {
      const name = match[1];
      if (name === undefined || name.length === 0) continue;
      if (/^(?:https?:)?\/\//i.test(name)) continue; // another host's, not ours to serve
      // A bare `./somewhere` with no file name would cost a request and answer nothing, so the loosest
      // pattern above is kept to names that end in something we know how to serve.
      if (!/\.[a-z0-9]{2,5}$/i.test(name)) continue;
      if (name.startsWith("data:") || name.startsWith("#") || name.startsWith("mailto:")) continue;
      found.add(name.replace(/^\.?\//, ""));
    }
  }
  return [...found];
}

/** The part of a response we use, so a test can hand one over without a network. */
export interface FetchedFile {
  readonly ok: boolean;
  readonly status: number;
  body(): Promise<ArrayBuffer>;
}

export interface MirrorDeps {
  /** Where the app serves itself from. Absent means there is nowhere to fetch from. */
  readonly origin?: string | undefined;
  /** Bounds, injected so a test can drive them without downloading anything real. */
  readonly ceiling?: number | undefined;
  readonly fileCeiling?: number | undefined;
  /** How many files may be walked before we stop asking what else they mention. */
  readonly files?: number | undefined;
  readonly fetch?: ((input: string) => Promise<FetchedFile>) | undefined;
}

export interface Mirrored {
  readonly assets: Record<string, Buffer>;
  /** Names asked for and not answered, which a person would otherwise debug by eye. */
  readonly missing: string[];
  readonly bytes: number;
}

const TEXT_LIKE = /\.(?:js|mjs|cjs|css|json|html)$/i;

/** Resolve a name written inside a file against the directory that file came from. */
function resolveFrom(fromDirectory: string, name: string): string {
  const parts = fromDirectory.length === 0 ? [] : fromDirectory.split("/").filter((part) => part.length > 0);
  for (const step of name.split("/")) {
    if (step === "" || step === ".") continue;
    if (step === "..") parts.pop();
    else parts.push(step);
  }
  return parts.join("/");
}

/**
 * An app's files, brought onto the origin that serves it — followed through the files they mention.
 *
 * The first pass finds what the document names, and that is not enough: a bundle names its own parts from
 * inside itself. The diagram imports its worker as `./d2.worker.js`, a name appearing nowhere in the HTML,
 * which surfaced as "D2 worker encountered an error" — three layers away from the one file never copied
 * across. So each text file fetched is read again for what it mentions, and those are fetched too, up to a
 * bound on how many.
 */
export async function mirrorAssets(document: string, deps: MirrorDeps): Promise<Mirrored> {
  const ceiling = deps.ceiling ?? MIRROR_TOTAL_BYTES;
  const eachFile = deps.fileCeiling ?? MIRROR_FILE_BYTES;
  const limit = deps.files ?? 64;
  const collected = new Map<string, Buffer>();
  const missing: string[] = [];
  let spent = 0;

  if (deps.origin === undefined) return { assets: {}, missing: referencesIn(document), bytes: 0 };

  const asking: (input: string) => Promise<FetchedFile> = async (input: string): Promise<FetchedFile> => {
    if (deps.fetch !== undefined) return deps.fetch(input);
    const response = await globalThis.fetch(input);
    return { ok: response.ok, status: response.status, body: () => response.arrayBuffer() };
  };

  // A name from inside a bundle is somebody's guess about where a part lives; one from the document is the
  // app saying so. Only the latter is worth a person's attention when it cannot be fetched.
  const named = new Set(referencesIn(document));
  const queue: { name: string }[] = [...named].map((name) => ({ name }));
  const seen = new Set(queue.map(({ name }) => name));

  while (queue.length > 0 && collected.size < limit) {
    const next = queue.shift()!;
    const url = `${deps.origin.replace(/\/$/, "")}/${next.name}`;
    let response: FetchedFile;
    try {
      response = await asking(url);
    } catch {
      if (named.has(next.name)) missing.push(next.name);
      continue;
    }
    const body = Buffer.from(await response.body());
    if (!response.ok || body.byteLength > eachFile || spent + body.byteLength > ceiling) {
      // Said when the app asked for it by name; a file some bundle mentioned in passing is not worth a
      // sentence, and reporting every speculative name would bury the ones that matter.
      if (named.has(next.name)) missing.push(next.name);
      continue;
    }
    spent += body.byteLength;
    collected.set(next.name, body);

    if (!TEXT_LIKE.test(next.name)) continue;
    const directory = next.name.slice(0, Math.max(0, next.name.lastIndexOf("/")));
    for (const mentioned of referencesIn(body.toString("utf8"))) {
      const joined = resolveFrom(directory, mentioned);
      if (joined.length === 0 || seen.has(joined)) continue;
      seen.add(joined);
      queue.push({ name: joined });
    }
  }

  // Bytes rather than text: a font or an image decoded as UTF-8 comes back wrong, and this origin takes
  // either without being told which.
  const assets: Record<string, Buffer> = {};
  for (const [name, body] of collected) assets[name] = body;
  return { assets, missing, bytes: spent };
}
