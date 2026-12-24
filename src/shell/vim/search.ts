/**
 * Searching and substituting over one document's text, without the document.
 *
 * The finder and the `:%s` grammar live here as pure functions so the surfaces that call them
 * — the rendered View, the rich editor, the verbatim field — agree on what a match is and what
 * flags mean. The dialect is JavaScript's regular expressions in vim's spirit: vim's magic mode
 * is close enough that `/sea` means the same thing in both, and where they part ways the skill
 * says which side this one stands on rather than pretending.
 */

export interface Hit {
  readonly start: number;
  readonly end: number;
}

export interface Compiled {
  readonly regex?: RegExp;
  readonly error?: string;
}

/** Compile a query the way `/pattern` commits one. */
export function compilePattern(pattern: string, ignoreCase = false): Compiled {
  if (/\\n|\n/.test(pattern)) {
    // A pattern crossing lines is a second question: matches would span blocks and ranges here
    // are per-surface. Said plainly beats a quiet empty result.
    return { error: "a pattern cannot cross a line" };
  }
  try {
    // Anchors mean what they mean in vim: the end of every line, not the end of the string.
    return { regex: new RegExp(pattern, ignoreCase ? "gmi" : "gm") };
  } catch (fault) {
    const why = fault instanceof Error ? fault.message : String(fault);
    return { error: `the pattern is not valid: ${why}` };
  }
}

/** Every non-overlapping match of a compiled pattern, in order. */
export function findMatches(text: string, compiled: Compiled): Hit[] {
  if (compiled.regex === undefined) return [];
  const regex = new RegExp(compiled.regex.source, compiled.regex.flags);
  const hits: Hit[] = [];
  for (let match = regex.exec(text); match !== null; match = regex.exec(text)) {
    if (match[0] === "") {
      // An empty match would spin forever at one spot: step past it and hold its place once.
      if (hits.length > 0 && hits[hits.length - 1]!.end === match.index) continue;
      hits.push({ start: match.index, end: match.index });
      if (regex.lastIndex === match.index) regex.lastIndex += 1;
      continue;
    }
    hits.push({ start: match.index, end: match.index + match[0].length });
  }
  return hits;
}

export interface SubstituteCommand {
  readonly pattern: string;
  readonly replacement: string;
  readonly global: boolean;
  readonly confirm: boolean;
  readonly ignoreCase: boolean;
}

/**
 * Read `:%s/from/to/flags`, honouring backslash escapes so a pattern may contain a slash.
 *
 * The command is what the entry bar collected between `:` and Enter; anything that is not this
 * shape comes back as an error said in one line, because a refused command that explains itself
 * is teachable and a silent one is not.
 */
export function parseSubstitute(name: string): { command?: SubstituteCommand; error?: string } {
  const body = name.replace(/^%/, "");
  if (!body.startsWith("s")) {
    return { error: `"${name}" is not a substitute; try :%s/from/to/g` };
  }
  let rest = body.slice(1);
  const delimiter = rest[0];
  // vim allows / @ # % as delimiters; without one there is nothing to split on.
  if (delimiter === undefined || !"/@#%".includes(delimiter)) {
    return { error: ":%s needs a delimiter, as in :%s/from/to/g" };
  }
  const fields: string[] = [];
  let current = "";
  let escaped = false;
  for (const char of rest.slice(1)) {
    if (escaped) {
      current += delimiter === char ? char : `\\${char}`;
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }
    if (char === delimiter) {
      fields.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  // The flags ride after the last delimiter with none of their own, so the tail must be kept.
  if (current !== "") fields.push(current);
  if (fields.length < 2) return { error: ":%s wants three parts, as :%s/from/to/g" };
  const flags = fields[2] ?? "";
  const unknown = [...flags].filter((flag) => !"gci".includes(flag));
  if (unknown.length > 0) return { error: `the flag "${unknown.join("")}" is not known here; g, c and i are` };
  const command: SubstituteCommand = {
    pattern: fields[0]!,
    replacement: fields[1]!,
    global: flags.includes("g"),
    confirm: flags.includes("c"),
    ignoreCase: flags.includes("i"),
  };
  return { command };
}

/**
 * One replacement written: `&` stands for the match, `\$` and `\\` for themselves, and anything
 * else is copied as typed. Vim's `\n` and friends are not carried: patterns cannot cross lines,
 * so neither can their replacements.
 */
export function expandReplacement(template: string, match: string, groups: readonly string[] = []): string {
  let out = "";
  for (let i = 0; i < template.length; i += 1) {
    const char = template[i]!;
    if (char === "\\" && i + 1 < template.length) {
      const next = template[i + 1]!;
      if (/[1-9]/.test(next)) {
        // Vim's \\1 stands for the first captured group; absent groups stand for nothing.
        out += groups[Number(next) - 1] ?? "";
      } else if (next === "&" || next === "\\") {
        out += next;
      } else {
        out += `\\${next}`;
      }
      i += 1;
      continue;
    }
    if (char === "$" && i + 1 < template.length && /[1-9]/.test(template[i + 1]!)) {
      // Dollar-and-digit reads the group too, the way pcre-mode readers write it.
      out += groups[Number(template[i + 1]) - 1] ?? "";
      i += 1;
      continue;
    }
    out += char === "&" ? match : char;
  }
  return out;
}
