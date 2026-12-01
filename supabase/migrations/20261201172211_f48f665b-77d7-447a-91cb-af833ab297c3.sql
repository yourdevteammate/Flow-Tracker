LOCK TABLE public.active_timers IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE t record; prior_sub text := current_setting('request.jwt.claim.sub',true);
BEGIN
 FOR t IN SELECT ranked.id,m.user_id FROM (SELECT id,organization_membership_id,row_number() OVER (PARTITION BY organization_membership_id ORDER BY started_at DESC,id DESC) AS rn FROM public.active_timers) ranked JOIN public.organization_memberships m ON m.id=ranked.organization_membership_id WHERE ranked.rn>1 LOOP
   PERFORM set_config('request.jwt.claim.sub',t.user_id::text,true);
   PERFORM public.stop_timer(t.id,true);
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub',coalesce(prior_sub,''),true);
END; $$;
CREATE UNIQUE INDEX uniq_active_timer_per_company_member ON public.active_timers(organization_membership_id);
CREATE OR REPLACE FUNCTION public.stop_timer(p_timer_id uuid,p_billable boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE t record; ctx record; v_seconds bigint; v_entry uuid; v_ended timestamptz := now(); v_date date; v_note text;
BEGIN
 SELECT * INTO t FROM public.active_timers WHERE id=p_timer_id FOR UPDATE;
 IF t.id IS NULL THEN RAISE EXCEPTION 'Timer not found' USING errcode='42501'; END IF;
 ctx := private.require_time_context(t.workspace_id);
 IF t.organization_membership_id<>ctx.membership_id THEN RAISE EXCEPTION 'You can only stop your own timer' USING errcode='42501'; END IF;
 v_note:=t.note;
 IF v_ended>t.started_at+interval '6 hours' THEN
   v_ended:=t.started_at+interval '6 hours';
   v_note:=coalesce(nullif(t.note,'') || ' · ','') || 'Auto-stopped after 6 hours';
 END IF;
 v_seconds:=least(21600,greatest(1,floor(extract(epoch FROM (v_ended-t.started_at)))::bigint));
 v_date:=(t.started_at AT TIME ZONE coalesce((SELECT w.timezone FROM public.workspaces w WHERE w.id=t.workspace_id),'UTC'))::date;
 PERFORM private.assert_period_open(t.workspace_id,ctx.membership_id,v_date);
 INSERT INTO public.time_entries(organization_id,workspace_id,organization_membership_id,project_id,task_id,entry_date,started_at,ended_at,duration_seconds,description,note,source,billable,approval_status,created_by)
 VALUES(t.organization_id,t.workspace_id,t.organization_membership_id,t.project_id,t.task_id,v_date,t.started_at,v_ended,v_seconds,t.description,v_note,'timer',coalesce(p_billable,true),'draft',auth.uid()) RETURNING id INTO v_entry;
 DELETE FROM public.active_timers WHERE id=p_timer_id;
 PERFORM private.time_audit(t.organization_id,t.workspace_id,ctx.membership_id,'time_entry',v_entry,'timer.stopped',null,jsonb_build_object('duration_seconds',v_seconds));
 RETURN jsonb_build_object('id',v_entry,'duration_seconds',v_seconds);
END; $$;
CREATE OR REPLACE FUNCTION public.start_timer(p_workspace_id uuid,p_project_id uuid DEFAULT NULL,p_task_id uuid DEFAULT NULL,p_description text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE ctx record; v_project uuid; v_id uuid; v_today date; v_previous uuid;
BEGIN
 ctx:=private.require_time_context(p_workspace_id);
 PERFORM 1 FROM public.organization_memberships WHERE id=ctx.membership_id FOR UPDATE;
 v_project:=private.validate_time_target(ctx.organization_id,ctx.workspace_id,p_project_id,p_task_id);
 v_today:=(now() AT TIME ZONE coalesce((SELECT w.timezone FROM public.workspaces w WHERE w.id=p_workspace_id),'UTC'))::date;
 IF private.time_period_locked(ctx.workspace_id,ctx.membership_id,v_today) THEN RAISE EXCEPTION 'This week has been submitted for approval, so new time cannot be tracked into it' USING errcode='42501'; END IF;
 FOR v_previous IN SELECT id FROM public.active_timers WHERE organization_membership_id=ctx.membership_id ORDER BY started_at LOOP
   PERFORM public.stop_timer(v_previous,true);
 END LOOP;
 INSERT INTO public.active_timers(organization_id,workspace_id,organization_membership_id,project_id,task_id,description,started_at)
 VALUES(ctx.organization_id,ctx.workspace_id,ctx.membership_id,v_project,p_task_id,nullif(btrim(coalesce(p_description,'')),''),now()) RETURNING id INTO v_id;
 PERFORM private.time_audit(ctx.organization_id,ctx.workspace_id,ctx.membership_id,'active_timer',v_id,'timer.started',null,jsonb_build_object('project_id',v_project,'task_id',p_task_id));
 RETURN jsonb_build_object('id',v_id);
END; $$;