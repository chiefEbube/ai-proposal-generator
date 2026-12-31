import { describe, expect, it } from "vitest";
import { csvCell, logCsv } from "./csv";
import type { LogEntry } from "./entries";

const entry: LogEntry = {
  id: 1,
  proposalId: "p1",
  createdAt: "2026-12-31T10:05:09.123+01:00",
  company: "Ọjà, Ltd",
  client: '=HYPERLINK("http://bad")',
  event: "email_failed",
  outcome: "failure",
  actor: "Ada",
  role: "admin",
  from: "sending",
  to: "email_failed",
  detail: { error: "Mailbox full", version: 3 },
};

describe("csvCell", () => {
  it.each(["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", "\r=1", "\n=1", "＝1", "＋1", "－1", "＠A1"])(
    "stops %j running as a formula",
    (value) => {
      expect(csvCell(value)).toBe(`"'${value}"`);
    },
  );

  it("quotes every cell and doubles quotes, keeping commas and new lines inside", () => {
    expect(csvCell('a "b", c\nd')).toBe('"a ""b"", c\nd"');
    expect(csvCell("")).toBe('""');
  });
});

describe("logCsv", () => {
  it("writes a header and one escaped line for each entry", () => {
    const [header, line, end] = logCsv([entry]).split("\r\n");
    expect(header.startsWith('\uFEFF"Time (UTC)","Proposal ID"')).toBe(true);
    expect(line).toBe(
      '"2026-12-31 09:05:09","p1","Ọjà, Ltd","\'=HYPERLINK(""http://bad"")","Email failed","failure","Sending","Email failed","Ada","Admin","Mailbox full","Version: 3"',
    );
    expect(end).toBe("");
  });
});
