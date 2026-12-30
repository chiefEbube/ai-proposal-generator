import type { ReactNode } from "react";
import { Card } from "./card";

/** Empty, not found and error states. */
export function StateCard({
  title,
  children,
  action,
  alert,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  alert?: boolean;
}) {
  return (
    <Card
      role={alert ? "alert" : undefined}
      className="flex flex-col items-center gap-3 px-4 py-10 text-center"
    >
      <h2 className="text-base font-semibold">{title}</h2>
      {children && <p className="max-w-md text-muted">{children}</p>}
      {action}
    </Card>
  );
}

export function ListSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">Loading…</span>
      {[0, 1, 2].map((row) => (
        <Card key={row} className="h-16 motion-safe:animate-pulse" />
      ))}
    </div>
  );
}
