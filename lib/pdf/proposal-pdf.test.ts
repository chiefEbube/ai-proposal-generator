import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { toInput, validateIntake } from "@/lib/intake";
import { renderProposal } from "@/lib/proposal/template";
import { renderProposalPdf, UnsupportedCharactersError } from "./proposal-pdf";

const sentence = "We will map the current process and agree what to change first. ";
const url = `https://example.com/${"a".repeat(300)}`;
const content = {
  needs_summary: sentence.repeat(20),
  goals_phrase: "reply to customers sooner",
  project_scope: sentence.repeat(60),
  recommended_approach: `${sentence.repeat(30)}\n\nSee ${url}`,
  deliverables: [
    ...Array.from({ length: 45 }, (_, i) => `Deliverable ${i + 1}: ${sentence}`),
    `Deliverable 46: ${sentence.repeat(70)}`,
    "Final deliverable marker",
  ],
};

function proposal(input: Record<string, string> = {}, overrides = {}) {
  const result = validateIntake(
    toInput({
      client_name: "Adaeze Okafor",
      company_name: "Lagos Foods",
      salesperson_name: "Tunde Bello",
      date_of_call: "2026-12-30",
      ...input,
    }),
  );
  if (!result.ok) throw new Error("bad fixture");
  return renderProposal(result.values, { ...content, ...overrides });
}

const details = {
  client: "Adaeze Okafor",
  company: "Lagos Foods",
  preparedBy: "Tunde Bello",
  callDate: "30 December 2026",
  reference: "KT-2027-3F9A2C v2",
  issued: "15 January 2027",
  validUntil: "14 February 2027",
};

async function pages(input: Parameters<typeof renderProposalPdf>[0]) {
  const pdf = await renderProposalPdf(input, details);
  const document = await getDocumentProxy(new Uint8Array(pdf));
  const { text } = await extractText(document, { mergePages: false });
  return text;
}
const flat = (text: string[]) => text.join(" ").replace(/\s+/g, " ");

describe("renderProposalPdf", () => {
  it("lays a long proposal over numbered pages without losing text", async () => {
    const found = await pages(proposal({ estimated_pricing: "₦2,500,000" }));
    expect(found.length).toBeGreaterThan(2);
    found.forEach((page, i) =>
      expect(page).toContain(`Page ${i + 1} of ${found.length}`),
    );
    const all = flat(found);
    // The reference is on every page, the dates on the first.
    found.forEach((page) => expect(page).toContain(details.reference));
    expect(found[0]).toContain("Valid until");
    expect(found[0]).toContain(details.validUntil);
    expect(all).toContain("₦2,500,000");
    expect(all).toContain("Deliverable 45:");
    expect(all).toContain("Final deliverable marker");
    // No ligatures, or "first" would copy and search as something else.
    expect(all).toContain("change first");
    // A long address breaks over lines with nothing added to it.
    expect(found.join("").replace(/\s/g, "")).toContain(url);
    // The price stays with its heading.
    const pricing = found.find((page) => page.includes("5. Pricing"))!;
    expect(pricing).toContain("₦2,500,000");
    // The sign-off is kept on one page.
    const last = found.find((page) => page.includes("Warm regards,"))!;
    expect(last).toContain("Looking forward to working together.");
    expect(last).toContain("Koya Talent");
  }, 30_000);

  it.each(["$4,000", "£3,200 per month", "€5.000", "GH₵12,000", "KES 90,000"])(
    "prints a price of %s as typed",
    async (price) => {
      const found = await pages(
        proposal({ estimated_pricing: price }, { deliverables: ["One"] }),
      );
      expect(flat(found)).toContain(price);
    },
  );

  it("says what is still to be confirmed", async () => {
    const found = await pages(proposal());
    expect(flat(found)).toContain("[To be confirmed]");
  }, 30_000);

  it("refuses characters the font cannot display, naming them", async () => {
    const result = renderProposalPdf(
      proposal({}, { project_scope: "Launch 🎉 in 東京" }),
      details,
    );
    await expect(result).rejects.toThrow(UnsupportedCharactersError);
    await expect(result).rejects.toThrow("🎉 東 京");
  });
});
