// The four editable parts of the content. Used by the browser and the server.
import {
  contentSchema,
  gapsSchema,
  sectionLabels,
  type Gap,
  type ProposalContent,
} from "@/lib/proposal/content";
import { TO_BE_CONFIRMED } from "@/lib/proposal/template";

export type SectionKey = keyof typeof sectionLabels;
export type ContentKey = keyof ProposalContent;
/** What the editor holds: one string per content key. */
export type Draft = Partial<Record<ContentKey, string>>;
export type DraftErrors = Partial<Record<ContentKey, string>>;

export const sectionKeys = Object.keys(sectionLabels) as SectionKey[];

export const sections: Record<
  SectionKey,
  { label: string; fields: { key: ContentKey; label: string }[] }
> = {
  introduction: {
    label: sectionLabels.introduction,
    fields: [
      { key: "needs_summary", label: "Needs summary" },
      { key: "goals_phrase", label: "This solution will help…" },
    ],
  },
  project_scope: {
    label: sectionLabels.project_scope,
    fields: [{ key: "project_scope", label: "Project scope text" }],
  },
  recommended_approach: {
    label: sectionLabels.recommended_approach,
    fields: [{ key: "recommended_approach", label: "Recommended approach text" }],
  },
  deliverables: {
    label: sectionLabels.deliverables,
    fields: [{ key: "deliverables", label: "Deliverables, one per line" }],
  },
};

/** The content schema cut down to one section's keys. Other keys are dropped. */
function sectionSchema(section: SectionKey) {
  return contentSchema.pick(
    Object.fromEntries(sections[section].fields.map(({ key }) => [key, true])) as {
      [Key in ContentKey]?: true;
    },
  );
}

/** What Claude must return when it rewrites one section. */
export function regenerationSchema(section: SectionKey) {
  return sectionSchema(section).extend({
    gaps: gapsSchema.element.pick({ question: true }).array().max(50),
  });
}

/** Replaces one section's keys. Every other key is carried over as it was. */
export function mergeSection<Content extends object>(
  content: Content,
  section: SectionKey,
  patch: unknown,
): Content {
  return { ...content, ...sectionSchema(section).parse(patch) };
}

/** Replaces one section's gaps with new questions. */
export function mergeGaps(
  gaps: Gap[],
  section: SectionKey,
  questions: string[],
): Gap[] {
  const { label } = sections[section];
  const others = gaps.filter(
    (gap) => gap.section.trim().toLowerCase() !== label.toLowerCase(),
  );
  return [
    ...others,
    ...questions.map((question) => ({ section: label, question })),
  ].slice(0, 50);
}

export function toDraft(content: ProposalContent, section: SectionKey): Draft {
  return Object.fromEntries(
    sections[section].fields.map(({ key }) => {
      const value = content[key];
      return [
        key,
        Array.isArray(value)
          ? value.map((item) => item.replace(/\s*\n\s*/g, " ")).join("\n")
          : value,
      ];
    }),
  );
}

export const sameDraft = (a: Draft, b: Draft, section: SectionKey) =>
  sections[section].fields.every(({ key }) => a[key] === b[key]);

export const needsConfirming = (draft: Draft) =>
  Object.values(draft).some((value) => value.includes(TO_BE_CONFIRMED));

export function validateDraft(
  section: SectionKey,
  draft: Record<string, string>,
):
  | { ok: true; value: Partial<ProposalContent> }
  | { ok: false; errors: DraftErrors } {
  const input = Object.fromEntries(
    sections[section].fields.map(({ key }) => {
      // Browsers submit CRLF line breaks, and Postgres rejects NUL characters.
      const value = (draft[key] ?? "").replace(/\r\n?/g, "\n").replaceAll("\0", "");
      return [
        key,
        key === "deliverables"
          ? value.split("\n").map((line) => line.trim()).filter(Boolean)
          : value,
      ];
    }),
  );
  const result = sectionSchema(section).safeParse(input);
  if (result.success) return { ok: true, value: result.data };

  const errors: DraftErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as ContentKey;
    errors[key] ??=
      key !== "deliverables"
        ? issue.code === "too_big"
          ? "Keep this under 10,000 characters."
          : "Enter some text."
        : issue.code !== "too_big"
          ? "Add at least one deliverable."
          : "Use at most 50 lines of up to 10,000 characters each.";
  }
  return { ok: false, errors };
}
