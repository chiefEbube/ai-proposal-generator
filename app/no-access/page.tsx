import { SignOutButton } from "@/components/shell/sign-out-button";
import { StateCard } from "@/components/state-card";

export default function NoAccessPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <StateCard title="No access yet" action={<SignOutButton />}>
        Your account has not been given a role. Ask an admin, then sign in again.
      </StateCard>
    </main>
  );
}
