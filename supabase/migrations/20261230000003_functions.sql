-- The only way to create or change a proposal. Each function writes its log row
-- in the same transaction, so if logging fails the change rolls back.
--
-- Only the server (service_role) may call them. p_actor_id must come from the
-- verified session, never from the request body. The role is read from profiles.
--
-- Errors: PT403 not allowed, PT404 not found, PT409 wrong status or stale
-- version. PostgREST turns PTxyz into HTTP status xyz.

create function private.actor_role(p_actor_id uuid) returns public.user_role
language plpgsql stable set search_path = ''
as $$
declare
  v_role public.user_role;
begin
  select role into v_role from public.profiles where id = p_actor_id;
  if v_role is null then
    raise exception using errcode = 'PT403', message = 'unknown user';
  end if;
  return v_role;
end;
$$;

-- Locks the row until the transaction ends. A salesperson asking for someone
-- else's proposal is told it does not exist.
create function private.lock_proposal(
  p_actor_id uuid,
  p_role public.user_role,
  p_proposal_id uuid
) returns public.proposals
language plpgsql set search_path = ''
as $$
declare
  v_proposal public.proposals;
begin
  select * into v_proposal from public.proposals
  where id = p_proposal_id
    and (p_role = 'admin' or owner_id = p_actor_id)
  for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'proposal not found';
  end if;
  return v_proposal;
end;
$$;

-- The 11 intake fields of a proposal, as stored in proposal_versions.fields.
create function private.intake_fields(p public.proposals) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'client_name', p.client_name,
    'client_email', p.client_email,
    'company_name', p.company_name,
    'date_of_call', p.date_of_call,
    'salesperson_name', p.salesperson_name,
    'client_needs_summary', p.client_needs_summary,
    'project_scope', p.project_scope,
    'goals_and_objectives', p.goals_and_objectives,
    'recommended_services', p.recommended_services,
    'proposed_timeline', p.proposed_timeline,
    'estimated_pricing', p.estimated_pricing
  );
$$;

-- Overlays the given intake fields on a proposal. Any other key is refused, so
-- this cannot be used to set status, owner or approval columns.
create function private.apply_fields(p public.proposals, p_fields jsonb)
returns public.proposals
language plpgsql stable set search_path = ''
as $$
declare
  v_unknown text;
begin
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then
    raise exception using errcode = 'PT400', message = 'fields must be an object';
  end if;
  select string_agg(key, ', ') into v_unknown
  from jsonb_object_keys(p_fields) as key
  where not private.intake_fields(p) ? key;
  if v_unknown is not null then
    raise exception using errcode = 'PT400', message = 'unknown fields: ' || v_unknown;
  end if;
  return jsonb_populate_record(p, p_fields);
end;
$$;

revoke execute on function
  private.actor_role(uuid),
  private.lock_proposal(uuid, public.user_role, uuid),
  private.intake_fields(public.proposals),
  private.apply_fields(public.proposals, jsonb),
  private.reject_log_change()
from public, anon, authenticated;

create function public.create_proposal(
  p_actor_id uuid,
  p_fields jsonb default '{}'
) returns public.proposals
language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.user_role := private.actor_role(p_actor_id);
  v_new public.proposals;
begin
  v_new := private.apply_fields(v_new, p_fields);
  v_new.id := gen_random_uuid();
  v_new.owner_id := p_actor_id;
  v_new.status := 'draft';
  v_new.gaps := '[]';
  v_new.version := 1;
  v_new.created_at := now();
  v_new.updated_at := now();

  insert into public.proposals select v_new.*;

  insert into public.proposal_versions
    (proposal_id, version, content, fields, change_type, created_by)
  values
    (v_new.id, 1, null, private.intake_fields(v_new), 'fields_edit', p_actor_id);

  insert into public.proposal_log
    (proposal_id, event, outcome, actor_id, actor_role, to_status, detail)
  values
    (v_new.id, 'created', 'success', p_actor_id, v_role, 'draft',
     jsonb_build_object('version', 1));

  return v_new;
end;
$$;

-- Saves intake fields (fields_edit) or generated content (the other types) as a
-- new version. Editing a pending or returned proposal puts it back in draft.
create function public.save_proposal(
  p_actor_id uuid,
  p_proposal_id uuid,
  p_expected_version int,
  p_change_type text,
  p_fields jsonb default null,
  p_content jsonb default null,
  p_gaps jsonb default null,
  p_section text default null,
  p_detail jsonb default null
) returns public.proposals
language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.user_role := private.actor_role(p_actor_id);
  v_old public.proposals;
  v_new public.proposals;
