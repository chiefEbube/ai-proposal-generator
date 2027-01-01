# Testing: the seven scenarios

Steps for the scenarios in `PLAN.md` section 9 (the same seven as the PRD).

## Evidence table

Fill in the result and screenshot columns as you run each one.

| # | Scenario | Expected | Result | Screenshot |
|---|---|---|---|---|
| 1 | Normal generation | All template sections, clear and structured | Not run | |
| 2 | Missing information | Blocked, then `[To be confirmed]` | Not run | |
| 3 | Supporting material | A distinctive detail from the notes appears where relevant | Not run | |
| 4 | Section regeneration | Other sections identical | Not run | |
| 5 | Human approval | Salesperson refused, no email | Not run | |
| 6 | Delivery and logging | PDF emailed; log shows approver, role, time | Not run | |
| 7a | Failure: PDF | Visible error, log row, not marked sent | Not run | |
| 7b | Failure: email | Visible error, log row, not marked sent | Not run | |
| 7c | Failure: approval | Visible error, log row, status unchanged | Not run | |
| 7d | Failure: logging | Visible error, server log, status unchanged | Not run | |

## Before you start

- Run the app locally with `npm run dev`. That terminal is the **server log**.
- `.env.local` must have `EMAIL_RECIPIENT_ALLOWLIST` set to an inbox you can open. Use that address as the client email everywhere below.
- Use two browser windows that do not share a sign-in (for example, one normal and one private): one for the admin, one for the salesperson.
- SQL below goes in the Supabase SQL editor.
- **If your local app and the Vercel app use the same Supabase project, the SQL in scenarios 5 and 7 affects the live app too.** Run them when nobody else is using it, and undo each one before moving on.
- Do not commit or deploy while a failure is forced.

Note the two account IDs; scenario 5 needs the salesperson's:

```sql
select p.id, u.email, p.full_name, p.role
from public.profiles p join auth.users u on u.id = p.id;
```

### Sample intake

| Field | Value |
|---|---|
| Client name | Ada Obi |
| Client email | your allowlisted test inbox |
| Company name | Brightpath Clinics |
| Date of call | any recent date |
| Salesperson name | leave as filled |
| Summary of the client's needs | Front-desk staff spend most of the day answering the same booking questions, and patients who call after hours get no reply. |
| Project scope | An assistant that answers common booking questions and collects appointment requests from the clinic website. |
| Goals and objectives | Reduce repetitive calls and capture appointment requests outside opening hours. |
| Recommended services or deliverables | Question-and-answer assistant, appointment request form, staff handover view, staff training. |
| Proposed timeline | 6 weeks |
| Estimated pricing | ₦2,500,000 |

### "Prepare a pending proposal"

Several scenarios need one. As the **salesperson**: **New proposal** → **Skip notes** → enter the sample intake on Step 2 → **Save draft** → **Generate proposal** → **Submit for approval**. The status reads **Pending approval**. Keep the address bar: the last part of the URL is the proposal ID.

## 1. Normal generation

1. As the salesperson: **New proposal** → **Skip notes**, enter the sample intake, **Save draft**, **Generate proposal**.
2. Check the text shows the title, "Prepared by", the date and sections 1 to 6: Introduction, Proposed Solution, Deliverables, Timeline, Pricing, Next Steps.
3. Check the timeline and price are exactly what you typed.
4. Click **Preview PDF** and read every page, including the ₦ sign.

Screenshot: the generated proposal and the PDF.

## 2. Missing information

1. **New proposal** → **Skip notes**. Enter the sample intake but leave **Company name**, **Proposed timeline** and **Estimated pricing** empty. **Save draft**.
2. Expected: "Needed before generating" lists Company name, and **Generate proposal** is disabled. Screenshot.
3. Fill in Company name, **Save draft**, **Generate proposal**.
4. Expected: Timeline and Pricing read `[To be confirmed]`, and "Gaps to fill" asks for both. No price or duration is made up anywhere. Screenshot.
5. Optional: submit it, and as admin check that **Approve and send** stays disabled until you tick the `[To be confirmed]` box. Do not approve.

