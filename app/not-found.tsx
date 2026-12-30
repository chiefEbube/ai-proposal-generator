import { ButtonLink } from "@/components/ui/button";
import { StateCard } from "@/components/ui/state";

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <StateCard
        title="Page not found"
        action={<ButtonLink href="/proposals">Go to proposals</ButtonLink>}
      >
        This page does not exist, or you do not have access to it.
      </StateCard>
    </main>
  );
}
