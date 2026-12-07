set local role authenticated;
do $$
declare v_owner record; v_other record; v_payload jsonb; v_denied boolean; v_prior text := current_setting('request.jwt.claim.sub',true);
begin
 for v_owner in select m.user_id,m.organization_id,w.id workspace_id from public.organization_memberships m join public.workspaces w on w.organization_id=m.organization_id where m.role='owner' and m.status='active' and w.deleted_at is null and w.status='active' loop
  perform set_config('request.jwt.claim.sub',v_owner.user_id::text,true);
  begin
   v_payload := public.company_overview(v_owner.workspace_id,current_date,date_trunc('week',current_date)::date);
   if jsonb_typeof(v_payload->'projects') <> 'array' or jsonb_typeof(v_payload->'members') <> 'array' then raise exception 'Overview shape invalid'; end if;
  exception when insufficient_privilege then
   -- An owner without access to this workspace must also be denied.
   if exists (select 1 from public.workspace_memberships wm join public.organization_memberships m on m.id=wm.organization_membership_id where wm.workspace_id=v_owner.workspace_id and m.user_id=v_owner.user_id and wm.status='active') then raise; end if;
  end;
 end loop;
 perform set_config('request.jwt.claim.sub',coalesce(v_prior,''),true);
end $$;
reset role;
-- Use the migration role to enumerate identities, then invoke the same definer with each real subject.
do $$
declare v_row record; v_payload jsonb; v_denied boolean; v_prior text := current_setting('request.jwt.claim.sub',true); v_n integer := 0;
begin
 for v_row in select m.user_id,w.id workspace_id from public.organization_memberships m join public.workspaces w on w.organization_id=m.organization_id where m.status='active' and m.role in ('manager','member','guest') and w.deleted_at is null loop
  perform set_config('request.jwt.claim.sub',v_row.user_id::text,true);
  v_denied := false;
  begin v_payload := public.company_overview(v_row.workspace_id,current_date,date_trunc('week',current_date)::date);
  exception when insufficient_privilege then v_denied := true; end;
  if not v_denied then raise exception 'Non-owner dashboard access allowed'; end if;
  v_n := v_n+1;
 end loop;
 for v_row in select m.user_id,w.id workspace_id from public.organization_memberships m cross join public.workspaces w where m.status='active' and m.role='owner' and w.deleted_at is null and not exists(select 1 from public.organization_memberships x where x.user_id=m.user_id and x.organization_id=w.organization_id and x.status='active' and x.role='owner') loop
  perform set_config('request.jwt.claim.sub',v_row.user_id::text,true);
  v_denied := false;
  begin v_payload := public.company_overview(v_row.workspace_id,current_date,date_trunc('week',current_date)::date);
  exception when insufficient_privilege then v_denied := true; end;
  if not v_denied then raise exception 'Cross-organization dashboard access allowed'; end if;
 end loop;
 perform set_config('request.jwt.claim.sub','',true);
 v_denied := false;
 begin v_payload := public.company_overview('5111b920-45a1-4c8a-8ca3-9eb9065955a0',current_date,current_date);
 exception when insufficient_privilege then v_denied := true; end;
 if not v_denied then raise exception 'Unauthenticated dashboard access allowed'; end if;
 perform set_config('request.jwt.claim.sub',coalesce(v_prior,''),true);
 raise notice 'Dashboard non-owner and tenant checks passed for % non-owner workspace pairs',v_n;
end $$;
