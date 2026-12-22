/**
 * Our own `code_block`, in place of the preset's.
 *
 * milkdown's `code_block` node has one attribute, `language`: its parse reads only
 * mdast's `lang` and its serialise writes only `lang`, so everything after the language
 * in a fence's info string is dropped on the way through. T16 found that; T18 answered
 * it by composing our own node here, keeping `language` behaving exactly as before and
 * adding `meta` beside it.
 *
 * The Codeblock Preference lives in that `meta`. A document saying
 * `d2 app=isometric` has to still say it after being opened and saved.
 */

import { $nodeSchema } from "@milkdown/utils";

export const CODE_BLOCK = "code_block";

// The node reads nothing from the context: it says what it is from its own attributes.
export const ourCodeBlockSchema = $nodeSchema(CODE_BLOCK, () => {
  return {
    content: "text*",
    group: "block",
    marks: "",
    defining: true,
    code: true,
    attrs: {
      language: { default: "", validate: "string" },
      /** Everything after the language in the info string, kept verbatim. */
      meta: { default: "", validate: "string" },
    },
    parseDOM: [
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (dom) => {
          if (!(dom instanceof HTMLElement)) throw new TypeError("expected a pre element");
          const element = dom as HTMLElement;
          return {
            language: element.dataset["language"] ?? "",
            meta: element.dataset["meta"] ?? "",
          };
        },
      },
    ],
    toDOM: (node) => {
      const language = String(node.attrs["language"] ?? "");
      const meta = String(node.attrs["meta"] ?? "");
      const dataset: Record<string, string> = {};
      if (language.length > 0) dataset["data-language"] = language;
      if (meta.length > 0) dataset["data-meta"] = meta;
      return ["pre", dataset, ["code", 0]];
    },
    parseMarkdown: {
      match: ({ type }) => type === "code",
      runner: (state, node, type) => {
        const mdast = node as { lang?: string | null; meta?: string | null; value?: string };
        state.openNode(type, { language: mdast.lang ?? "", meta: mdast.meta ?? "" });
        if (mdast.value) state.addText(mdast.value);
        state.closeNode();
      },
    },
    toMarkdown: {
      match: (node) => node.type.name === CODE_BLOCK,
      runner: (state, node) => {
        const language = String(node.attrs["language"] ?? "");
        const meta = String(node.attrs["meta"] ?? "");
        state.addNode(
          "code",
          undefined,
          node.content.firstChild?.text || "",
          meta.length > 0 ? { lang: language, meta } : { lang: language },
        );
      },
    },
  };
});
