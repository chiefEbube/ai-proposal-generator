-- Database rules. Run with `npm run test:db`; any failed assertion stops psql.

create schema test;
grant usage on schema test to anon, authenticated, service_role;

-- Runs a statement and requires it to fail with the given SQLSTATE.
create function test.throws(p_sql text, p_state text, p_label text) returns void
language plpgsql
as $$
declare
  v_state text;
begin
  begin
    execute p_sql;
  exception when others then
    v_state := sqlstate;
  end;
  if v_state is distinct from p_state then
    raise exception 'FAIL: % (expected %, got %)', p_label, p_state, coalesce(v_state, 'success');
  end if;
end;
$$;

create function test.ok(p_condition boolean, p_label text) returns void
language plpgsql
as $$
begin
  if p_condition is not true then
    raise exception 'FAIL: %', p_label;
  end if;
end;
$$;

grant execute on all functions in schema test to anon, authenticated, service_role;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),  -- admin
  ('00000000-0000-0000-0000-00000000000b'),  -- salesperson
  ('00000000-0000-0000-0000-00000000000c'),  -- another salesperson
  ('00000000-0000-0000-0000-00000000000d');  -- no profile

insert into public.profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'Admin', 'admin'),
  ('00000000-0000-0000-0000-00000000000b', 'Sales', 'salesperson'),
  ('00000000-0000-0000-0000-00000000000c', 'Other', 'salesperson');

select test.ok(
  (select not public from storage.buckets where id = 'proposal-files'),
  'storage bucket exists and is private');

select test.ok(
  (select bool_and(relrowsecurity) from pg_class
   where relnamespace = 'public'::regnamespace and relkind = 'r'),
  'row level security is on for every table');

-- Life of a proposal, and the rules on the way.
do $$
declare
  admin constant uuid := '00000000-0000-0000-0000-00000000000a';
  sales constant uuid := '00000000-0000-0000-0000-00000000000b';
  other constant uuid := '00000000-0000-0000-0000-00000000000c';
  nobody constant uuid := '00000000-0000-0000-0000-00000000000d';
  p public.proposals;
begin
  p := public.create_proposal(sales, '{"client_name": "Ada", "date_of_call": "2026-12-01"}');
  perform test.ok(p.status = 'draft' and p.version = 1 and p.owner_id = sales, 'create');

  perform test.throws(format(
    'select public.create_proposal(%L, %L)', sales, '{"status": "sent"}'),
    'PT400', 'fields cannot set status');
  perform test.throws(format(
    'select public.create_proposal(%L)', nobody), 'PT403', 'user without a profile');
  perform test.throws(format(
    'select public.transition_proposal(%L, %L, %L)', sales, p.id, 'pending_approval'),
    'PT409', 'submit without content');

  p := public.save_proposal(sales, p.id, 1, 'fields_edit', p_fields => '{"estimated_pricing": "₦1,000"}');
  perform test.ok(p.version = 2 and p.client_name = 'Ada' and p.estimated_pricing = '₦1,000',
    'field edit merges and bumps the version');
  p := public.save_proposal(sales, p.id, 2, 'generate', p_content => '{"project_scope": "x"}');
  perform test.ok(
    (select fields ->> 'estimated_pricing' = '₦1,000' and content is not null
     from public.proposal_versions where proposal_id = p.id and version = 3),
    'version snapshot holds fields and content');

  perform test.throws(format(
    'select public.save_proposal(%L, %L, 2, %L, p_content => %L)', sales, p.id, 'manual_edit', '{}'),
    'PT409', 'stale save');
  perform test.throws(format(
    'select public.save_proposal(%L, %L, 3, %L, p_content => %L)', other, p.id, 'manual_edit', '{}'),
    'PT404', 'another salesperson cannot edit');
  perform test.throws(format(
    'select public.transition_proposal(%L, %L, %L)', other, p.id, 'pending_approval'),
    'PT404', 'another salesperson cannot submit');

  perform public.transition_proposal(sales, p.id, 'pending_approval');
  p := public.save_proposal(sales, p.id, 3, 'manual_edit', p_content => '{"project_scope": "y"}');
  perform test.ok(p.status = 'draft', 'editing a pending proposal returns it to draft');

  perform public.transition_proposal(sales, p.id, 'pending_approval');
  perform test.throws(format(
    'select public.transition_proposal(%L, %L, %L)', admin, p.id, 'changes_requested'),
    'PT400', 'changes need a comment');
  perform public.transition_proposal(admin, p.id, 'changes_requested', p_comment => 'Shorter');
  p := public.save_proposal(sales, p.id, 4, 'manual_edit', p_content => '{}');
  perform test.ok(p.status = 'draft', 'editing after requested changes returns to draft');
  perform public.transition_proposal(sales, p.id, 'pending_approval');

  -- An admin's edits during review keep it in the queue.
  p := public.save_proposal(admin, p.id, 5, 'fields_edit', p_fields => '{"client_name": "Ada O"}');
  perform test.ok(p.status = 'pending_approval' and p.version = 6 and p.owner_id = sales,
    'admin field edit keeps it pending');
  p := public.save_proposal(admin, p.id, 6, 'manual_edit', p_content => '{"project_scope": "z"}');
  perform test.ok(p.status = 'pending_approval' and p.version = 7,
    'admin content edit keeps it pending');
  perform test.throws(format(
    'select public.transition_proposal(%L, %L, %L, p_version => 5)', admin, p.id, 'approved'),
    'PT409', 'approval of the version before the edits');

  perform test.throws(format(
    'select public.transition_proposal(%L, %L, %L, p_version => 7)', sales, p.id, 'approved'),
    'PT403', 'salesperson cannot approve');
  perform test.throws(format(
    'select public.transition_proposal(%L, %L, %L, p_version => 6)', admin, p.id, 'approved'),
    'PT409', 'stale approval');
  p := public.transition_proposal(admin, p.id, 'approved', p_version => 7);
  perform test.ok(p.approved_version = 7 and p.approved_by = admin and p.approved_at is not null,
    'approval is recorded');

  perform test.throws(format(
    'select public.save_proposal(%L, %L, 7, %L, p_content => %L)', admin, p.id, 'manual_edit', '{}'),
    'PT409', 'content is locked after approval');
  perform test.throws(format(
    'select public.transition_proposal(%L, %L, %L)', admin, p.id, 'sending'),
    'PT409', 'cannot send without a PDF');

  p := public.transition_proposal(admin, p.id, 'sending', p_pdf_path => 'a.pdf');
  p := public.transition_proposal(admin, p.id, 'email_failed', p_error => 'bad password');
  perform test.ok(p.last_error = 'bad password', 'error is stored');
  p := public.transition_proposal(admin, p.id, 'sending');
  perform test.ok(p.last_error is null and p.pdf_path = 'a.pdf', 'retry keeps the PDF');
  p := public.transition_proposal(admin, p.id, 'sent', p_email_message_id => '<m1>');
  perform test.ok(p.sent_at is not null and p.email_message_id = '<m1>', 'sent');

  perform public.log_failure(other, p.id, 'approve_refused', '{"code": "PT404"}');
  perform test.ok(
    (select outcome = 'failure' and actor_role = 'salesperson' and to_status = 'sent'
     from public.proposal_log where proposal_id = p.id order by id desc limit 1),
    'refusal is logged without a status change');
