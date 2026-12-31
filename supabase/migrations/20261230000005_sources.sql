-- Meeting notes (PLAN.md sections 5 to 7). A proposal started from notes is
-- created together with its source and both log rows, or not at all.

-- The values Prompt A proposed, with the passage supporting each. Null when the
-- pre-fill failed; an empty object when nothing was found.
alter table public.source_materials add column suggestions jsonb;

create function public.create_proposal_from_notes(
  p_actor_id uuid,
  p_fields jsonb,
  p_kind text,
  p_extracted_text text,
  p_file_name text default null,
  p_storage_path text default null,
  p_suggestions jsonb default null,
  p_detail jsonb default null
) returns public.proposals
language plpgsql security definer set search_path = ''
as $$
declare
  v_new public.proposals;
begin
  if coalesce(btrim(p_extracted_text), '') = '' then
    raise exception using errcode = 'PT400', message = 'the notes are empty';
  end if;
  -- Checks the actor and writes the version and the "created" log row.
  v_new := public.create_proposal(p_actor_id, p_fields);

  insert into public.source_materials
    (proposal_id, kind, file_name, storage_path, extracted_text, suggestions)
  values
    (v_new.id, p_kind, p_file_name, p_storage_path, p_extracted_text, p_suggestions);

  insert into public.proposal_log
    (proposal_id, event, outcome, actor_id, actor_role, from_status, to_status, detail)
  values
    (v_new.id, 'notes_added', 'success', p_actor_id, private.actor_role(p_actor_id),
     v_new.status, v_new.status,
     coalesce(p_detail, '{}') || jsonb_strip_nulls(jsonb_build_object(
       'kind', p_kind, 'file_name', p_file_name)));

  return v_new;
end;
$$;

revoke execute on function
  public.create_proposal_from_notes(uuid, jsonb, text, text, text, text, jsonb, jsonb)
from public, anon, authenticated;

grant execute on function
  public.create_proposal_from_notes(uuid, jsonb, text, text, text, text, jsonb, jsonb)
to service_role;
