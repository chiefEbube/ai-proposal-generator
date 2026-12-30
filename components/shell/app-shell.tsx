import type { ReactNode } from "react";

export function AppShell({
  nav,
  children,
}: {
  nav: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {nav}
      <main className="flex min-w-0 flex-1 flex-col px-4 pb-8 md:px-8">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
          {children}
        </div>
      </main>
    </div>
  );
}