end;
$$;

-- Every from/to pair: the admin may make exactly the legal moves, and a
-- salesperson may only submit.
do $$
declare
  admin constant uuid := '00000000-0000-0000-0000-00000000000a';
  sales constant uuid := '00000000-0000-0000-0000-00000000000b';
  legal constant text[] := array[
    'draft>pending_approval', 'pending_approval>changes_requested',
    'pending_approval>approved', 'approved>pdf_failed', 'pdf_failed>approved',
    'approved>sending', 'sending>sent', 'sending>email_failed', 'email_failed>sending'];
  p public.proposals := public.create_proposal(sales);
  f public.proposal_status;
  t public.proposal_status;
  call text;
begin
  foreach f in array enum_range(null::public.proposal_status) loop
    foreach t in array enum_range(null::public.proposal_status) loop
      update public.proposals
      set status = f, content = '{}', approved_version = version, pdf_path = 'a.pdf'
      where id = p.id;
      call := format(
        'select public.transition_proposal(%%L, %L, %L, p_version => 1, p_comment => %L, p_error => %L)',
        p.id, t, 'c', 'e');

      if f::text || '>' || t::text = any (legal) then
        if f <> 'draft' then
          perform test.throws(format(call, sales), 'PT403', format('salesperson %s>%s', f, t));
        end if;
        execute format(call, admin);
      else
        perform test.throws(format(call, admin), 'PT409', format('illegal %s>%s', f, t));
      end if;
    end loop;
  end loop;
end;
$$;

-- If the log row cannot be written, the change rolls back.
alter table public.proposal_log add constraint test_break_log check (event <> 'submitted') not valid;
do $$
declare
  sales constant uuid := '00000000-0000-0000-0000-00000000000b';
  p public.proposals := public.create_proposal(sales);
begin
  perform public.save_proposal(sales, p.id, 1, 'generate', p_content => '{}');
  perform test.throws(format(
    'select public.transition_proposal(%L, %L, %L)', sales, p.id, 'pending_approval'),
    '23514', 'log insert fails');
  perform test.ok((select status = 'draft' from public.proposals where id = p.id),
    'status unchanged when logging fails');
end;
$$;
alter table public.proposal_log drop constraint test_break_log;

-- A proposal started from notes: the draft, source and log rows go together.
do $$
declare
  sales constant uuid := '00000000-0000-0000-0000-00000000000b';
  other constant uuid := '00000000-0000-0000-0000-00000000000c';
  p public.proposals;
  before int;
