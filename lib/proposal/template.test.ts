import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toInput, validateIntake, type IntakeInput } from "@/lib/intake";
import { allGaps, renderProposal, type ProposalDocument } from "./template";

function values(input: Partial<IntakeInput>) {
  const result = validateIntake({ ...toInput({}), ...input });
  if (!result.ok) throw new Error("bad fixture");
  return result.values;
}

const content = {
  needs_summary: "NEEDS",
  goals_phrase: "GOALS.",
  project_scope: "SCOPE",
  recommended_approach: "APPROACH",
  deliverables: ["ONE", "TWO"],
};

const markdown = ({ title, preparedBy, date, sections }: ProposalDocument) =>
  [
    `# ${title}`,
    preparedBy,
    date,
    ...sections.flatMap(({ heading, blocks }) => [
      `## ${heading}`,
      ...blocks.map((block) =>
        block.type === "list"
          ? block.items.map((item) => `- ${item}`).join("\n")
          : block.type === "subheading"
            ? `### ${block.text}`
            : block.text,
      ),
    ]),
  ].join("\n\n");

describe("renderProposal", () => {
  it("matches docs/proposal-template.md with the placeholders filled", () => {
    const file = readFileSync("docs/proposal-template.md", "utf8").replace(/\r/g, "");
    const filled: Record<string, string> = {
      client_name: "Ada",
      company_name: "Acme",
      salesperson_name: "Sam",
      date_of_call: "5 March 2026",
      client_needs_summary: "NEEDS",
      goals_and_objectives: "GOALS",
      project_scope: "SCOPE",
      recommended_approach: "APPROACH",
      deliverables: "- ONE\n- TWO",
      proposed_timeline: "Six weeks",
      estimated_pricing: "₦500,000",
    };
    const expected = file
      .slice(file.indexOf("# Proposal for {{"))
      .replace(/\{\{(\w+)\}\}/g, (_match, key) => filled[key])
      .trim();

    const document = renderProposal(
      values({
        client_name: "Ada",
        company_name: "Acme",
        salesperson_name: "Sam",
        date_of_call: "2026-03-05",
        proposed_timeline: "Six weeks",
        estimated_pricing: "₦500,000",
      }),
      content,
    );
    expect(markdown(document)).toBe(expected);
    expect(document.sections).toHaveLength(6);
  });

  it("marks an empty timeline and pricing", () => {
    const [, , , timeline, pricing] = renderProposal(values({}), content).sections;
    for (const section of [timeline, pricing]) {
      expect(section.blocks).toContainEqual({
        type: "paragraph",
        text: "[To be confirmed]",
      });
    }
    expect(allGaps(values({}), []).map((gap) => gap.section)).toEqual([
      "Timeline",
      "Pricing",
    ]);
  });
});
