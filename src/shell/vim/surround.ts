/**
 * Surrounds over a document's own text, as pairs of characters around a range.
 *
 * vim-surround's grammar is the spec — `ys` adds, `ds` deletes, `cs` changes — and its spacing
 * table is copied so the muscle memory transfers. What is here rather than in tpope's plugin is
 * the markdown sense of the wrappers: `*` means emphasis because the document says so, a fence
 * wraps whole lines, and a link's surround refuses to change into a plain one rather than drop
 * its target on the floor.
 *
 * Everything is pure string work over [from, to) ranges of one source string; mapping those
 * ranges onto a surface (editor blocks, rendered DOM, verbatim field) is the caller's job.
 */

export interface WrapperSpec {
  readonly open: string;
  readonly close: string;
  /** Block wrappers wrap whole lines: fences, quotes, list items. */
  readonly block?: boolean;
}

/**
 * The wrappers a keystroke can name, in tpope's single-character vocabulary.
 *
 * Doubled forms (`**`, `~~`) come from typing the character twice; both spellings live here so
 * detection and addition agree on what the document holds.
 */
export const WRAPPERS: Record<string, WrapperSpec> = {
  "*": { open: "*", close: "*" },
  "**": { open: "**", close: "**" },
  "`": { open: "`", close: "`" },
  "~": { open: "~", close: "~" },
  "~~": { open: "~~", close: "~~" },
  "\"": { open: "\"", close: "\"" },
  "'": { open: "'", close: "'" },
  "(": { open: "(", close: ")" },
  ")": { open: "(", close: ")" },
  "[": { open: "[", close: "]" },
  "]": { open: "[", close: "]" },
  "{": { open: "{", close: "}" },
  "}": { open: "{", close: "}" },
  "<": { open: "<", close: ">" },
  ">": { open: "<", close: ">" },
};

/** Line-wise wrappers: what `yss` and friends mean when the target is whole lines. */
export const LINE_WRAPPERS: Record<string, WrapperSpec & { readonly prefixEach?: boolean }> = {
  "`": { open: "```", close: "```", block: true },
  ">": { open: "> ", close: "", block: true, prefixEach: true },
  "-": { open: "- ", close: "", block: true, prefixEach: true },
};

/** A link's shape, which the protection rule recognises: `[text](target)`. */
const LINK_OPEN = /\[$/;
const LINK_CLOSE = /^\]\(/;

export interface DetectedSurround {
  readonly kind: "pair" | "link";
  readonly openStart: number;
  readonly closeEnd: number;
  readonly open: string;
  readonly close: string;
}

/**
 * What pair, if any, surrounds the range in `source`.
 *
 * Detection looks just outside the covered range and, for pairs that write spaces inside their
 * brackets (`( x )`), past one space on either side. The longest candidate wins, so `**` is
 * found before `*` when both are there.
 */
export function detectSurround(source: string, from: number, to: number): DetectedSurround | null {
  const candidates = ["**", "~~", "*", "`", "~", "\"", "'", "(", "[", "{", "<"];
  let best: DetectedSurround | null = null;
  for (const open of candidates) {
    for (const skipBefore of [0, 1]) {
      const at = from - skipBefore;
      if (at < open.length) continue;
      const slice = source.slice(at - open.length, at);
      if (slice !== open) continue;
      // The close must answer it after the range, allowing the same one-space habit. Its own
      // shape decides what answers: a paren is closed by a paren, a quote by itself.
      const closes = closingOf(open);
      for (const skipAfter of [0, 1]) {
        const closeAt = to + skipAfter;
        const rest = source.slice(closeAt, closeAt + closes.length);
        if (rest !== closes) continue;
        if (best !== null && best.open.length >= open.length) continue;
        best = {
          kind: "pair",
          openStart: at - open.length,
          closeEnd: closeAt + open.length,
          open,
          close: closingOf(open),
        };
      }
    }
  }
  // A link answers `[` before and `](` … `)` after; its surround is the whole shape.
  if (best === null || best.kind === "pair") {
    const before = source.slice(Math.max(0, from - 8), from);
    if (LINK_OPEN.test(before)) {
      const bracket = before.lastIndexOf("[");
      const openStart = from - (before.length - bracket);
      const after = source.slice(to, to + 200);
      const tail = /^\][^)]*\)/.exec(after);
      if (tail !== null && (best === null || tail[0].length >= best.closeEnd - to)) {
        return {
          kind: "link",
          openStart,
          closeEnd: to + tail[0].length,
          open: "[",
          close: "]",
        };
      }
    }
  }
  return best;
}