begin
  p := public.create_proposal_from_notes(
    other, '{"salesperson_name": "Other"}', 'file', 'Secret notes',
    p_file_name => 'call.txt', p_storage_path => 'sources/x.txt',
    p_suggestions => '{"company_name": {"value": "Acme", "passage": "Acme"}}');
  perform test.ok(p.version = 1 and p.status = 'draft' and p.company_name is null,
    'suggestions are not saved to the proposal');
  perform test.ok(
    (select count(*) = 1 from public.source_materials
     where proposal_id = p.id and suggestions ? 'company_name'),
    'source is stored');
  perform test.ok(
    (select array_agg(event order by id) = array['created', 'notes_added']
     from public.proposal_log where proposal_id = p.id),
    'notes are logged');

  select count(*) into before from public.proposals;
  perform test.throws(format(
    'select public.create_proposal_from_notes(%L, %L, %L, %L)', sales, '{}', 'email', 'x'),
    '23514', 'unknown kind of source');
  perform test.throws(format(
    'select public.create_proposal_from_notes(%L, %L, %L, %L)', sales, '{}', 'pasted', ' '),
    'PT400', 'empty notes');
  perform test.ok((select count(*) = before from public.proposals),
    'a failed source leaves no draft behind');
end;
$$;

-- Append-only, for the owner too.
select test.throws('update public.proposal_log set event = ''x''', 'P0001', 'owner update log');
select test.throws('delete from public.proposal_log', 'P0001', 'owner delete log');
select test.throws('truncate public.proposal_log', 'P0001', 'owner truncate log');

-- What each API role can reach.
select public.create_proposal('00000000-0000-0000-0000-00000000000c', '{"client_name": "Hidden"}');
insert into public.source_materials (proposal_id, kind, extracted_text)
select id, 'pasted', 'notes' from public.proposals;

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000b"}', false);
set role authenticated;

select test.ok(
  (select count(*) > 0 and bool_and(owner_id = auth.uid()) from public.proposals),
  'salesperson sees only own proposals');
select test.ok((select count(*) = 1 from public.profiles), 'salesperson sees only own profile');
select test.ok(
  not exists (
    select 1 from (
      select proposal_id from public.proposal_versions
      union all select proposal_id from public.source_materials
      union all select proposal_id from public.proposal_log
    ) as child
    where proposal_id not in (select id from public.proposals)),
  'salesperson sees no child rows of others');

select test.throws(sql, '42501', 'client: ' || sql)
from unnest(array[
  'insert into public.proposals (owner_id) values (auth.uid())',
  'update public.proposals set status = ''approved''',
  'delete from public.proposals',
  'update public.profiles set role = ''admin''',
  'insert into public.proposal_versions (proposal_id) values (gen_random_uuid())',
  'insert into public.source_materials (proposal_id) values (gen_random_uuid())',
  'insert into public.proposal_log (proposal_id) values (gen_random_uuid())',
  'update public.proposal_log set event = ''x''',
  'delete from public.proposal_log',
  'select public.create_proposal(auth.uid())',
  'select public.save_proposal(auth.uid(), gen_random_uuid(), 1, ''generate'')',
  'select public.transition_proposal(auth.uid(), gen_random_uuid(), ''sent'')',
  'select public.log_failure(auth.uid(), gen_random_uuid(), ''x'', null)',
  'select public.create_proposal_from_notes(auth.uid(), ''{}'', ''pasted'', ''x'')'
]) as sql;
select test.ok(
  not exists (select 1 from public.source_materials where extracted_text = 'Secret notes'),
  'salesperson cannot read another''s notes');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a"}', false);
select test.ok(
  (select count(distinct owner_id) = 2 from public.proposals)
  and (select count(*) = 3 from public.profiles),
  'admin sees everything');

-- The theme is the one thing a user writes directly: their own, and no other field.
set role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000b"}', false);
update public.profiles set theme = 'dark';
select test.ok(
  (select theme = 'dark' from public.profiles where id = auth.uid()),
  'user changes their own theme');
select test.throws(
  'update public.profiles set role = ''admin''', '42501', 'user cannot change their role');
select test.throws(
  'update public.profiles set full_name = ''x''', '42501', 'user cannot change their name');
select test.throws(
  'update public.profiles set theme = ''purple''', '23514', 'only light or dark');
reset role;
select test.ok(
  (select count(*) = 1 from public.profiles where theme = 'dark'),
  'other users keep their theme');

set role anon;
select test.throws(format('select * from public.%I', name), '42501', 'anon reads ' || name)
from unnest(array['profiles', 'proposals', 'proposal_versions', 'source_materials', 'proposal_log']) as name;
select test.throws('select public.create_proposal(gen_random_uuid())', '42501', 'anon rpc');

-- The server's own key cannot go around the functions either.
set role service_role;
select test.throws(sql, '42501', 'server: ' || sql)
from unnest(array[
  'update public.proposals set status = ''sent''',
  'insert into public.proposal_versions (proposal_id) values (gen_random_uuid())',
  'insert into public.proposal_log (proposal_id) values (gen_random_uuid())',
  'update public.proposal_log set event = ''x''',
  'delete from public.proposal_log'
]) as sql;
select test.ok(
  (public.create_proposal('00000000-0000-0000-0000-00000000000b')).status = 'draft',
  'server can call the functions');

reset role;

-- The script given to the user for the hosted project must pass here too.
\ir ../checks/verify.sql
