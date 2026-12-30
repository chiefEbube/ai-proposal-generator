"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import type { NavItem } from "@/lib/nav";
import { SignOutButton } from "./sign-out-button";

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
                "flex min-h-10 items-center rounded-control px-3 font-medium",
                current
                  ? "bg-accent-soft text-accent"
                  : "text-muted hover:bg-accent-soft hover:text-ink",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto flex flex-col gap-3 border-t border-line pt-4">
        <div className="wrap-anywhere">
          <p className="font-medium">{userName}</p>
          <p className="text-muted">{roleLabel}</p>
        </div>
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
  const open = openAt === pathname;
  const close = () => setOpenAt(null);

  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r border-line bg-surface p-4 md:flex">
        <p className="px-3 text-base font-semibold">{APP_NAME}</p>
        <Menu {...props} />
      </aside>

      <div
        className="border-b border-line bg-surface md:hidden"
        onKeyDown={(event) => event.key === "Escape" && close()}
      >
        <div className="flex min-h-14 items-center justify-between gap-3 px-4">
          <p className="text-base font-semibold">{APP_NAME}</p>
          <Button
            variant="secondary"
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpenAt(open ? null : pathname)}
          >
            {open ? "Close" : "Menu"}
          </Button>
        </div>
        <div
          id="mobile-menu"
          hidden={!open}
          className={cn("flex-col gap-4 px-4 pb-4", open && "flex")}
        >
          <Menu {...props} onNavigate={close} />
        </div>
      </div>
    </>
  );
}
