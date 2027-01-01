import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Says once that something is loading; the shapes themselves say nothing. */
function Loading({ children }: { children: ReactNode }) {
  return (
    <div role="status">
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="flex flex-col gap-4">
        {children}
      </div>
    </div>
  );
}

const rows = (count: number) => Array.from({ length: count }, (_, row) => row);

/** Where a page header will be, for a whole route that is still loading. */
function HeaderShape() {
  return (
    <div className="-mx-4 flex min-h-16 items-center justify-between gap-3 border-b px-4 md:-mx-8 md:px-8">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-10 w-28" />
    </div>
  );
}

function RowShapes() {
  return (
    <Card className="py-0">
      <ul className="divide-y">
        {rows(4).map((row) => (
          <li
            key={row}
            className="flex flex-col gap-2 p-4 md:flex-row md:items-center md:gap-4"
          >
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-28" />
            </div>
            <div className="flex items-center justify-between gap-4 md:w-80">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function FieldShape({ tall = false }: { tall?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <Skeleton className="h-4 w-28" />
      <Skeleton className={tall ? "h-24 w-full" : "h-10 w-full"} />
    </div>
  );
}

/** The proposals list and the approvals queue. */
export function ProposalListSkeleton({ search = false }: { search?: boolean }) {
  return (
    <Loading>
      {search && (
        <div className="flex gap-2">
          <Skeleton className="h-10 w-full max-w-sm" />
          <Skeleton className="h-10 w-20" />
        </div>
      )}
      <RowShapes />
    </Loading>
  );
}

export function LogSkeleton() {
  return (
    <Loading>
      <Card>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows(6).map((field) => (
            <FieldShape key={field} />
          ))}
        </CardContent>
      </Card>
      <RowShapes />
    </Loading>
  );
}

export function HistorySkeleton() {
  return (
    <Loading>
      <HeaderShape />
      <Skeleton className="h-4 w-56" />
      <RowShapes />
    </Loading>
  );
}

export function ProposalFormSkeleton() {
  return (
    <Loading>
      <HeaderShape />
      {[3, 2, 4].map((fields, group) => (
        <Card key={group}>
          <CardContent className="flex flex-col gap-4">
            <Skeleton className="h-5 w-24" />
            <div className="grid gap-4 md:grid-cols-2">
              {rows(fields).map((field) => (
                <FieldShape key={field} tall={group === 2} />
              ))}
            </div>
          </CardContent>
        </Card>
      ))}
    </Loading>
  );
}

export function NewProposalSkeleton() {
  return (
    <Loading>
      <HeaderShape />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-6 w-64 max-w-full" />
          <FieldShape tall />
          <FieldShape />
          <Skeleton className="h-10 w-36" />
        </CardContent>
      </Card>
    </Loading>
  );
}

/** Holds the navigation's space while the user is read. */
export function NavSkeleton() {
  return (
    <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-card px-4 md:h-dvh md:w-60 md:flex-col md:items-stretch md:justify-start md:border-r md:border-b-0 md:p-4">
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-10 w-20 md:mt-4 md:w-full" />
      <Skeleton className="hidden h-10 md:block" />
      <Skeleton className="hidden h-10 md:block" />
    </div>
  );
}
