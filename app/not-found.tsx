import Link from "next/link";
import { StateCard } from "@/components/state-card";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <StateCard
        title="Page not found"
        action={
          <Link href="/proposals" className={buttonVariants()}>
            Go to proposals
          </Link>
        }
      >
        This page does not exist, or you do not have access to it.
      </StateCard>
    </main>
  );
}
