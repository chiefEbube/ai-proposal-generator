import type { Role } from "@/lib/auth";

export type NavItem = { href: "/proposals" | "/approvals" | "/log"; label: string };

/** What the role is shown. Pages still enforce access themselves. */
export function navItemsFor(role: Role): NavItem[] {
  if (role === "admin") {
    return [
      { href: "/approvals", label: "Approvals" },
      { href: "/log", label: "Log" },
    ];
  }
  const items: NavItem[] = [{ href: "/proposals", label: "Proposals" }];
  items.push({ href: "/log", label: "Log" });
  return items;
}
