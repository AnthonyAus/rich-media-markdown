/**
 * Finding where an app serves itself from.
 *
 * We are given its bytes over stdio and told nothing about any port it listens on, yet those bytes name
 * their own files relatively — so without an address there is nothing to fetch them from. What we do have
 * is whatever the server was configured with: environment entries that look like ports. Each one is asked,
 * plainly, whether it serves the very document we were handed; the answer arrives as bytes, not as trust.
 *
 * This is guessing at an address rather than being told one, and it is written that way on purpose: it
 * only ever accepts an answer that matches the document in hand, so a wrong guess costs a request and a
 * missed mount rather than someone else's page appearing in a card. A configuration that could say where
 * an app lives would remove the need, and nothing generic to say it exists today.
 */

export interface OriginDeps {
  /** Ports the server's own configuration mentions. */
  readonly ports: readonly number[];
  /** The document we were given, used to recognise the place that served it. */
  readonly document: string;
  fetch?(url: string): Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
}

/** A signature of the document, robust enough to survive the two spellings of a line break. */
function signatureOf(document: string): string {
  const titled = /<title[^>]*>([^<]{4,})<\/title>/i.exec(document)?.[1];
  const chosen = titled ?? document.replace(/\s+/g, " ").trim().slice(0, 80);
  return chosen.trim();
}

export async function findAppOrigin(deps: OriginDeps): Promise<string | undefined> {
  const signature = signatureOf(deps.document);
  if (signature.length === 0) return undefined;
  const asked: ((url: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>) | undefined = deps.fetch;

  for (const port of [...new Set(deps.ports)]) {
    const url = `http://127.0.0.1:${port}/`;
    try {
      const response = asked !== undefined ? await asked(url) : await (async (): Promise<{ ok: boolean; status: number; text(): Promise<string> }> => {
        const got = await globalThis.fetch(url);
        return { ok: got.ok, status: got.status, text: () => got.text() };
      })();
      if (!response.ok) continue;
      const served = await response.text();
      if (served.includes(signature)) return `http://127.0.0.1:${port}`;
    } catch {
      // Nothing listening is the common case here, and it says nothing beyond "not this one".
    }
  }
  return undefined;
}
