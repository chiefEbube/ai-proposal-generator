-- Step 2 check. Paste into the Supabase SQL editor and run, after `npm run seed`.
--
-- Passed: "Success. No rows returned". Failed: an error starting "CHECK FAILED"
-- (or any other error). Everything is rolled back, so no rows are left behind.

begin;

do $$
declare
  v_admin uuid := (select id from public.profiles where role = 'admin' limit 1);
  v_sales uuid := (select id from public.profiles where role = 'salesperson' limit 1);
  v_own public.proposals;
  v_other public.proposals;
  v_count int;
begin
  if v_admin is null or v_sales is null then
    raise exception 'CHECK FAILED: seed an admin and a salesperson first';
  end if;

  v_own := public.create_proposal(v_sales, '{"client_name": "Check client"}');
  v_other := public.create_proposal(v_admin, '{"client_name": "Admin client"}');
  perform public.save_proposal(v_sales, v_own.id, 1, 'generate', p_content => '{}');
  perform public.transition_proposal(v_sales, v_own.id, 'pending_approval');

  -- A salesperson cannot approve, even through the server.
  begin
    perform public.transition_proposal(v_sales, v_own.id, 'approved', p_version => 2);
    raise exception 'CHECK FAILED: salesperson approved a proposal';
  exception when sqlstate 'PT403' then null;
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', v_sales)::text, true);
  set local role authenticated;

  select count(*) into v_count from public.proposals where id = v_own.id;
  if v_count <> 1 then
    raise exception 'CHECK FAILED: salesperson cannot see their own proposal';
  end if;

  select count(*) into v_count from (
    select id from public.proposals where id = v_other.id
    union all
    select proposal_id from public.proposal_versions where proposal_id = v_other.id
    union all
    select proposal_id from public.proposal_log where proposal_id = v_other.id
  ) as visible;
  if v_count <> 0 then
    raise exception 'CHECK FAILED: salesperson can see another user''s proposal';
  end if;

  -- Nor can a browser call the function or write to the table directly.
  begin
    perform public.transition_proposal(v_admin, v_own.id, 'approved', p_version => 2);
    raise exception 'CHECK FAILED: a client called transition_proposal';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.proposals set status = 'approved' where id = v_own.id;
    raise exception 'CHECK FAILED: a client updated a proposal';
  exception when insufficient_privilege then null;
  end;

  reset role;

  -- Updating a log row fails, even for the database owner.
  begin
    update public.proposal_log set event = 'changed' where proposal_id = v_own.id;
    raise exception 'CHECK FAILED: a log row was updated';
  exception when raise_exception then
    if sqlerrm <> 'proposal_log is append-only' then
      raise;
    end if;
  end;
end;
$$;

rollback;
