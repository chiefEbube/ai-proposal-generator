import type { ReactNode } from "react";

/** Sticks to the top, so the page's primary action stays in view. */
export function PageHeader({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-10 -mx-4 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas px-4 py-3 md:-mx-8 md:px-8">
      <h1 className="text-xl font-semibold">{title}</h1>
      {action}
    </header>
  );
}
