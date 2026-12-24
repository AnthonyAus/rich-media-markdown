# Design: answer first

## 1. Where the friction was measured, not guessed

Every claim here comes from a session that happened, plus the source read afterwards. The three costs
were five turns loading the skill, eighty-one seconds discovering the Space root, and three turns of
argument guessing — and the last of those produced a *plausible wrong answer*, which is the one kind
of failure that ends an investigation early.

## 2. Strict schemas, with one caveat worth naming

Zod objects strip unknown keys by default; `.strict()` makes them an error. The fix is one word per
tool, so it belongs everywhere.

The caveat is hosts. A host may add fields of its own to arguments — a session id, a locale — and
strictness would turn those into refusals. Before applying it broadly, the tools a host calls with
extra data need checking against what FreeHand actually sends; where a host does send more, the tool
keeps accepting what it knows and refuses what it cannot place, which is a different sentence from
"unknown argument" and needs saying plainly.

## 3. Saying which Space was listed

`list_documents` currently returns text lines only. The root travels better as `structuredContent`
(`{ spaceRoot, entries }`) than woven into the text, because the View already parses those lines by
position (`src/ui/entry.ts:55-62` slices `line.slice(6)`) and re-formatting them risks eating a
filename's first letter again. Text stays exactly as it is; structure joins it.

Errors name the Space too. A refusal that says "left the Space" is half a sentence when the caller
has never seen the Space.

## 4. Names stay as they are, for now

Unifying `path` and `directory` means touching the View, every documented example, and anyone's saved
invocations. The change here makes the disagreement *visible* instead — each tool named with its own
argument in the skill — and records unification as an open question rather than smuggling it in.

## 5. Progressive disclosure, inside one served set

An earlier draft of this change withdrew the split entirely; that was an overcorrection. What matters
is not how many files there are but where the cost lands. Reading `SKILL.md` is on the critical path
of every session that touches this server; reading a reference is paid once, by someone who needed
it.

So the recipe goes first, the semantics go after it, and the depth that only some callers want goes
into `references/` — as `references/troubleshooting.md` already does (`src/skill/files.ts:36`). The
condition that makes this safe is that **the server serves every file it names**: `skills.ts:86-94`
registers each entry of `skillFiles()` as a resource of its own, and the manifest digests are computed
over those bytes. A pointer to something unserved would be worse than no pointer, so a task asserts
it instead of trusting it.

One asymmetry worth knowing while writing this: `skills/get` answers only for `SKILL.md` and refuses
any other URI (`skills.ts:69-73`). A host loading the skill proper was never handed the references;
reaching them is a separate read a host chooses to make. That is exactly progressive disclosure, and
it is why a reference must be reachable by URI rather than merely mentioned in prose.

## Risks

- **Strictness breaking a host.** See above; checked before landing, not after.
- **A recipe that rots.** Recipes name tools and arguments, so they break louder than prose — which
  is the point, provided the existing drift test covers the new wording too.

## Open questions

- Unify `path` and `directory`, or declare the difference permanent?
- Should `read_document` say the same thing about the root that listings will?
