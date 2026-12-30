"use client";

import { ErrorState } from "@/components/error-state";

// Also catches failures in the signed-in layout, which its own error.tsx cannot.
export default function Error(props: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <ErrorState {...props} />
    </main>
  );
}
