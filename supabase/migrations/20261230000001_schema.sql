-- Schema from PLAN.md section 5.

create type public.user_role as enum ('salesperson', 'admin');

create type public.proposal_status as enum
  ('draft', 'pending_approval', 'changes_requested', 'approved',
   'pdf_failed', 'sending', 'email_failed', 'sent');

create table public.profiles (
  id        uuid primary key references auth.users (id),
  full_name text not null,
  role      public.user_role not null default 'salesperson'
);

create table public.proposals (
  id                      uuid primary key default gen_random_uuid(),
  owner_id                uuid not null references public.profiles (id),
  status                  public.proposal_status not null default 'draft',
  -- the 11 intake fields; nullable so drafts can be saved
  client_name             text,
  client_email            text,
  company_name            text,
  date_of_call            date,
  salesperson_name        text,
  client_needs_summary    text,
  project_scope           text,
  goals_and_objectives    text,
  recommended_services    text,
  proposed_timeline       text,
  estimated_pricing       text,
  -- generated content
  content                 jsonb,
  gaps                    jsonb not null default '[]',
  version                 int not null default 0,
  approved_version        int,
  approved_by             uuid references public.profiles (id),
  approved_at             timestamptz,
  pdf_path                text,
  email_message_id        text,
  sent_at                 timestamptz,
  last_error              text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create table public.proposal_versions (
  proposal_id   uuid not null references public.proposals (id),
  version       int not null,
  content       jsonb,           -- null until first generation
  fields        jsonb not null,  -- snapshot of the 11 intake fields
  change_type   text not null
    check (change_type in ('fields_edit', 'generate', 'regenerate', 'manual_edit')),
  section       text,
  created_by    uuid not null references public.profiles (id),
  created_at    timestamptz not null default now(),
  primary key (proposal_id, version)
);

create table public.source_materials (
  id             uuid primary key default gen_random_uuid(),
  proposal_id    uuid not null references public.proposals (id),
  kind           text not null check (kind in ('pasted', 'file')),
  file_name      text,
  storage_path   text,
  extracted_text text not null,
  created_at     timestamptz not null default now()
);

-- central proposal log, append-only
create table public.proposal_log (
  id           bigint generated always as identity primary key,
  proposal_id  uuid not null references public.proposals (id),
  event        text not null,    -- created, generated, submitted, approved, ...
  outcome      text not null check (outcome in ('success', 'failure')),
  actor_id     uuid references public.profiles (id),
  actor_role   public.user_role,
  from_status  public.proposal_status,
  to_status    public.proposal_status,
  detail       jsonb,            -- error code, message, step
  created_at   timestamptz not null default now()
);

create index proposals_owner_id_idx on public.proposals (owner_id);
create index source_materials_proposal_id_idx on public.source_materials (proposal_id);
create index proposal_log_proposal_id_idx on public.proposal_log (proposal_id);
