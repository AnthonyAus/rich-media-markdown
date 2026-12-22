/**
 * The Skills extension, as the specification writes it: `io.modelcontextprotocol/skills`,
 * SEP-2640 (Final).
 *
 * A server declaring it MUST declare the resources capability *and* the extension in its
 * capabilities, MUST implement `skills/list` and `skills/get`, and serves the files themselves
 * through `resources/read`. Directory reading is optional and declared.
 *
 * The manifest is computed from the bytes that will actually be served, because a host verifies
 * each file's size and SHA-256 against it before use. A digest that does not match is not a
 * detail — it means the host refuses to load the skill at all.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import {
  CACHE_SCOPE,
  SKILLS_EXTENSION,
  SKILL_MD_URI,
  SKILL_ROOT,
  TTL_MS,
  frontmatterOf,
  skillEntry,
  skillFiles,
  type SkillEntry,
} from "../skill/files.js";

/**
 * The request shapes. The SDK matches a method by its schema, and these methods are ours rather
 * than the SDK's, so they are written here. Lenient on purpose: a client may send metadata we do
 * not read, and refusing it would be refusing the extension for a field we never look at.
 */
const SkillsListRequest = z.looseObject({
  method: z.literal("skills/list"),
  // Absent, which is what a real host sends when it has no cursor. A `null` params is not a legal
  // JSON-RPC request and is dropped before any schema sees it, so tolerating it here would only
  // imply we handle something we never get to.
  params: z.looseObject({ cursor: z.string().optional() }).optional(),
});

const SkillsGetRequest = z.looseObject({
  method: z.literal("skills/get"),
  params: z.looseObject({ uri: z.string().optional() }).nullish(),
});

/** What we declare in our capabilities. */
export function skillsExtensionDeclaration(): { directoryRead: true } {
  // Every directory in the served namespace is supported, which the specification requires when
  // directoryRead is true.
  return { directoryRead: true };
}

export function registerSkills(server: McpServer): void {
  const underlying = server.server;

  // Lenient schemas: these methods are ours, not the SDK's, and a client may send metadata the
  // specification does not require us to read.
  underlying.setRequestHandler(SkillsListRequest, () => ({
    resultType: "complete" as const,
    skills: [skillEntry()],
    ttlMs: TTL_MS,
    cacheScope: CACHE_SCOPE,
  }));

  underlying.setRequestHandler(SkillsGetRequest, (request) => {
    const params = (request.params ?? {}) as { uri?: string };
    {
      const entry = skillEntry();
      // An unknown URI is Invalid params and stops loading: a host that guessed its way to a
      // skill would be loading something nobody served.
      if (params.uri !== entry.uri) {
        throw new UnknownSkill(params.uri ?? "(no uri given)");
      }
      return {
        resultType: "complete" as const,
        skill: entry,
        ttlMs: TTL_MS,
        cacheScope: CACHE_SCOPE,
      };
    }
  });

  // The files themselves, through the primitive the extension reuses.
  for (const file of skillFiles()) {
    server.registerResource(
      `skill-${file.uri.slice(SKILL_ROOT.length + 1).replace(/[/.]/g, "-")}`,
      file.uri,
      { title: file.uri.endsWith("SKILL.md") ? "How to use this server" : file.uri.split("/").pop()!, mimeType: file.mimeType },
      async () => ({
        contents: [{ uri: file.uri, mimeType: file.mimeType, text: file.text }],
      }),
    );
  }
}

/**
 * An unknown URI is **Invalid params** (-32602), which the specification names, and which stops
 * loading. A host that guessed its way to a skill would be loading something nobody served.
 */
export class UnknownSkill extends McpError {
  constructor(readonly uri: string) {
    super(ErrorCode.InvalidParams, `No skill is served at ${uri}`);
    this.name = "UnknownSkill";
  }
}

/** Re-exported so a caller can build the capability declaration in one place. */
export { SKILLS_EXTENSION, SKILL_MD_URI, SKILL_ROOT };
export type { SkillEntry };