## 3. Supporting material

1. As the salesperson: **New proposal**. Paste these notes and click **Next**:

   > Call with Ada Obi at Brightpath Clinics. The front desk shares one WhatsApp number on a single phone that three receptionists pass between them, so messages get missed. Many patients write in Yoruba. Ada wants booking questions answered automatically and appointment requests collected after hours. We suggested an assistant, a request form, a staff handover view and training. Their budget is around ₦4,000,000.

2. Check the fields marked **Review** against their quoted passages. **Estimated pricing should stay empty**: the notes give a client budget, not a quoted price.
3. Fill in any empty required fields from the sample intake (client email is not in the notes). **Save draft**, then **Generate proposal**.
4. Expected: the shared WhatsApp phone or Yoruba messages appear where relevant, and the ₦4,000,000 budget appears nowhere in the proposal.

Screenshot: the notes card and the passage that uses the detail.

## 4. Section regeneration

1. Open a generated proposal in Draft. Screenshot the whole text.
2. Under **Deliverables**, enter the instruction `Group these into three short items` and click **Regenerate**.
3. Expected: "Regenerated." Only the deliverables change. Screenshot.
4. Prove it from the stored versions (replace `PROPOSAL_ID` in both places):

```sql
-- compare-versions
select
  after.version,
  (after.content - 'deliverables') = (before.content - 'deliverables') as other_sections_identical,
  after.content->'deliverables' is distinct from before.content->'deliverables' as deliverables_changed
from public.proposal_versions after
join public.proposal_versions before
  on before.proposal_id = after.proposal_id and before.version = after.version - 1
where after.proposal_id = 'PROPOSAL_ID'
  and after.change_type = 'regenerate' and after.section = 'deliverables'
order by after.version desc
limit 1;
```

Expected: both columns `true`.

## 5. Human approval

A salesperson has no Approve button. To make them call the approve action anyway, give them the button briefly, then take the role away before they click it. The server reads the role from the database on every request.

### 5a. Approve

1. Prepare a pending proposal.
2. Make the salesperson an admin:

   ```sql
   -- promote
   update public.profiles set role = 'admin' where id = 'SALESPERSON_ID';
   ```

3. In the salesperson window, reload the proposal. **Approve and send** appears. **Do not click yet.**
4. Take the role away again:

   ```sql
   -- demote
   update public.profiles set role = 'salesperson' where id = 'SALESPERSON_ID';
   ```

5. Without reloading, click **Approve and send**.
6. Expected: "Only an admin can do this.", status still **Pending approval**, no email in the test inbox. **Log** shows **Approval refused**, outcome failure, role Salesperson. Screenshot all three.

### 5b. Send

Sending happens through approval and through **Retry**. Do this while a proposal owned by the salesperson is in **Email failed** (during 7b): promote, reload, demote, click **Retry**. Expected: "Only an admin can do this.", a **Retry refused** row, no email.

### 5c. Database check (optional)

```sql
-- salesperson-approve
select public.transition_proposal(
  'SALESPERSON_ID', 'PROPOSAL_ID', 'approved',
  p_version => (select version from public.proposals where id = 'PROPOSAL_ID'));
```

Expected: the error `only an admin can do this`.

**Before moving on**, check the salesperson's role is `salesperson` again (the query under "Before you start").

## 6. Delivery and logging

1. Prepare a pending proposal.
2. As the admin: **Approvals** → open it → read it → **Approve and send**.
3. Expected: "The proposal was emailed to the client." and status **Sent**.
4. In the test inbox: one email, subject "Proposal for Brightpath Clinics", with the PDF attached. Open the PDF.
5. On the proposal, click **View history**. Expected: **Approved** with the admin's name, role Admin and the time (UTC), then **Sending started** and **Sent**.
6. Click **Export CSV** and open the file.

