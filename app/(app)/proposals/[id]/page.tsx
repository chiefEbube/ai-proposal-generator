import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IntakeForm } from "@/components/proposal/intake-form";
import { requireUser } from "@/lib/auth";
import { toInput } from "@/lib/intake";
import { getProposal } from "@/lib/proposals";

export const metadata: Metadata = { title: "Proposal · Koya Talent" };

export default async function ProposalPage({
  params,
}: PageProps<"/proposals/[id]">) {
  const user = await requireUser();
  const proposal = await getProposal((await params).id);
  if (!proposal) notFound();

  return (
    <IntakeForm
      // A different proposal must not inherit this one's typed values.
      key={proposal.id}
      id={proposal.id}
      version={proposal.version}
      status={proposal.status}
      values={toInput(proposal)}
      isAdmin={user.role === "admin"}
    />
  );
}
