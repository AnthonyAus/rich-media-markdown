/**
 * The editor's parts, assembled from the preset's own exports with our code block in
 * place of the preset's.
 *
 * The preset's `commonmark` is nothing more than the flat of its exported arrays, so
 * recomposing it here is not a fork: everything else — the CodeMirror view, the language
 * picker, the preview panel — arrives unchanged, and `language` behaves exactly as it
 * did. Two `code_block` definitions would collide, which is why the preset's is taken
 * out rather than added beside.
 */

import * as commonmarkPreset from "@milkdown/preset-commonmark";
import { ourCodeBlockSchema } from "./code-block.js";

export function commonmarkWithOurCodeBlock() {
  const withoutTheirs = commonmarkPreset.schema.filter(
    (entry) => entry !== commonmarkPreset.codeBlockSchema,
  );
  return [
    withoutTheirs,
    ourCodeBlockSchema,
    commonmarkPreset.inputRules,
    commonmarkPreset.markInputRules,
    commonmarkPreset.commands,
    commonmarkPreset.keymap,
    commonmarkPreset.plugins,
  ].flat();
}