Screenshot: the email, the PDF, the history.

## 7. Failure handling

Use a new pending proposal for each. Undo each failure before starting the next.

### 7a. PDF

1. Prepare a pending proposal.
2. Stop the dev server (Ctrl+C), hide the font, start it again. The restart matters: a font already loaded stays in memory.

   ```powershell
   Rename-Item lib/pdf/fonts/NotoSans-Regular.ttf NotoSans-Regular.ttf.off
   npm run dev
   ```

3. As admin, open the proposal and click **Approve and send**. Do not preview it first.
4. Expected: "Approved, but the PDF could not be made. Nothing was sent. You can retry.", status **PDF failed**, a **PDF failed** log row with the error, `Making the PDF failed` in the server log, no email.
5. Undo: stop the server, then

   ```powershell
   Rename-Item lib/pdf/fonts/NotoSans-Regular.ttf.off NotoSans-Regular.ttf
   git status --short lib/pdf/fonts
   npm run dev
   ```

   `git status` should print nothing. Click **Retry**: status becomes **Sent** and one email arrives.

The error text includes the font's full path on your computer. Crop it from screenshots if you do not want to share it.

### 7b. Email password

1. Prepare a pending proposal.
2. Stop the server. In `.env.local`, keep a copy of the `GMAIL_APP_PASSWORD` line, then set it to `aaaaaaaaaaaaaaaa` (16 characters, or the app refuses to start). Start the server.
3. As admin, **Approve and send**.
4. Expected: "The email was not sent: …" with Gmail's sign-in error, status **Email failed**, an **Email failed** log row, `Sending failed` in the server log, no email.
5. Run **5b** now.
6. Undo: stop the server, restore the real password, start it, and click **Retry** as admin. Status becomes **Sent** and one email arrives.

Do not screenshot `.env.local`.

### 7c. Approval call

1. Prepare a pending proposal.
2. Make the database reject approvals:

   ```sql
   -- break-approval
   create function public.test_break_approval() returns trigger language plpgsql
   as $$ begin raise exception 'TEST: approval is failing'; end $$;

   create trigger test_break_approval before update on public.proposals
   for each row when (new.status = 'approved')
   execute function public.test_break_approval();
   ```

3. As admin, **Approve and send**.
4. Expected: "The proposal was not approved and nothing was sent. Reload the page.", status still **Pending approval**, `Changing status failed … TEST: approval is failing` in the server log, no email. **Log** shows **Approval refused**, outcome failure.
5. Undo:

   ```sql
   -- fix-approval
   drop trigger test_break_approval on public.proposals;
   drop function public.test_break_approval();
   ```

### 7d. Logging

1. Prepare a pending proposal.
2. Make every log insert fail. **This blocks all changes in the app until you undo it.**

   ```sql
   -- break-log
   create function public.test_break_log() returns trigger language plpgsql
   as $$ begin raise exception 'TEST: the log is unavailable'; end $$;

   create trigger test_break_log before insert on public.proposal_log
   for each row execute function public.test_break_log();
   ```

3. As admin, **Approve and send**.
4. Expected: "The proposal was not approved and nothing was sent. Reload the page.", status still **Pending approval** after reloading, `Changing status failed … TEST: the log is unavailable` in the server log, no email. There can be no log row, because the log is what failed. Screenshot the message, the terminal and the unchanged status.
5. Undo:

   ```sql
   -- fix-log
   drop trigger test_break_log on public.proposal_log;
   drop function public.test_break_log();
   ```

6. Click **Approve and send** again after reloading: it should now succeed.

## Clean up

```sql
-- cleanup-check
select tgname from pg_trigger where tgname like 'test\_break%';
```

Expected: no rows. Then confirm:

- [ ] The salesperson's role is `salesperson`.
- [ ] `git status --short lib/pdf/fonts` prints nothing.
- [ ] `GMAIL_APP_PASSWORD` is the real one (`npm run check:gmail` passes; it sends one test email to the sending account).
