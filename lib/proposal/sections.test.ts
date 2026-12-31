import { describe, expect, it } from "vitest";
import { mergeGaps, mergeSection, toDraft, validateDraft } from "./sections";

const content = {
  needs_summary: "Needs",
  goals_phrase: "grow",
  project_scope: "Scope",
  recommended_approach: "Approach",
  deliverables: ["One"],
};

describe("sections", () => {
  it("merges only the section's own keys", () => {
    expect(
      mergeSection(content, "project_scope", {
        project_scope: "New",
        deliverables: ["Injected"],
      }),
    ).toEqual({ ...content, project_scope: "New" });
  });

  it("replaces only the section's gaps, matching the name loosely", () => {
    const gaps = [
      { section: "project scope ", question: "Old" },
      { section: "Other", question: "Kept" },
    ];
    expect(mergeGaps(gaps, "project_scope", ["New"])).toEqual([
      { section: "Other", question: "Kept" },
      { section: "Project Scope", question: "New" },
    ]);
  });

  it("round-trips the deliverables as one per line", () => {
    const draft = toDraft({ ...content, deliverables: ["A", "B\nC"] }, "deliverables");
    expect(draft).toEqual({ deliverables: "A\nB C" });
    expect(validateDraft("deliverables", draft as Record<string, string>)).toEqual({
      ok: true,
      value: { deliverables: ["A", "B C"] },
    });
  });

  it("names the field that is empty", () => {
    expect(
      validateDraft("introduction", { needs_summary: "Needs", goals_phrase: " " }),
    ).toEqual({ ok: false, errors: { goals_phrase: "Enter some text." } });
  });
});