begin
  v_old := private.lock_proposal(p_actor_id, v_role, p_proposal_id);

  if v_old.status not in ('draft', 'pending_approval', 'changes_requested') then
    raise exception using errcode = 'PT409',
      message = format('a proposal that is %s cannot be edited', v_old.status);
  end if;
  if p_expected_version is distinct from v_old.version then
    raise exception using errcode = 'PT409',
      message = 'the proposal has changed since it was loaded';
  end if;

  v_new := v_old;
  if p_change_type = 'fields_edit' then
    if p_content is not null or p_gaps is not null then
      raise exception using errcode = 'PT400',
        message = 'a field edit cannot change content';
    end if;
    v_new := private.apply_fields(v_old, p_fields);
  elsif p_change_type in ('generate', 'regenerate', 'manual_edit') then
    if p_fields is not null then
      raise exception using errcode = 'PT400',
        message = 'a content change cannot change fields';
    end if;
    if p_content is null or jsonb_typeof(p_content) <> 'object' then
      raise exception using errcode = 'PT400', message = 'content must be an object';
    end if;
    v_new.content := p_content;
    v_new.gaps := coalesce(p_gaps, v_old.gaps);
  else
    raise exception using errcode = 'PT400', message = 'unknown change type';
  end if;

  v_new.status := 'draft';
  v_new.version := v_old.version + 1;
  v_new.updated_at := now();

  update public.proposals set
    status = v_new.status,
    client_name = v_new.client_name,
    client_email = v_new.client_email,
    company_name = v_new.company_name,
    date_of_call = v_new.date_of_call,
    salesperson_name = v_new.salesperson_name,
    client_needs_summary = v_new.client_needs_summary,
    project_scope = v_new.project_scope,
    goals_and_objectives = v_new.goals_and_objectives,
    recommended_services = v_new.recommended_services,
    proposed_timeline = v_new.proposed_timeline,
    estimated_pricing = v_new.estimated_pricing,
    content = v_new.content,
    gaps = v_new.gaps,
    version = v_new.version,
    updated_at = v_new.updated_at
  where id = p_proposal_id;

  insert into public.proposal_versions
    (proposal_id, version, content, fields, change_type, section, created_by)
  values
    (p_proposal_id, v_new.version, v_new.content, private.intake_fields(v_new),
     p_change_type, p_section, p_actor_id);

  insert into public.proposal_log
    (proposal_id, event, outcome, actor_id, actor_role, from_status, to_status, detail)
  values
    (p_proposal_id,
     case p_change_type
       when 'generate' then 'generated'
       when 'regenerate' then 'regenerated'
       else 'edited'
     end,
     'success', p_actor_id, v_role, v_old.status, v_new.status,
     coalesce(p_detail, '{}') || jsonb_strip_nulls(jsonb_build_object(
       'version', v_new.version, 'change_type', p_change_type, 'section', p_section)));

  return v_new;
end;
$$;

create function public.transition_proposal(
  p_actor_id uuid,
  p_proposal_id uuid,
  p_to public.proposal_status,
  p_version int default null,          -- required to approve
  p_comment text default null,         -- required to request changes
  p_pdf_path text default null,        -- required for the first move to sending
  p_email_message_id text default null,
  p_error text default null,           -- required for pdf_failed, email_failed
  p_detail jsonb default null
) returns public.proposals
language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.user_role := private.actor_role(p_actor_id);
  v_old public.proposals;
  v_new public.proposals;
  v_event text;
  v_failed boolean := p_to in ('pdf_failed', 'email_failed');
