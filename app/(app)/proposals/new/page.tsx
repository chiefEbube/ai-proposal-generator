import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { StateCard } from "@/components/ui/state";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "New proposal · Koya Talent" };

export default async function NewProposalPage() {
  await requireUser();
  return (
    <>
      <PageHeader title="New proposal" />
      <StateCard
        title="The intake form is not built yet"
        action={
          <ButtonLink href="/proposals" variant="secondary">
            Back to proposals
          </ButtonLink>
        }
      >
        It arrives in the next step. Nothing can be created here yet.
      </StateCard>
    </>
  );
}
