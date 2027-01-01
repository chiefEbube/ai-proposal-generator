import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { AppNav } from "@/components/shell/nav";
import { ThemeSync } from "@/components/shell/theme-sync";
import { NavSkeleton } from "@/components/skeletons";
import { requireUser } from "@/lib/auth";
import { navItemsFor } from "@/lib/nav";
import { getTheme } from "@/lib/theme";

async function UserNav() {
  const user = await requireUser();
  const theme = await getTheme(user.id);
  return (
    <>
      <ThemeSync theme={theme} />
      <AppNav
        items={navItemsFor(user.role)}
        userName={user.fullName}
        roleLabel={user.role === "admin" ? "Admin" : "Salesperson"}
      />
    </>
  );
}

// Layouts do not rerun on every navigation, so each page checks the user too.
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      nav={
        <Suspense fallback={<NavSkeleton />}>
          <UserNav />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}
