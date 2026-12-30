import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { AppNav } from "@/components/shell/nav";
import { requireUser } from "@/lib/auth";
import { navItemsFor } from "@/lib/nav";

async function UserNav() {
  const user = await requireUser();
  return (
    <AppNav
      items={navItemsFor(user.role)}
      userName={user.fullName}
      roleLabel={user.role === "admin" ? "Admin" : "Salesperson"}
    />
  );
}

/** Holds the space while the user is read. */
function NavPlaceholder() {
  return (
    <div className="h-14 shrink-0 border-b border-line bg-surface md:h-dvh md:w-60 md:border-r md:border-b-0" />
  );
}

// Layouts do not rerun on every navigation, so each page checks the user too.
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      nav={
        <Suspense fallback={<NavPlaceholder />}>
          <UserNav />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}
