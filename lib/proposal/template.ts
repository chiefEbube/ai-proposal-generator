// The fixed wording of docs/proposal-template.md. template.test.ts checks that
// the two have not drifted apart.
import type { IntakeValues } from "@/lib/intake";
import type { Gap, ProposalContent } from "@/lib/proposal/content";

export const TO_BE_CONFIRMED = "[To be confirmed]";

export type Block =
  | { type: "paragraph"; text: string }
  | { type: "subheading"; text: string }
  | { type: "list"; items: string[] };

export type ProposalDocument = {
  title: string;
  preparedBy: string;
  date: string;
  sections: { heading: string; blocks: Block[] }[];
};

const p = (text: string): Block => ({ type: "paragraph", text });
const h = (text: string): Block => ({ type: "subheading", text });
export const or = (value: string | null) => value?.trim() || TO_BE_CONFIRMED;

const pricingAmount = String.raw`[0-9][0-9,]*(?:\.[0-9]+)?(?:\s?(?:k|m|bn)|\s(?:thousand|million|billion))?`;
const nairaMarker = String.raw`(?:₦|(?<![a-z])NGN|(?<![a-z])N(?=\s*\d)|naira)`;
const otherCurrency = String.raw`(?:USD|GBP|EUR|dollars?|pounds?|euros?)`;
const timeOrRate = String.raw`(?:\s*%|\s*(?:days?|weeks?|months?|years?|installments?|payments?|phases?|milestones?)\b)`;

/** Prices in this proposal are always shown in naira. */
export function formatPricing(value: string | null) {
  if (!value) return TO_BE_CONFIRMED;
  return value
    .replace(new RegExp(`${nairaMarker}\\s*(${pricingAmount})`, "gi"), "₦$1")
    .replace(new RegExp(`(${pricingAmount})\\s*${nairaMarker}`, "gi"), "₦$1")
    .replace(
      new RegExp(`(?<![\\p{L}\\d₦$£€])(${pricingAmount})(?![\\p{L}\\d]|${timeOrRate})`, "giu"),
      (match, _amount: string, offset: number, source: string) => {
        const before = source.slice(0, offset);
        const after = source.slice(offset + match.length);
        if (new RegExp(`(?:[\\$£€]|${otherCurrency})\\s*$`, "i").test(before)) return match;
        if (new RegExp(`^\\s*(?:[$£€]|${otherCurrency}\\b)`, "i").test(after)) return match;
        return `₦${match}`;
      },
    );
}

export function longDate(value: string | null) {
  if (!value) return TO_BE_CONFIRMED;
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export function renderProposal(
  values: IntakeValues,
  content: ProposalContent,
): ProposalDocument {
  const client = or(values.client_name);
  const salesperson = or(values.salesperson_name);
  // The template supplies the full stop.
  const goals = content.goals_phrase.replace(/[\s.]+$/, "");

  return {
    title: `Proposal for ${client}`,
    preparedBy: `Prepared by ${salesperson}`,
    date: `Date: ${longDate(values.date_of_call)}`,
    sections: [
      {
        heading: "1. Introduction",
        blocks: [
          p(`Thank you for taking the time to speak with us. Based on our recent conversation, we have put together this customized proposal to help ${or(values.company_name)} address the following needs:`),
          p(content.needs_summary),
          p(`We are excited about the opportunity to support you and believe this solution will help ${goals}.`),
        ],
      },
      {
        heading: "2. Proposed Solution",
        blocks: [
          p(`Here is a high-level overview of what we are proposing for ${client}.`),
          h("Project Scope"),
          p(content.project_scope),
          h("Recommended Approach"),
          p(content.recommended_approach),
          p("This approach has been designed to create impact while staying practical for your current systems, team capacity, and goals."),
        ],
      },
      {
        heading: "3. Deliverables",
        blocks: [
          p("You can expect the following key deliverables:"),
          { type: "list", items: content.deliverables },
        ],
      },
      {
        heading: "4. Timeline",
        blocks: [
          p("We estimate this project can be completed within:"),
          p(or(values.proposed_timeline)),
          p("This includes implementation, testing, and feedback iteration."),
        ],
      },
      {
        heading: "5. Pricing",
        blocks: [
          p("The estimated cost for this engagement is:"),
          p(formatPricing(values.estimated_pricing)),
          p("If your needs change during the project, we will work with you to adjust the scope and pricing."),
        ],
      },
      {
        heading: "6. Next Steps",
        blocks: [
          p("If you are happy with this proposal, we will send over an agreement to formalize the engagement and start the project. You can reach us with any questions."),
          p("Looking forward to working together."),
          p("Warm regards,"),
          p(salesperson),
          p("Koya Talent"),
        ],
      },
    ],
  };
}

/** Every piece of text the client will read. */
export function documentTexts(document: ProposalDocument): string[] {
  return [
    document.title,
    document.preparedBy,
    document.date,
    ...document.sections.flatMap((section) =>
      section.blocks.flatMap((block) =>
        block.type === "list" ? block.items : [block.text],
      ),
    ),
  ];
}

export const hasUnconfirmed = (document: ProposalDocument) =>
  documentTexts(document).some((text) => text.includes(TO_BE_CONFIRMED));

/** Claude's gaps, plus the two that code knows about itself. */
export function allGaps(values: IntakeValues, gaps: Gap[]): Gap[] {
  const own: Gap[] = [];
  if (!values.proposed_timeline?.trim()) {
    own.push({ section: "Timeline", question: "What timeline should the proposal state?" });
  }
  if (!values.estimated_pricing?.trim()) {
    own.push({ section: "Pricing", question: "What price should the proposal quote?" });
  }
  return [...gaps, ...own];
}
