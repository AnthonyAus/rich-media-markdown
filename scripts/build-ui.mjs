/**
 * Build the View into one servable document.
 *
 * A host fetches the resource and puts it in an iframe, so the script goes inside the
 * document rather than beside it — there is no second request for it to make, and a host
 * that serves this behind a restrictive CSP would have to allow one it never asked for.
 */
import { build } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const result = await build({
  entryPoints: [path.join(root, "src/ui/entry.ts")],
  bundle: true,
  write: false,
  format: "iife",
  target: "es2022",
  minify: true,
  legalComments: "none",
});
const script = result.outputFiles[0].text;

const template = await readFile(path.join(root, "src/ui/viewer.html"), "utf8");

const MARKER = "<!--BUNDLE-->";
if (!template.includes(MARKER)) {
  throw new Error(`The template holds no ${MARKER}, so the bundle would be dropped rather than inlined.`);
}

// The replacement is a function, not a string. `String.replace` reads `$&`, `$'` and
// `$\`` out of a string replacement, and minified JavaScript is full of them: milkdown's
// bundle carried four, and each came out as the marker itself, spliced into the middle of
// an expression. A function is used verbatim, so the bundle arrives as itself.
const document = template.replace(MARKER, () => `<script>\n${script}\n</script>`);

const outDir = path.join(root, "dist/ui");
await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, "viewer.html"), document);
process.stdout.write(`View built: ${document.length} bytes, script ${script.length} bytes\n`);
