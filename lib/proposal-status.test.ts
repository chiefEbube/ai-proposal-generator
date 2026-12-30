import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { proposalStatuses } from "./proposal-status";

describe("proposalStatuses", () => {
  it("covers every status in the database", () => {
    const sql = readFileSync(
      new URL(
        "../supabase/migrations/20261230000001_schema.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const list = sql.match(/proposal_status as enum\s*\(([^)]*)\)/)![1];
    const statuses = [...list.matchAll(/'(\w+)'/g)].map((match) => match[1]);
    expect(Object.keys(proposalStatuses)).toEqual(statuses);
  });
});
