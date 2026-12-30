-- Grants, row level security, private storage and the append-only log.

-- Grants are explicit so they do not depend on the project's default privileges.
-- Clients may only read; status and log change only through the functions.
revoke all on table
  public.profiles,
  public.proposals,
  public.proposal_versions,
  public.source_materials,
  public.proposal_log
from public, anon, authenticated, service_role;

grant select on table
  public.profiles,
  public.proposals,
  public.proposal_versions,
  public.source_materials,
  public.proposal_log
to authenticated, service_role;

grant insert, update on table public.profiles to service_role;
grant insert on table public.source_materials to service_role;

-- Outside the API's exposed schemas. Security definer, so that the admin check
-- can read profiles without recursing into the profiles policy.
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

alter table public.profiles enable row level security;
alter table public.proposals enable row level security;
alter table public.proposal_versions enable row level security;
alter table public.source_materials enable row level security;
alter table public.proposal_log enable row level security;

create policy "own profile, or any for admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy "own proposals, or any for admin" on public.proposals
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select private.is_admin()));

-- The subqueries below are themselves filtered by the proposals policy.
create policy "versions of visible proposals" on public.proposal_versions
  for select to authenticated
  using (exists (select 1 from public.proposals p where p.id = proposal_id));

create policy "sources of visible proposals" on public.source_materials
  for select to authenticated
  using (exists (select 1 from public.proposals p where p.id = proposal_id));

create policy "log of visible proposals" on public.proposal_log
  for select to authenticated
  using (exists (select 1 from public.proposals p where p.id = proposal_id));

-- Private bucket with no client policies: only the server can read or write it.
insert into storage.buckets (id, name, public)
values ('proposal-files', 'proposal-files', false);

-- Triggers apply to every role, including the table owner.
create function private.reject_log_change() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'proposal_log is append-only';
end;
$$;

create trigger proposal_log_no_change
  before update or delete on public.proposal_log
  for each row execute function private.reject_log_change();

create trigger proposal_log_no_truncate
  before truncate on public.proposal_log
  for each statement execute function private.reject_log_change();