function closingOf(open: string): string {
  switch (open) {
    case "(": return ")";
    case "[": return "]";
    case "{": return "}";
    case "<": return ">";
    default: return open;
  }
}

/** Whether a wrapper token exists in either vocabulary. */
export function knownWrapper(token: string): boolean {
  return token in WRAPPERS || token in LINE_WRAPPERS;
}

export interface EditResult {
  readonly source: string;
  /** Where the caret should land afterwards, in the new source. */
  readonly caret: number;
}

/** Add a wrapper pair around [from, to). Brace variants take the spaced form tpope gives. */
export function addSurround(
  source: string,
  from: number,
  to: number,
  token: string,
  lineWise: boolean,
): EditResult | { readonly error: string } {
  if (!knownWrapper(token)) return { error: `"${token}" is not a markdown wrapper here` };
  const covered = source.slice(from, to);
  if (lineWise) {
    const spec = LINE_WRAPPERS[token];
    if (spec === undefined) return { error: `"${token}" only wraps whole lines with yss` };
    if (token === "`") {
      const next = `${source.slice(0, from)}\`\`\`\n${covered}\n\`\`\`${source.slice(to)}`;
      return { source: next, caret: from + 4 };
    }
    // Quote and list prefixes go on every line of the covered span.
    const prefixed = covered
      .split("\n")
      .map((line) => spec.open + line)
      .join("\n");
    const next = source.slice(0, from) + prefixed + source.slice(to);
    return { source: next, caret: from + prefixed.length };
  }
  const spec = WRAPPERS[token];
  if (spec === undefined) return { error: `"${token}" only wraps inline text; yss takes whole lines` };
  // The brace variant writes its content spaced, as vim-surround's table prescribes.
  const spaced = (token === "{" || token === "}") && !/^\s|\s$/.test(covered);
  const inner = spaced ? ` ${covered} ` : covered;
  const next = source.slice(0, from) + spec.open + inner + spec.close + source.slice(to);
  return { source: next, caret: from + spec.open.length };
}

/** Delete the pair surrounding [from, to). Nothing detected is an answer, not a failure. */
export function deleteSurround(source: string, from: number, to: number): EditResult | null {
  const found = detectSurround(source, from, to);
  if (found === null) return null;
  if (found.kind === "link") {
    // Deleting a link's brackets would orphan its target: the words stay, the URL goes nowhere.
    return null;
  }
  const next = source.slice(0, found.openStart) + source.slice(found.openStart + found.open.length, found.closeEnd - found.close.length) + source.slice(found.closeEnd);
  return { source: next, caret: Math.min(from - found.open.length, next.length) };
}

/** Change one pair for another. A link's target is kept or the change is refused, never lost. */
export function changeSurround(
  source: string,
  from: number,
  to: number,
  fromToken: string,
  toToken: string,
): EditResult | { readonly error: string } {
  const found = detectSurround(source, from, to);
  if (found === null) return { error: "no surround stands around this text" };
  if (found.kind === "link") {
    const linkish = toToken === "[" || toToken === "]" || toToken === "(" || toToken === ")";
    if (!linkish) {
      return { error: "changing a link's surround would drop its target, so the link is left alone" };
    }
  }
  const stripped = source.slice(0, found.openStart) + source.slice(found.openStart + found.open.length, found.closeEnd - found.close.length) + source.slice(found.closeEnd);
  const shiftedFrom = found.openStart < from ? from - found.open.length : from;
  const shiftedTo = found.closeEnd > to ? to - found.open.length : to;
  const added = addSurround(stripped, shiftedFrom, shiftedTo, toToken, false);
  if ("error" in added) return added;
  // Re-detect would be second-guessing the strip: the caret comes from the addition instead.
  void stripped;
  return added;
}
