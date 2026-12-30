# Build Steps: AI Proposal Application

## How to use this

1. Put `PLAN.md` and this file in the project root, with the PRD and three templates in `docs/`.
2. Run one step per Claude Code session. Start in plan mode, read the plan it proposes, then let it build.
3. Run the **Check** yourself. Commit only when it passes.
4. Type keys and passwords into `.env.local` yourself. Never paste them into the chat.

Email is written for **Gmail SMTP**. If you verify a domain, say "use Resend instead" in Steps 1 and 9.

## Before Step 1 (you, by hand)

- Install Node.js LTS and Git.
- Create accounts: GitHub, Supabase, Vercel, Claude Console.
- Create a Claude API key.
- Create a Gmail app password (requires 2-Step Verification).

---

## Step 1: Foundation and first deploy

**Goal:** an empty app that runs locally and on Vercel, with every external service proven to work.

```
Read PLAN.md, BUILD_STEPS.md and everything in docs/.
Do Step 1 only.

Create CLAUDE.md with these rules: PLAN.md is the spec; build one step at a
time; check current official docs before using any library or API; secrets
stay server-side and out of Git; validate all input on the server; never
report success when an operation failed; run lint, type check and tests
before saying a step is done.

Then scaffold Next.js (App Router, TypeScript, Tailwind) with Vitest, a
.env.example listing every variable, and env validation that names any
missing one. Add throwaway scripts that test Supabase, the Claude API and
Gmail SMTP. Tell me exactly what to put in .env.local and how to deploy to
Vercel.
```

**Check:** all three scripts succeed and the Vercel URL loads.

## Step 2: Database and security

**Goal:** the full schema, with rules enforced by the database.

```
Do Step 2. Write Supabase SQL migrations for the schema in PLAN.md section 5,
with one addition: proposal_versions also stores a `fields` jsonb snapshot of
the 11 intake fields, because timeline, pricing and client email affect what
gets sent.

Add row level security on every table (salesperson sees own proposals, admin
sees all, no direct client writes), a private storage bucket, and Postgres
functions that change status and write the log row in one transaction. The
functions must reject illegal transitions and check the actor's role. Make
proposal_log append-only. Add a seed script for one admin and one salesperson.
```

**Check:** as salesperson, approving fails and another user's proposal is invisible. Updating a log row fails.

## Step 3: Sign-in and app shell

**Goal:** two roles can sign in and see only what they should, inside a calm, functional interface.

```
Do Step 3. Set up the frontend before building screens.

Design system: define colour, spacing, type and radius tokens once in the
Tailwind config and CSS variables. Use one sans-serif typeface and one neutral
palette with a single accent colour. Use the shared button, input, badge and
card components everywhere; no one-off styles. Support light and dark mode.

Build: Supabase Auth email and password sign-in with no public sign-up, logout,
protected routes, a server helper that reads the role from the database, and a
layout with a sidebar (desktop) that becomes a top bar with a menu (mobile).
Add a proposals list with status badges, a search box, and a "New proposal"
button. Add an admin-only Approvals queue of proposals pending approval.
Include empty, loading and error states.

Usability: forms show errors beside the field, the primary action is always
visible, and the layout works at 360px width. Keep it quiet and professional,
like a business tool, not a marketing page.
```

**Check:** both seeded users can sign in. Signed-out visitors are redirected. Every page works at 360px and on desktop, and a salesperson cannot see the admin-only navigation.

## Step 4: Intake form and drafts

**Goal:** a salesperson can enter, save and reopen the 11 fields.

```
Do Step 4. Build the intake form for all 11 fields in
docs/intake-form-fields.md, with one shared validation schema used by browser
and server. Drafts save with missing fields. Generation requires the fields
marked required in PLAN.md section 7; timeline and pricing are optional.
Saving any field change bumps the version, stores a snapshot and writes a log
row. A change to a pending proposal returns it to draft. Approved, sending
and sent proposals are read-only. Add unit tests.
```

**Check:** a partial draft saves and reopens. Missing required fields are named clearly.

## Step 5: Proposal generation

**Goal:** Claude produces a structured proposal from the form.

