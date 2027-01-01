"use client";

import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { NavItem } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { SignOutButton } from "./sign-out-button";
import { ThemeToggle } from "./theme-toggle";

type Props = { items: NavItem[]; userName: string; roleLabel: string };

const APP_NAME = "Koya Talent";

function Menu({
  items,
  userName,
  roleLabel,
  onNavigate,
}: Props & { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <>
      <nav aria-label="Main" className="flex flex-col gap-1">
        {items.map((item) => {
          const current = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex min-h-10 items-center rounded-lg px-3 font-medium",
                current
                  ? "bg-accent text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto flex flex-col gap-3 border-t pt-4">
        <div className="wrap-anywhere">
          <p className="font-medium">{userName}</p>
          <p className="text-muted-foreground">{roleLabel}</p>
        </div>
        <ThemeToggle />
        <SignOutButton />
      </div>
    </>
  );
}

/** A sidebar on desktop; a top bar with a menu on a phone. */
export function AppNav(props: Props) {
  const pathname = usePathname();
  // Remembering where it was opened closes the menu on any navigation.
  const [openAt, setOpenAt] = useState<string | null>(null);

  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r bg-card p-4 md:flex">
        <p className="px-3 text-base font-semibold">{APP_NAME}</p>
        <Menu {...props} />
      </aside>

      <div className="flex min-h-14 items-center justify-between gap-3 border-b bg-card px-4 md:hidden">
        <p className="text-base font-semibold">{APP_NAME}</p>
        <Sheet
          open={openAt === pathname}
          onOpenChange={(open) => setOpenAt(open ? pathname : null)}
        >
          <SheetTrigger render={<Button variant="outline" />}>
            <MenuIcon data-icon="inline-start" aria-hidden />
            Menu
          </SheetTrigger>
          <SheetContent className="overflow-y-auto">
            <SheetHeader>
              <SheetTitle>{APP_NAME}</SheetTitle>
            </SheetHeader>
            <div className="flex flex-1 flex-col gap-4 px-4 pb-4">
              <Menu {...props} onNavigate={() => setOpenAt(null)} />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
