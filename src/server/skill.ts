/**
 * Publishing the guidance, so it arrives with the server rather than beside it.
 *
 * A skill that has to be installed is a skill that goes stale in someone's home directory, and
 * a host that never installs it never sees it. Publishing it here means the guidance travels
 * with the thing it describes.
 *
 * Two routes, because hosts surface different things. A **prompt** is what a host offers as a
 * reusable instruction; a **resource** is what an agent reads when it wants the whole document.
 * Both come from `src/skill/guidance.ts`, so they cannot disagree.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  SKILL_BODY,
  SKILL_DESCRIPTION,
  SKILL_NAME,
  SKILL_RESOURCE_URI,
  skillDocument,
} from "../skill/guidance.js";

const QUESTIONS = [
  {
    name: "how_do_i_use_this",
    title: "How do I use this?",
    description: "What a Space is, what this server can do, and how to start it.",
  },
  {
    name: "how_do_i_map_an_app",
    title: "How do I map an app to a language?",
    description: "Write markdown-mcp.json so a fenced code block mounts the app you want.",
  },
  {
    name: "why_is_my_codeblock_showing_its_source",
    title: "Why is my codeblock showing its source?",
    description: "Work out whether it is unmapped, unmounted, or a host that will not frame.",
  },
] as const;

export function registerSkill(server: McpServer): void {
  server.registerResource(
    "skill",
    SKILL_RESOURCE_URI,
    {
      title: "How to use this server",
      description: SKILL_DESCRIPTION,
      mimeType: "text/markdown",
    },
    async () => ({
      contents: [{ uri: SKILL_RESOURCE_URI, mimeType: "text/markdown", text: skillDocument() }],
    }),
  );

  for (const question of QUESTIONS) {
    server.registerPrompt(
      question.name,
      { title: question.title, description: question.description },
      async () => ({
        description: question.description,
        messages: [
          {
            role: "user" as const,
            content: { type: "text" as const, text: answerFor(question.name) },
          },
        ],
      }),
    );
  }
}

/**
 * What each question is answered with.
 *
 * Deliberately the same text the resource serves, cut to the question, rather than a second
 * account of the same facts. One source; the prompts are its shape-shifting.
 */
function answerFor(name: string): string {
  const sections = splitIntoSections(SKILL_BODY);
  switch (name) {
    case "how_do_i_map_an_app":
      return [
        sections["Reading the configuration"],
        sections["Mounting an app"],
      ]
        .filter((section) => section !== undefined)
        .join("\n");
    case "why_is_my_codeblock_showing_its_source":
      return [
        sections["Mounting an app"],
        sections["Choosing between apps"],
        `It is one of three things. **Nothing is mapped** — the card says so and names the file
to add. **Nothing has mounted** — it mounts when it scrolls into view, and a host may refuse to
frame an app, which degrades it to its source rather than failing. **The app failed** — the card
names the cause and the fix, and keeps the source on screen either way.`,
      ]
        .filter((section) => section !== undefined)
        .join("\n");
    default:
      return SKILL_BODY;
  }
}

/** The body cut at its `## ` headings, so a prompt can serve one part of it. */
function splitIntoSections(body: string): Record<string, string> {
  const sections: Record<string, string> = {};
  let heading = "";
  let collected: string[] = [];
  for (const line of body.split("\n")) {
    if (line.startsWith("## ")) {
      if (heading !== "") sections[heading] = collected.join("\n").trim();
      heading = line.slice(3).trim();
      collected = [];
      continue;
    }
    collected.push(line);
  }
  if (heading !== "") sections[heading] = collected.join("\n").trim();
  return sections;
}

export const SKILL_QUESTIONS = QUESTIONS.map((q) => ({ name: q.name, description: q.description }));
