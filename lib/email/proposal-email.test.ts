import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { proposalEmail, wasNeverSent } from "./proposal-email";

vi.mock("server-only", () => ({}));

const values = {
  client_name: "Ada",
  company_name: "Acme\r\nBcc: someone@example.com",
  salesperson_name: "Tunde",
};

describe("proposalEmail", () => {
  it("follows the template, with the link line naming the attachment", () => {
    const doc = readFileSync("docs/client-email-template.md", "utf8").replace(/\r\n/g, "\n");
    const expected = doc
      .split("## Body\n\n")[1]
      .replace(
        "You can view the proposal here: {{proposal_link}}",
        "Please find the customized proposal attached for your review.",
      )
      .replace("{{client_name}}", "Ada")
      .replace("{{salesperson_name}}", "Tunde")
      .trim();
    expect(proposalEmail(values).text).toBe(expected);
  });

  it("keeps the subject on one line", () => {
    expect(proposalEmail(values).subject).toBe(
      "Proposal for Acme Bcc: someone@example.com",
    );
  });
});

describe("wasNeverSent", () => {
  it.each([{ code: "EAUTH" }, { code: "EENVELOPE" }, { responseCode: 421 }])(
    "is sure about %o",
    (error) => expect(wasNeverSent(error)).toBe(true),
  );

  it.each([{ code: "ETIMEDOUT" }, { code: "ECONNECTION" }, { code: "ESOCKET" }, {}])(
    "is not sure about %o",
    (error) => expect(wasNeverSent(error)).toBe(false),
  );
});
