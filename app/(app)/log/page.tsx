import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { LogList } from "@/components/log-list";
import { InputField, SelectField } from "@/components/form-fields";
import { PageHeader } from "@/components/page-header";
import { LogSkeleton } from "@/components/skeletons";
import { StateCard } from "@/components/state-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { logEvents } from "@/lib/log/entries";
import { filterQuery, parseLogFilters, type LogFilters } from "@/lib/log/filters";
import { listLog } from "@/lib/log/query";
import { proposalStatuses } from "@/lib/proposal-status";
import { MAX_SEARCH_LENGTH } from "@/lib/search";

export const metadata: Metadata = { title: "Log · Koya Talent" };

export default function LogPage({ searchParams }: PageProps<"/log">) {
  return (
    <>
      <PageHeader title="Log" />
      <Suspense fallback={<LogSkeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function Filters({ filters }: { filters: LogFilters }) {
  return (
    <Card>
      <CardContent>
      {/* Remount when the URL changes, so the boxes match the results. */}
      <Form
        key={filterQuery(filters)}
        action="/log"
        role="search"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        <InputField
          label="Client or company"
          name="q"
          type="search"
          defaultValue={filters.q}
          maxLength={MAX_SEARCH_LENGTH}
        />
        <SelectField
          label="Current status"
          name="status"
          defaultValue={filters.status ?? ""}
        >
          <option value="">Any</option>
          {Object.entries(proposalStatuses).map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField label="Event" name="event" defaultValue={filters.event ?? ""}>
          <option value="">Any</option>
          {Object.entries(logEvents).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Outcome"
          name="outcome"
          defaultValue={filters.outcome ?? ""}
        >
          <option value="">Any</option>
          <option value="success">Success</option>
          <option value="failure">Failure</option>
        </SelectField>
        <InputField label="From (UTC)" name="from" type="date" defaultValue={filters.from} />
        <InputField label="To (UTC)" name="to" type="date" defaultValue={filters.to} />
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
          <Button type="submit">Apply filters</Button>
          <Link href="/log" className={buttonVariants({ variant: "ghost" })}>
            Clear
          </Link>
          {/* A plain link: a download must not be prefetched. */}
          <a
            href={`/log/export?${filterQuery(filters)}`}
            download
            className={buttonVariants({ variant: "outline", className: "sm:ml-auto" })}
          >
            Export CSV
          </a>
        </div>
      </Form>
      </CardContent>
    </Card>
  );
}

async function Results({
  searchParams,
}: Pick<PageProps<"/log">, "searchParams">) {
  await requireUser();
  const parsed = parseLogFilters(await searchParams);
  if (!parsed.ok) {
    return (
      <StateCard
        alert
        title="Check the filters"
        action={
          <Link href="/log" className={buttonVariants({ variant: "outline" })}>
            Clear filters
          </Link>
        }
      >
        {parsed.message}
      </StateCard>
    );
  }
  const { filters } = parsed;
  const { entries, older } = await listLog(filters);
  const firstPage = { ...filters, before: undefined };

  return (
    <>
      <Filters filters={firstPage} />
      {entries.length > 0 ? (
        <LogList entries={entries} />
      ) : (
        <StateCard title="No entries">
          {filterQuery(filters)
            ? "Nothing matches these filters."
            : "Activity on your proposals appears here."}
        </StateCard>
      )}
      {(filters.before || older) && (
        <div className="flex justify-between gap-2">
          {filters.before ? (
            <Link
              href={`/log?${filterQuery(firstPage)}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Newest
            </Link>
          ) : (
            <span />
          )}
          {older && (
            <Link
              href={`/log?${filterQuery(filters, older)}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Older
            </Link>
          )}
        </div>
      )}
    </>
  );
}
