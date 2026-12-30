import type { Role } from "@/lib/auth";

export type NavItem = { href: "/proposals" | "/approvals"; label: string };

/** What the role is shown. Pages still enforce access themselves. */
export function navItemsFor(role: Role): NavItem[] {
  const items: NavItem[] = [{ href: "/proposals", label: "Proposals" }];
  if (role === "admin") items.push({ href: "/approvals", label: "Approvals" });
  return items;
}
