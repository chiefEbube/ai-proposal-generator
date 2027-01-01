import { describe, expect, it } from "vitest";
import type { Proposal } from "@/lib/proposals";
import { proposalDetails } from "./details";

const proposal = {
  id: "3f9a2c10-0000-4000-8000-000000000000",
  version: 2,
  client_name: "Adaeze Okafor",
  company_name: "Lagos Foods",
  salesperson_name: "Tunde Bello",
  date_of_call: "2026-12-30",
  approved_at: null,
} as Proposal;

describe("proposalDetails", () => {
  it("dates a preview today and holds the price for 30 days", () => {
    const found = proposalDetails(proposal, new Date("2027-01-15T10:00:00Z"));
    expect(found.reference).toBe("KT-2027-3F9A2C v2");
    expect(found.issued).toBe("15 January 2027");
    expect(found.validUntil).toBe("14 February 2027");
    expect(found.callDate).toBe("30 December 2026");
  });

  it("keeps the approval date on a later retry", () => {
    const found = proposalDetails(
      { ...proposal, approved_at: "2027-01-02T09:00:00Z" },
      new Date("2027-03-01T00:00:00Z"),
    );
    expect(found.issued).toBe("2 January 2027");
    expect(found.validUntil).toBe("1 February 2027");
  });
});
