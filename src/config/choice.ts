/**
 * Which app a codeblock means.
 *
 * One rule, in one place: the shell draws the choice and a tool serving a mount must reach the
 * same answer, and two implementations of "which app is this?" is how a card ends up mounting
 * something other than what the block asked for.
 */

import type { Candidate, Configuration } from "./config.js";

/** The info string after the language: `app=isometric-diagram server=other`. */
export function readTokens(meta: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of meta.matchAll(/(?:^|\s)([A-Za-z][\w-]*)=(\S+)/g)) {
    const key = match[1];
    const value = match[2];
    if (key !== undefined && value !== undefined) tokens[key] = value;
  }
  return tokens;
}

/**
 * The candidate a block names, or the first its language offers.
 *
 * `app=` names the app among the candidates for that language, matched against what identifies
 * a candidate — its server, or the resource it names. **A name matching nothing returns nothing**
 * rather than falling back to the first candidate: the block asked for a particular thing, and
 * quietly mounting a different one is worse than mounting none.
 */
export function chooseCandidate(
  configuration: Configuration,
  language: string,
  meta: string,
): Candidate | undefined {
  const own = configuration.mappings[language];
  if (own === undefined || own.length === 0) return undefined;

  const tokens = readTokens(meta);
  const named = tokens["app"];
  if (named === undefined) return own[0];

  const found = own.find(
    (c) => c.server === named || c.uri === named || c.uri.endsWith(`/${named}`),
  );
  if (found !== undefined) return found;

  const server = tokens["server"];
  return server === undefined ? undefined : own.find((c) => c.server === server);
}

/** Every candidate a language offers, in the order written — the chooser's raw material. */
export function candidatesFor(configuration: Configuration, language: string): readonly Candidate[] {
  return configuration.mappings[language] ?? [];
}
