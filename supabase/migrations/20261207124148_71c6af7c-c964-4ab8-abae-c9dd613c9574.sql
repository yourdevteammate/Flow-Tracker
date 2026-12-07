do $$
declare r record; v_payload jsonb; v_count integer; v_checked integer := 0; v_prior text := current_setting('request.jwt.claim.sub',true);
begin
 for r in select distinct m.user_id,m.organization_id,w.id workspace_id from public.organization_memberships m join public.workspaces w on w.organization_id=m.organization_id join public.workspace_memberships wm on wm.workspace_id=w.id and wm.organization_membership_id=m.id and wm.status='active' where m.role='owner' and m.status='active' and w.deleted_at is null loop
  perform set_config('request.jwt.claim.sub',r.user_id::text,true);
  execute 'set local role authenticated';
  v_payload := public.company_overview(r.workspace_id,current_date,date_trunc('week',current_date)::date);
  execute 'reset role';
  select count(*) into v_count from public.projects p where p.workspace_id=r.workspace_id and p.organization_id=r.organization_id and p.deleted_at is null and p.status<>'archived';
  if jsonb_array_length(v_payload->'projects') <> v_count then raise exception 'Owner project count mismatch'; end if;
  if not(v_payload ? 'tracking_now') or jsonb_typeof(v_payload->'members') <> 'array' then raise exception 'Invalid owner summary'; end if;
  v_checked := v_checked+1;
 end loop;
 if v_checked=0 then raise exception 'No owner access checks ran'; end if;
 perform set_config('request.jwt.claim.sub',coalesce(v_prior,''),true);
 raise notice 'Verified % owner workspace summaries through authenticated access',v_checked;
end $$;