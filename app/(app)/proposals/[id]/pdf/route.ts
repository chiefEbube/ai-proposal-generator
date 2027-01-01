import { requireUser } from "@/lib/auth";
import { proposalDetails } from "@/lib/pdf/details";
import { renderProposalPdf, UnsupportedCharactersError } from "@/lib/pdf/proposal-pdf";
import { isEditable } from "@/lib/proposal-status";
import { contentSchema } from "@/lib/proposal/content";
import { renderProposal } from "@/lib/proposal/template";
import { getProposal } from "@/lib/proposals";

/** The preview opens in its own tab, so a failure is a sentence to read. */
function refuse(status: number, message: string) {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}

/** A plain name for old clients, and the real one encoded (RFC 6266). */
function disposition(company: string | null) {
  const name = `Proposal for ${company?.trim() || "client"}.pdf`;
  const plain = name.replace(/[^\w .-]/g, "_");
  const encoded = encodeURIComponent(name.toWellFormed()).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `inline; filename="${plain}"; filename*=UTF-8''${encoded}`;
}

/** A preview of the saved proposal. Nothing is stored. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/proposals/[id]/pdf">,
) {
  const { id } = await params;
  await requireUser();

  try {
    // Read as the signed-in user, so row level security applies.
    const proposal = await getProposal(id);
    if (!proposal) return refuse(404, "This proposal was not found.");
    if (!isEditable(proposal.status)) {
      return refuse(409, "A preview is only available before approval.");
    }
    if (proposal.content === null) {
      return refuse(409, "Generate the proposal before previewing it.");
    }
    const content = contentSchema.safeParse(proposal.content);
    if (!content.success) {
      console.error(`PDF preview: unreadable content in proposal ${id}`);
      return refuse(422, "The generated proposal could not be read. Generate it again.");
    }

    const pdf = await renderProposalPdf(
      renderProposal(proposal, content.data),
      proposalDetails(proposal),
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": disposition(proposal.company_name),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error(`PDF preview failed for proposal ${id}:`, error);
    if (error instanceof UnsupportedCharactersError) {
      return refuse(
        422,
        `The PDF was not created. ${error.message}. Remove these characters from the proposal and try again.`,
      );
    }
    return refuse(500, "The PDF could not be created. Try again.");
  }
}
