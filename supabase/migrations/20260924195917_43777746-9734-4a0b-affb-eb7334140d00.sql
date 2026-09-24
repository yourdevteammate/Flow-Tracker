-- lovable-cron-fallback-reviewed: time-based expiry of forgotten timers when no client is open; tiny indexed query
create extension if not exists pg_cron;

CREATE OR REPLACE FUNCTION public.stop_timer(p_timer_id uuid, p_billable boolean DEFAULT true)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare t record; ctx record; v_seconds bigint; v_entry uuid; v_ended timestamptz := now(); v_date date; v_note text;
begin
  select * into t from public.active_timers where id = p_timer_id;
  if t.id is null then raise exception 'Timer not found' using errcode='42501'; end if;
  ctx := private.require_time_context(t.workspace_id);
  if t.organization_membership_id <> ctx.membership_id then
    raise exception 'You can only stop your own timer' using errcode='42501';
  end if;
  v_note := t.note;
  if v_ended > t.started_at + interval '6 hours' then
    v_ended := t.started_at + interval '6 hours';
    v_note := coalesce(nullif(t.note,'') || ' · ', '') || 'Auto-stopped after 6 hours';
  end if;
  v_seconds := least(21600, greatest(1, floor(extract(epoch from (v_ended - t.started_at)))::bigint));
  v_date := (t.started_at at time zone coalesce((select w.timezone from public.workspaces w where w.id = t.workspace_id), 'UTC'))::date;
  perform private.assert_period_open(t.workspace_id, ctx.membership_id, v_date);
  insert into public.time_entries (organization_id, workspace_id, organization_membership_id, project_id, task_id,
    entry_date, started_at, ended_at, duration_seconds, description, note, source, billable, approval_status, created_by)
  values (t.organization_id, t.workspace_id, t.organization_membership_id, t.project_id, t.task_id,
    v_date, t.started_at, v_ended, v_seconds, t.description, v_note, 'timer', coalesce(p_billable, true), 'draft', auth.uid())
  returning id into v_entry;
  delete from public.active_timers where id = p_timer_id;
  perform private.time_audit(t.organization_id, t.workspace_id, ctx.membership_id, 'time_entry', v_entry, 'timer.stopped', null,
    jsonb_build_object('duration_seconds', v_seconds));
  return jsonb_build_object('id', v_entry, 'duration_seconds', v_seconds);
end; $function$;

CREATE OR REPLACE FUNCTION public.auto_stop_expired_timers()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare t record; v_entry uuid; v_date date; v_user uuid; n int := 0;
begin
  for t in select * from public.active_timers where started_at <= now() - interval '6 hours' for update skip locked loop
    begin
      select m.user_id into v_user from public.organization_memberships m where m.id = t.organization_membership_id;
      v_date := (t.started_at at time zone coalesce((select w.timezone from public.workspaces w where w.id = t.workspace_id), 'UTC'))::date;
      insert into public.time_entries (organization_id, workspace_id, organization_membership_id, project_id, task_id,
        entry_date, started_at, ended_at, duration_seconds, description, note, source, billable, approval_status, created_by)
      values (t.organization_id, t.workspace_id, t.organization_membership_id, t.project_id, t.task_id,
        v_date, t.started_at, t.started_at + interval '6 hours', 21600, t.description,
        coalesce(nullif(t.note,'') || ' · ', '') || 'Auto-stopped after 6 hours', 'timer', true, 'draft', v_user)
      returning id into v_entry;
      delete from public.active_timers where id = t.id;
      insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, new_values)
      values (t.organization_id, t.workspace_id, t.organization_membership_id, 'time_entry', v_entry, 'timer.auto_stopped',
        jsonb_build_object('duration_seconds', 21600));
      n := n + 1;
    exception when others then
      raise warning 'auto-stop failed for timer %: %', t.id, sqlerrm;
    end;
  end loop;
  return n;
end; $function$;

revoke all on function public.auto_stop_expired_timers() from public, anon, authenticated;
grant execute on function public.auto_stop_expired_timers() to service_role;

select cron.schedule('auto-stop-expired-timers', '*/5 * * * *', $$select public.auto_stop_expired_timers();$$);