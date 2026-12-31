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

/** The four parts Claude writes, as they are named in gaps and on screen. */
export const sectionLabels = {
  introduction: "Introduction",
  project_scope: "Project Scope",
  recommended_approach: "Recommended Approach",
  deliverables: "Deliverables",
} as const;

/** The structured output Claude must return. */
export const generationSchema = contentSchema.extend({
  gaps: z
    .array(
      // Limited to the four names, so a section's gaps can be replaced later.
      z.object({ section: z.enum(Object.values(sectionLabels)), question: text }),
    )
    .max(50),
});

export type ProposalContent = z.infer<typeof contentSchema>;
export type Gap = z.infer<typeof gapsSchema>[number];
