import { describe, expect, it } from "vitest";

import { compilePattern, expandReplacement, parseSubstitute, type SubstituteCommand } from "../src/shell/vim/search.js";

/**
 * The oracle pass: fixtures taken from replit/codemirror-vim's own test suite and played through
 * this app's parser, pattern compiler and replacement expander. Where the fixture writes `s` on
 * one line with a cursor parked there, the runner answers over that single line; where it writes
 * `%s`, the whole document is the field.
 *
 * What does not travel, and why, stands recorded in the change's tasks file: range commands and
 * marks are outside this surface's design (`:%s` covers the document), newline-matching patterns
 * cannot cross a line here by design, vim's regex dialect switches (`\v`, `\V`, `\zs`) have no
 * home under JavaScript regexes, an empty `//` that borrows the last search stays unlearned, and
 * codemirror's pcre/nopcre option switches have no counterpart — `$n` and `\n` both read groups.
 */

interface OracleCase {
  readonly name: string;
  readonly expr: string;
  readonly value: string;
  readonly expected: string;
}

/** Whole-document cases: what `%s` says must hold over the entire text. */
const WHOLE_DOCUMENT: readonly OracleCase[] = [
  { name: "ex_substitute_full_file", expr: "%s/one/two/g", value: "one one\n one one", expected: "two two\n two two" },
  { name: "ex_substitute_slash_regex", expr: "%s/\\//|", value: "one/two \n three/four", expected: "one|two \n three|four" },
  { name: "ex_substitute_pipe_regex", expr: "%s/\\|/,/", value: "one|two \n three|four", expected: "one,two \n three,four" },
  { name: "ex_substitute_or_regex", expr: "%s/o|e|u/a/g", value: "one|two \n three|four", expected: "ana|twa \n thraa|faar" },
  { name: "ex_substitute_or_word_regex", expr: "%s/(one|two)/five/g", value: "one|two \n three|four", expected: "five|five \n three|four" },
  { name: "ex_substitute_ampersand_pcre", expr: "%s/foo/namespace.&/", value: "foo", expected: "namespace.foo" },
  { name: "ex_substitute_ampersand_multiple_pcre", expr: "%s/f.o/namespace.&/", value: "foo\nfzo", expected: "namespace.foo\nnamespace.fzo" },
  { name: "ex_escaped_ampersand_should_not_substitute_pcre", expr: "%s/foo/namespace.\\&/", value: "foo", expected: "namespace.&" },
  { name: "ex_substitute_backslashslash_regex", expr: "%s/\\\\/,/", value: "one\\two \n three\\four", expected: "one,two \n three,four" },
  // A backslash before the delimiter inside a replacement stands for the delimiter itself.
  { name: "ex_substitute_slash_replacement", expr: "%s/,/\\/", value: "one,two \n three,four", expected: "one/two \n three/four" },
  { name: "ex_substitute_backslash_replacement", expr: "%s/,/\\\\/g", value: "one,two \n three,four", expected: "one\\two \n three\\four" },
  { name: "ex_substitute_multibackslash_replacement", expr: "%s/,/\\\\\\\\/g", value: "one,two \n three,four", expected: "one\\\\two \n three\\\\four" },
  { name: "ex_substitute_dollar_assertion", expr: "%s/$/,/g", value: "one,two \n three,four", expected: "one,two ,\n three,four," },
  { name: "ex_substitute_dollar_literal", expr: "%s/\\$/,/g", value: "one$two\n$three\nfour$\n$", expected: "one,two\n,three\nfour,\n," },
  { name: "ex_substitute_braces_word", expr: "%s/(ab){2}//g", value: "ababab abb ab{2}", expected: "ab abb ab{2}" },
  { name: "ex_substitute_braces_range", expr: "%s/a{2,3}//g", value: "a aa aaa aaaa", expected: "a   a" },
];

/** Single-line cases: bare `s` answers over the line the cursor stands on. */
const ONE_LINE: readonly OracleCase[] = [
  { name: "ex_substitute_same_line", expr: "s/one/two/g", value: "one one", expected: "two two" },
  { name: "ex_substitute_alternate_separator", expr: "s#o/e#two#g", value: "o/e o/e", expected: "two two" },
  { name: "ex_substitute_capture", expr: "s/(\\d+)/$1$1/g", value: "a11 a12 a13", expected: "a1111 a1212 a1313" },
  { name: "ex_substitute_capture_nopcre", expr: "s/(\\d+)/\\1\\1/g", value: "a11 a12 a13", expected: "a1111 a1212 a1313" },
];

/** Plays one command through the real machinery and returns the text it leaves behind. */
const play = (expr: string, text: string): string => {
  const parsed = parseSubstitute(expr);
  expect(parsed.error, `${expr}: ${parsed.error}`).toBeUndefined();
  const command = parsed.command as SubstituteCommand;
  const compiled = compilePattern(command.pattern, command.ignoreCase);
  expect(compiled.error, `${expr}: ${compiled.error}`).toBeUndefined();
  const regex = new RegExp(compiled.regex!.source, compiled.regex!.flags);
  const edits: Array<{ start: number; end: number; text: string }> = [];
  const touched = new Set<number>();
  for (let match = regex.exec(text); match !== null; match = regex.exec(text)) {
    const start = match.index;
    const line = text.slice(0, start).split("\n").length;
    if (!command.global && touched.has(line)) continue;
    touched.add(line);
    edits.push({
      start,
      end: start + match[0].length,
      text: expandReplacement(command.replacement, match[0], match.slice(1).map((group) => group ?? "")),
    });
    if (match[0] === "") {
      // A zero-width match still inserts where it stands — a dollar names every line's end —
      // and the walk is nudged one character past the spot so it never spins in place.
      regex.lastIndex = start + 1;
    }
  }
  let out = "";
  let cursor = 0;
  for (const edit of edits) {
    out += text.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return out + text.slice(cursor);
};

describe("the codemirror-vim oracle, substituted against", () => {
  for (const fixture of WHOLE_DOCUMENT) {
    it(`${fixture.name}: ${fixture.expr}`, () => {
      expect(play(fixture.expr, fixture.value)).toBe(fixture.expected);
    });
  }
  for (const fixture of ONE_LINE) {
    it(`${fixture.name}: ${fixture.expr}`, () => {
      expect(play(fixture.expr, fixture.value)).toBe(fixture.expected);
    });
  }
});
