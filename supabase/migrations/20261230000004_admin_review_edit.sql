-- save_proposal: an admin's edit keeps a pending proposal pending_approval
-- (PLAN.md section 4). Everything else is unchanged, including the grants.

create or replace function public.save_proposal(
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

  -- An admin editing during review keeps the proposal in the queue. The version
  -- still changes, so approval has to name what was saved.
  v_new.status := case
    when v_old.status = 'pending_approval' and v_role = 'admin' then 'pending_approval'
    else 'draft'
  end;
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
