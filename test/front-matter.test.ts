import { describe, expect, it } from "vitest";
import { parseFrontMatter, renderFrontMatter } from "../src/shell/front-matter.js";
import { simpleRenderer } from "../src/shell/renderer.js";

describe("front matter", () => {
  it("finds the block and its fields", () => {
    const text = '---\nokf_version: "0.3"\ntitle: myKnowledgePlane\n---\n\n# Heading\n';
    const fm = parseFrontMatter(text)!;
    expect(fm.fields.map((f) => f.key)).toEqual(["okf_version", "title"]);
    expect(fm.fields[0]!.value).toBe('"0.3"');   // the raw value, as written
    expect(fm.fields[1]!.value).toBe("myKnowledgePlane");
    expect(fm.block.startsWith("---\n")).toBe(true);
    expect(fm.block.endsWith("---")).toBe(true);
    // The block's own text, so splicing it back cannot disturb the rest.
    expect(text.slice(0, fm.end)).toBe(fm.block);
  });

  it("is not front matter when the document does not open with it", () => {
    expect(parseFrontMatter("# Just a heading\n")).toBeUndefined();
  });

  it("shows as a definition list rather than as rules and paragraphs", () => {
    const rendered = simpleRenderer('---\ntitle: A title\n---\n\n# Body\n');
    expect(rendered.html).toContain('<dl class="front-matter">');
    expect(rendered.html).toContain("<dt>title</dt><dd>A title</dd>");
    expect(rendered.frontMatter?.fields[0]?.key).toBe("title");
    // The `---` lines are not shown as anything at all.
    expect(rendered.html).not.toContain("<p>---</p>");
  });

  it("finds the block in a document written with Windows endings", () => {
    const text = '---\r\nokf_version: "0.3"\r\ntitle: myKnowledgePlane\r\n---\r\n\r\n# Heading\r\n';
    const fm = parseFrontMatter(text)!;
    expect(fm.fields.map((field) => field.key)).toEqual(["okf_version", "title"]);
    expect(fm.fields[0]!.value).toBe('"0.3"');
    // The block is the file's own bytes, carriage returns included: what is recognised is a line,
    // not a line that has been rewritten on the way past.
    expect(text.slice(0, fm.end)).toBe(fm.block);
    expect(fm.block).toContain("\r\n");
  });

  it("quoting is a way of writing, not part of the value", () => {
    const fm = parseFrontMatter('---\ntitle: "Quoted"\n---\n')!;
    expect(renderFrontMatter(fm)).toContain("<dd>Quoted</dd>");
  });
});
