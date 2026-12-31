import { SectionEditor } from "@/components/proposal/section-editor";
import { Card } from "@/components/ui/card";
import { contentSchema, gapsSchema } from "@/lib/proposal/content";
import { unquotedAmounts } from "@/lib/proposal/money";
import { allGaps, renderProposal, type Block } from "@/lib/proposal/template";
import type { Proposal } from "@/lib/proposals";

function BlockView({ block }: { block: Block }) {
  if (block.type === "subheading") {
    return <h4 className="font-semibold">{block.text}</h4>;
  }
  if (block.type === "list") {
    return (
      <ul className="list-disc pl-5">
        {block.items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    );
  }
  return <p className="whitespace-pre-line">{block.text}</p>;
}

export function ProposalPreview({ proposal }: { proposal: Proposal }) {
  if (proposal.content === null) return null;

  const content = contentSchema.safeParse(proposal.content);
  const gaps = gapsSchema.safeParse(proposal.gaps);
  if (!content.success || !gaps.success) {
    return (
      <Card role="alert" className="p-4 text-danger">
        The generated proposal could not be read. Generate it again.
      </Card>
    );
  }

  const document = renderProposal(proposal, content.data);
  const missing = allGaps(proposal, gaps.data);
  const unquoted = unquotedAmounts(
    Object.values(content.data).flat(),
    proposal.estimated_pricing,
  );

  return (
    <>
      {unquoted.length > 0 && (
        <Card role="alert" className="bg-danger-soft p-4 text-danger">
          Check these amounts. They are in the generated text but not in the
          estimated pricing: {unquoted.join(", ")}
        </Card>
      )}
      {missing.length > 0 && (
        <Card className="flex flex-col gap-2 p-4">
          <h2 className="font-medium">Gaps to fill</h2>
          <ul className="list-disc pl-5">
            {missing.map((gap, index) => (
              <li key={index}>
                <span className="font-medium">{gap.section}:</span>{" "}
                {gap.question}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <SectionEditor content={content.data} />
      <Card className="flex min-w-0 flex-col gap-4 p-4 wrap-anywhere">
        <h2 className="text-base font-semibold">{document.title}</h2>
        <div>
          <p>{document.preparedBy}</p>
          <p>{document.date}</p>
        </div>
        {document.sections.map((section) => (
          <section key={section.heading} className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">{section.heading}</h3>
            {section.blocks.map((block, index) => (
              <BlockView key={index} block={block} />
            ))}
          </section>
        ))}
      </Card>
    </>
  );
}