begin
  v_old := private.lock_proposal(p_actor_id, v_role, p_proposal_id);

  -- Every legal move. pending_approval -> draft happens only through
  -- save_proposal.
  v_event := case
    when v_old.status = 'draft' and p_to = 'pending_approval' then 'submitted'
    when v_old.status = 'pending_approval' and p_to = 'changes_requested' then 'changes_requested'
    when v_old.status = 'pending_approval' and p_to = 'approved' then 'approved'
    when v_old.status = 'approved' and p_to = 'pdf_failed' then 'pdf_failed'
    when v_old.status = 'pdf_failed' and p_to = 'approved' then 'pdf_retry'
    when v_old.status = 'approved' and p_to = 'sending' then 'sending'
    when v_old.status = 'sending' and p_to = 'sent' then 'sent'
    when v_old.status = 'sending' and p_to = 'email_failed' then 'email_failed'
    when v_old.status = 'email_failed' and p_to = 'sending' then 'email_retry'
  end;

  if v_event is null then
    raise exception using errcode = 'PT409',
      message = format('cannot move from %s to %s', v_old.status, p_to);
  end if;
  if v_event <> 'submitted' and v_role <> 'admin' then
    raise exception using errcode = 'PT403', message = 'only an admin can do this';
  end if;

  if v_event = 'submitted' and v_old.content is null then
    raise exception using errcode = 'PT409', message = 'there is no content to submit';
  end if;
  if v_event = 'changes_requested' and coalesce(btrim(p_comment), '') = '' then
    raise exception using errcode = 'PT400', message = 'a comment is required';
  end if;
  if v_event = 'approved' and p_version is distinct from v_old.version then
    raise exception using errcode = 'PT409',
      message = 'approval must name the current version';
  end if;
  if v_failed and coalesce(btrim(p_error), '') = '' then
    raise exception using errcode = 'PT400', message = 'an error message is required';
  end if;
  if p_to = 'sending' then
    if v_old.approved_version is distinct from v_old.version then
      raise exception using errcode = 'PT409',
        message = 'this version is not approved';
    end if;
    if coalesce(btrim(coalesce(p_pdf_path, v_old.pdf_path)), '') = '' then
      raise exception using errcode = 'PT409', message = 'there is no PDF to send';
    end if;
  end if;

  update public.proposals set
    status = p_to,
    approved_version = case when v_event = 'approved' then version else approved_version end,
    approved_by = case when v_event = 'approved' then p_actor_id else approved_by end,
    approved_at = case when v_event = 'approved' then now() else approved_at end,
    pdf_path = case when p_to = 'sending' then coalesce(p_pdf_path, pdf_path) else pdf_path end,
    email_message_id = case when p_to = 'sent' then p_email_message_id else email_message_id end,
    sent_at = case when p_to = 'sent' then now() else sent_at end,
    last_error = case when v_failed then p_error end,
    updated_at = now()
  where id = p_proposal_id
  returning * into v_new;

  insert into public.proposal_log
    (proposal_id, event, outcome, actor_id, actor_role, from_status, to_status, detail)
  values
    (p_proposal_id, v_event,
     case when v_failed then 'failure' else 'success' end,
     p_actor_id, v_role, v_old.status, p_to,
     coalesce(p_detail, '{}') || jsonb_strip_nulls(jsonb_build_object(
       'version', v_old.version,
       'comment', p_comment,
       'email_message_id', p_email_message_id,
       'error', p_error)));

  return v_new;
end;
$$;

-- Records a failure that changed nothing: a failed Claude call, or a refused
-- action (its transaction rolled back, so it has to be logged separately).
-- Any known user may be the actor, so refusals on another's proposal are kept.
create function public.log_failure(
  p_actor_id uuid,
  p_proposal_id uuid,
  p_event text,
  p_detail jsonb
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.user_role := private.actor_role(p_actor_id);
  v_status public.proposal_status;
begin
  select status into v_status from public.proposals where id = p_proposal_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'proposal not found';
  end if;

  insert into public.proposal_log
    (proposal_id, event, outcome, actor_id, actor_role, from_status, to_status, detail)
  values
    (p_proposal_id, p_event, 'failure', p_actor_id, v_role, v_status, v_status, p_detail);
end;
$$;

revoke execute on function
  public.create_proposal(uuid, jsonb),
  public.save_proposal(uuid, uuid, int, text, jsonb, jsonb, jsonb, text, jsonb),
  public.transition_proposal(uuid, uuid, public.proposal_status, int, text, text, text, text, jsonb),
  public.log_failure(uuid, uuid, text, jsonb)
from public, anon, authenticated;

grant execute on function
  public.create_proposal(uuid, jsonb),
  public.save_proposal(uuid, uuid, int, text, jsonb, jsonb, jsonb, text, jsonb),
  public.transition_proposal(uuid, uuid, public.proposal_status, int, text, text, text, text, jsonb),
  public.log_failure(uuid, uuid, text, jsonb)
to service_role;
