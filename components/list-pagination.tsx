"use client";

import { useListNavigation } from "@/components/list-navigation";
import { buttonVariants } from "@/components/ui/button";

export function ListPagination({
  pathname,
  page,
  hasNextPage,
  params,
}: {
  pathname: "/proposals" | "/approvals";
  page: number;
  hasNextPage: boolean;
  params: Record<string, string | undefined>;
}) {
  const { navigate, pending } = useListNavigation();
  if (page === 1 && !hasNextPage) return null;

  function href(nextPage: number) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value) query.set(key, value);
    }
    if (nextPage > 1) query.set("page", String(nextPage));
    const suffix = query.toString();
    return suffix ? `${pathname}?${suffix}` : pathname;
  }

  return (
    <nav aria-label="List pagination" className="flex items-center justify-between gap-3">
      {page > 1 ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => navigate(href(page - 1))}
          className={buttonVariants({ variant: "outline" })}
        >
          Previous
        </button>
      ) : <span />}
      <p className="text-sm text-muted-foreground">Page {page}</p>
      {hasNextPage ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => navigate(href(page + 1))}
          className={buttonVariants({ variant: "outline" })}
        >
          Next
        </button>
      ) : <span />}
    </nav>
  );
}
