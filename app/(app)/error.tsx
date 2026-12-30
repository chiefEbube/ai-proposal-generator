"use client";

import { ErrorState } from "@/components/error-state";

export default function Error(props: { error: unknown; retry: () => void }) {
  return (
    <div className="pt-4">
      <ErrorState {...props} />
    </div>
  );
}
