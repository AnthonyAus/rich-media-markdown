/**
 * What one tool accepts, and nothing else.
 *
 * A schema that quietly drops an argument it does not know answers somebody else's question with its
 * own result: `list_documents {"path": "decisions"}` used to be answered with the Space root, which
 * looked like a valid answer about a subdirectory. The call succeeded, said something plausible, and
 * was wrong — the worst shape a mistake can take, because it ends the search instead of continuing
 * it.
 *
 * So a stray argument is refused, by name, alongside the words that would have worked. The refusal
 * says two things a caller cannot infer from the failure alone: what arrived, and what belongs here.
 */

import { core, z } from "zod";

/** The arguments a tool declares, each with the schema that checks it. */
export type ToolArguments = Record<string, z.ZodTypeAny>;

/**
 * One tool's arguments, refusing anything beside them.
 *
 * The return type follows the shape handed in, so every handler keeps the types it had when the
 * schema was written out longhand — the refusal is added without making anyone's editor worse.
 */
export function accepts<S extends ToolArguments>(toolName: string, shape: S) {
  const taken = Object.keys(shape);
  const list = taken.length > 0 ? taken.join(", ") : "nothing";
  const base = z.looseObject(shape as never);
  return base.superRefine((value: unknown, ctx: z.RefinementCtx) => {
    if (value === null || typeof value !== "object") return;
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(shape, key)) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${toolName} takes ${list}; "${key}" is not one of them`,
        });
      }
    }
  }) as unknown as z.ZodObject<S, core.$loose>;
}