```
Do Step 5. Implement Prompt B from PLAN.md section 6 using structured outputs
and the model in ANTHROPIC_MODEL. Keep prompts in their own files. Code, not
Claude, renders title, date, timeline, pricing, next steps and sign-off from
docs/proposal-template.md. Flag money amounts in Claude's text that are not
in estimated_pricing. Handle API errors, timeouts, truncation and refusals
without overwriting existing content, and log each outcome with the request
ID. Show a loading state and the list of gaps. Add tests with a mocked API.
```

**Check:** a full input gives all six sections. Empty pricing shows `[To be confirmed]`. A wrong API key shows a clear error.

## Step 6: Editing and section regeneration

**Goal:** revise one part without touching the rest.

```
Do Step 6. Add manual editing for the four Claude-written sections and
"Regenerate" with an optional instruction for each, using Prompt C. Merge only
the requested section. Each change creates a new version. Reject a save if
the version changed since the page loaded. Add a test proving the other
sections are identical after regeneration. An admin editing a pending proposal
keeps it pending_approval (a salesperson's edit still returns it to draft):
change save_proposal in a new migration and add a database test.
```

**Check:** regenerate Deliverables and compare the other sections.

## Step 7: Meeting notes and pre-fill

**Goal:** the optional first wizard step.

```
Do Step 7. Add step 1 before the form: paste text or upload .txt, .md, .pdf or
.docx up to 4 MB, or skip. Store the file and extracted text. Use Prompt A to
pre-fill empty fields only, showing each value's source passage and marking it
for review. Pass the source text into generation and regeneration as
background. Reject unreadable or empty files with a clear message.
```

**Check:** a distinctive detail in the notes appears in the proposal. A client budget in the notes does not become the price.

## Step 8: PDF

**Goal:** a client-ready document.

```
Do Step 8. Render the proposal with @react-pdf/renderer following
docs/proposal-template.md. Embed a font that displays the Naira sign. Handle
long text and page breaks. Add "Preview PDF" for drafts and pending
proposals.
```

**Check:** open a long proposal priced in ₦ and read every page.

## Step 9: Approval and delivery

**Goal:** only an approved version reaches the client, once.

```
Do Step 9. Add submit for approval, admin approve, and request changes with a
comment, which the owner sees on the proposal page. Approval must name the version the admin viewed and fail if it is
stale. If [To be confirmed] remains, require an explicit tick. On approval:
generate and store the PDF, move atomically to sending, email it with the PDF
using docs/client-email-template.md (link line changed to mention the
attachment), then mark sent.

Set pdf_failed or email_failed with the error and offer admin retry. If the
outcome of a send is unknown, stay in sending and let an admin mark it sent
or failed. Enforce EMAIL_RECIPIENT_ALLOWLIST when set. Test double clicks,
stale approval and salesperson attempts.
```

**Check:** one approval sends exactly one email. A salesperson calling the endpoint directly is refused.

## Step 10: Central log

**Goal:** anyone can trace what happened to a proposal.

```
Do Step 10. Build /log showing proposal, client, status, event, actor, role,
time and error detail, with filters, a per-proposal timeline and CSV export.
Respect roles. Escape CSV cells that could run as spreadsheet formulas.
```

**Check:** one proposal's full history reads correctly from creation to sent.

## Step 11: Failure testing and security review

**Goal:** all seven PRD scenarios pass with evidence.

```
Do Step 11. Review the app for authorisation gaps, exposed secrets and
unhandled errors, and report findings before fixing them. Then write
docs/testing.md with exact steps for the seven scenarios in PLAN.md section 9,
including safe, reversible ways to force PDF, approval, email and logging
failures. Do not mark any scenario passed; I will run them.
```

**Check:** you run all seven and take screenshots.

## Step 12: Production and submission

**Goal:** a working public link and complete deliverables.

```
Do Step 12. Give me a production checklist for Vercel and Supabase, check the
function duration settings for generation and sending, and write a README and
a one-page docs/documentation.md describing only what is actually built.
```

**Check:** repeat scenarios 1, 4, 5 and 6 on the live link.

Then submit: application link with demo logins, generated sample, testing evidence table, Loom video, reflection sheet (your own words) and the one-page documentation.

---

## If a step fails

```
Step N's check failed. What I did: ... What I expected: ... What happened,
including the full error: ...
Find the root cause and explain it before changing code. Add a test that
would have caught it.
```
