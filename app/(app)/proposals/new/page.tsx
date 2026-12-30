import type { Metadata } from "next";
import { IntakeForm } from "@/components/proposal/intake-form";
import { requireUser } from "@/lib/auth";
import { toInput } from "@/lib/intake";

export const metadata: Metadata = { title: "New proposal · Koya Talent" };

export default async function NewProposalPage() {
  const user = await requireUser();
  return (
    <IntakeForm
      id={null}
      version={0}
      status="draft"
      values={toInput({ salesperson_name: user.fullName })}
      isAdmin={user.role === "admin"}
    />
  );
}
