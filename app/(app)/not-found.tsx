import { ButtonLink } from "@/components/ui/button";
import { StateCard } from "@/components/ui/state";

export default function NotFound() {
  return (
    <div className="pt-4">
      <StateCard
        title="Page not found"
        action={<ButtonLink href="/proposals">Go to proposals</ButtonLink>}
      >
        This page does not exist, or you do not have access to it.
      </StateCard>
    </div>
  );
}
