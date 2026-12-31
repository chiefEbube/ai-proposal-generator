// What Claude writes (PLAN.md section 6). Everything else is rendered by code.
import { z } from "zod";

const text = z.string().trim().min(1).max(10_000);

export const contentSchema = z.object({
  needs_summary: text,
  goals_phrase: text,
  project_scope: text,
  recommended_approach: text,
  deliverables: z.array(text).min(1).max(50),
});

export const gapsSchema = z
  .array(z.object({ section: text, question: text }))
  .max(50);

/** The structured output Claude must return. */
export const generationSchema = contentSchema.extend({ gaps: gapsSchema });

export type ProposalContent = z.infer<typeof contentSchema>;
export type Gap = z.infer<typeof gapsSchema>[number];
