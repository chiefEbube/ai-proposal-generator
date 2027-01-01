import { Card, CardContent } from "@/components/ui/card";
import type { Block, ProposalDocument } from "@/lib/proposal/template";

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

export function ProposalPreview({ document }: { document: ProposalDocument }) {
  return (
    <Card className="min-w-0 wrap-anywhere">
      <CardContent className="flex flex-col gap-4">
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
      </CardContent>
    </Card>
  );
}
