"use client";

import { useState, type FormEvent } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useListNavigation } from "@/components/list-navigation";
import {
  parseProposalStatus,
  proposalListFilterStatuses,
  proposalStatuses,
  type ProposalDateOrder,
} from "@/lib/proposal-status";
import { MAX_SEARCH_LENGTH } from "@/lib/search";

export function ListSearch({
  status,
  sort,
  search,
}: {
  status?: ReturnType<typeof parseProposalStatus>;
  sort: ProposalDateOrder;
  search: string;
}) {
  const [term, setTerm] = useState(search);
  const { navigate, pending } = useListNavigation();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    const trimmed = term.trim();
    if (trimmed) query.set("q", trimmed);
    if (status) query.set("status", status);
    query.set("sort", sort);
    navigate(`/proposals?${query.toString()}`);
  }

  return (
    <form onSubmit={submit} role="search" className="flex min-w-48 flex-1 items-end gap-2">
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium">
        Search client or company
        <Input
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          disabled={pending}
          maxLength={MAX_SEARCH_LENGTH}
          placeholder="Search client or company"
        />
      </label>
      <Button type="submit" variant="outline" disabled={pending}>Search</Button>
    </form>
  );
}

export function ClearListFilters() {
  const { navigate, pending } = useListNavigation();
  return (
    <Button type="button" variant="outline" disabled={pending} onClick={() => navigate("/proposals")}>
      Clear filters
    </Button>
  );
}

export function ListFilters({
  pathname,
  sort,
  status,
  search = "",
}: {
  pathname: "/proposals" | "/approvals";
  sort: ProposalDateOrder;
  status?: ReturnType<typeof parseProposalStatus>;
  search?: string;
}) {
  const { navigate, pending } = useListNavigation();

  function update(next: { sort?: ProposalDateOrder; status?: string }) {
    const query = new URLSearchParams();
    if (search) query.set("q", search);
    const nextStatus = next.status === undefined
      ? status
      : parseProposalStatus(next.status);
    if (nextStatus) query.set("status", nextStatus);
    query.set("sort", next.sort ?? sort);
    // Filters start a fresh result set, so the current page is omitted.
    navigate(`${pathname}?${query.toString()}`);
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      {pathname === "/proposals" && (
        <label className="flex min-w-40 flex-col gap-1 text-sm font-medium">
          Status
          <NativeSelect
            value={status ?? ""}
            aria-label="Filter proposals by status"
            disabled={pending}
            onChange={(event) => update({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {proposalListFilterStatuses.map((value) => (
              <option key={value} value={value}>{proposalStatuses[value].label}</option>
            ))}
          </NativeSelect>
        </label>
      )}
      <label className="flex min-w-36 flex-col gap-1 text-sm font-medium">
        Updated date
        <NativeSelect
          value={sort}
          aria-label="Sort by updated date"
          disabled={pending}
          onChange={(event) => update({ sort: event.target.value as ProposalDateOrder })}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </NativeSelect>
      </label>
    </div>
  );
}
