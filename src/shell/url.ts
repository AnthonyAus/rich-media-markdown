/**
 * The document's place in the URL. A document can be linked and bookmarked, and a URL
 * naming something outside the Space is refused under the Space's own rule.
 */

export function documentPathToHash(relativePath: string): string {
  return `#/${encodeURI(relativePath).replace(/#/g, "%23")}`;
}

export function hashToDocumentPath(hash: string): string | undefined {
  const trimmed = hash.replace(/^#\/?/, "");
  if (trimmed.length === 0) return undefined;
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return undefined;
  }
}
