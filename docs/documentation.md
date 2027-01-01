# AI Proposal Application (Koya Talent)

## What it does

A salesperson turns call notes into a client proposal, an admin approves it, and the server emails it as a PDF. Each step is logged.

## Who does what

| Role | Can do |
|---|---|
| Salesperson | Create, edit, regenerate, preview and submit their own proposals; see their own log |
| Admin | Review all proposals, edit, request changes, approve and send, retry failed deliveries, see the whole log |

## Flow

1. Optional: paste meeting notes or upload `.txt`, `.md`, `.pdf` or `.docx` (4 MB maximum). Claude suggests form values and shows the passage behind each one.
2. Complete the intake form (11 fields). Timeline and pricing are optional.
3. Claude writes the introduction details, project scope, recommended approach and deliverables. Code adds the title, date, timeline, pricing, next steps and sign-off.
4. Edit or regenerate one section at a time, preview the PDF, then submit.
5. The admin approves. The server makes the PDF, stores it and emails it.

Status: `draft` → `pending_approval` → `approved` → `sending` → `sent`, with `changes_requested`, `pdf_failed` and `email_failed` for the other outcomes.

## Built with

Next.js (App Router, TypeScript) on Vercel; Supabase (Postgres, Auth, Storage); Claude (`claude-sonnet-5-6`, set by `ANTHROPIC_MODEL`) with structured outputs; `@react-pdf/renderer`; Nodemailer with Gmail SMTP.

## Safeguards

- Roles are read from the database on the server. There is no public sign-up, and row level security is on.
- Approval applies to one version. Content is locked afterwards.
- A status change and its log row are written in one transaction. The log is append-only.
- Only one request can move a proposal to `sending`, so a double click sends one email.
- Missing timeline or pricing prints `[To be confirmed]`, and the admin must tick to accept it.
- Money amounts in Claude's text that were not quoted are flagged.
- An optional recipient allowlist limits who can be emailed.

## When something fails

| Failure | What happens |
|---|---|
| Claude call | Existing text is kept; the failure is logged |
| PDF | `pdf_failed`; nothing is sent; admin can retry |
| Email | `email_failed`; admin can retry |
| Unknown send result | Stays in `sending`; an admin checks the mailbox and settles it |
| Log write | The status change is rolled back |

## Limits

Scanned PDFs cannot be read (no OCR). Email goes through one Gmail account.
