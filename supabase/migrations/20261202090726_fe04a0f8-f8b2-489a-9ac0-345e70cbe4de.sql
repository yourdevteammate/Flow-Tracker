-- 1. Project type
CREATE TYPE public.project_type AS ENUM ('client','internal');
ALTER TABLE public.projects
  ADD COLUMN project_type public.project_type NOT NULL DEFAULT 'internal',
  ADD COLUMN lead_membership_id uuid NULL REFERENCES public.organization_memberships(id) ON DELETE SET NULL,
  ADD COLUMN github_url text NULL,
  ADD COLUMN github_owner text NULL,
  ADD COLUMN github_repo text NULL;
CREATE INDEX projects_lead_membership_id_idx ON public.projects (lead_membership_id);
CREATE INDEX projects_type_idx ON public.projects (organization_id, project_type);

UPDATE public.projects SET project_type = CASE WHEN client_id IS NOT NULL THEN 'client'::public.project_type ELSE 'internal'::public.project_type END;

-- 2. Validation trigger: type/client rule, lead eligibility, GitHub parsing
CREATE OR REPLACE FUNCTION private.validate_project_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
declare v_url text; v_m text[];
begin
  -- Legacy inserts (templates, older callers) that pass only a client derive the type.
  if tg_op = 'INSERT' and new.client_id is not null and new.project_type = 'internal' then
    new.project_type := 'client';
  end if;

  if new.project_type = 'client' and new.client_id is null then
    raise exception 'A client project must have a client selected' using errcode = '22023';
  end if;
  if new.project_type = 'internal' and new.client_id is not null then
    raise exception 'An internal project cannot have a client' using errcode = '22023';
  end if;
  if new.client_id is not null and (tg_op = 'INSERT' or new.client_id is distinct from old.client_id) and not exists (
    select 1 from public.clients c where c.id = new.client_id and c.organization_id = new.organization_id
  ) then
    raise exception 'Client does not belong to this organization' using errcode = '22023';
  end if;

  if new.lead_membership_id is not null and (tg_op = 'INSERT' or new.lead_membership_id is distinct from old.lead_membership_id) then
    if not exists (
      select 1 from public.organization_memberships m
      where m.id = new.lead_membership_id and m.organization_id = new.organization_id and m.status = 'active'
    ) or (tg_op = 'UPDATE' and not private.project_member_eligible(new.id, new.lead_membership_id)) then
      raise exception 'Project lead must be an active member of this workspace' using errcode = '22023';
    end if;
  end if;

  v_url := nullif(btrim(coalesce(new.github_url, '')), '');
  if v_url is null then
    new.github_url := null; new.github_owner := null; new.github_repo := null;
  else
    v_url := regexp_replace(v_url, '/+$', '');
    v_url := regexp_replace(v_url, '\.git$', '');
    v_m := regexp_match(v_url, '^https://github\.com/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/([A-Za-z0-9._-]{1,100})$');
    if v_m is null or v_m[2] in ('.', '..') then
      raise exception 'GitHub link must look like https://github.com/owner/repo' using errcode = '22023';
    end if;
    new.github_owner := v_m[1];
    new.github_repo := v_m[2];
    new.github_url := 'https://github.com/' || v_m[1] || '/' || v_m[2];
  end if;
  return new;
end; $$;

CREATE TRIGGER projects_validate_fields
BEFORE INSERT OR UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION private.validate_project_fields();

-- 3. Create project with type / lead / GitHub (replaces old signature; trailing params are optional)
DROP FUNCTION public.create_project(uuid,text,text,uuid,uuid,uuid,uuid[],project_visibility,project_status,date,date,text,text,bigint);
CREATE FUNCTION public.create_project(
  p_workspace_id uuid, p_name text, p_description text DEFAULT NULL, p_team_id uuid DEFAULT NULL,
  p_client_id uuid DEFAULT NULL, p_owner_membership_id uuid DEFAULT NULL, p_member_ids uuid[] DEFAULT '{}',
  p_visibility public.project_visibility DEFAULT 'workspace', p_status public.project_status DEFAULT 'active',
  p_start_date date DEFAULT NULL, p_due_date date DEFAULT NULL, p_color text DEFAULT NULL, p_icon text DEFAULT NULL,
  p_estimated_minutes bigint DEFAULT NULL,
  p_project_type public.project_type DEFAULT NULL, p_lead_membership_id uuid DEFAULT NULL, p_github_url text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
declare
  v_org uuid; v_actor uuid; v_owner uuid; v_project uuid; v_member uuid; v_type public.project_type;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select organization_id into v_org from public.workspaces where id = p_workspace_id and deleted_at is null;
  if v_org is null then raise exception 'Workspace not found' using errcode = '22023'; end if;

  v_actor := private.current_membership_id(v_org);
  if v_actor is null then raise exception 'Not a member of this organization' using errcode = '42501'; end if;
  if not private.can_create_project(v_org, p_workspace_id) then
    raise exception 'You do not have permission to create projects here' using errcode = '42501';
  end if;

  if coalesce(p_name, '') = '' then raise exception 'Project name is required' using errcode = '22023'; end if;
  if p_status = 'archived' then raise exception 'Projects cannot be created archived' using errcode = '22023'; end if;
  if p_start_date is not null and p_due_date is not null and p_due_date < p_start_date then
    raise exception 'Due date cannot be before the start date' using errcode = '22023';
  end if;

  v_type := coalesce(p_project_type, case when p_client_id is not null then 'client'::public.project_type else 'internal'::public.project_type end);
  if v_type = 'client' and p_client_id is null then
    raise exception 'A client project must have a client selected' using errcode = '22023';
  end if;
  if v_type = 'internal' and p_client_id is not null then
    raise exception 'An internal project cannot have a client' using errcode = '22023';
  end if;
  if (p_lead_membership_id is not null or nullif(btrim(coalesce(p_github_url,'')),'') is not null)
     and not private.has_org_role(v_org, array['owner','manager']) then
    raise exception 'Only owners and managers can set the project lead or GitHub link' using errcode = '42501';
  end if;

  if p_team_id is not null and not exists (
    select 1 from public.teams t where t.id = p_team_id and t.workspace_id = p_workspace_id
      and t.organization_id = v_org and t.deleted_at is null and t.status = 'active'
  ) then raise exception 'Team does not belong to this workspace' using errcode = '22023'; end if;

  if p_client_id is not null and not exists (
    select 1 from public.clients c where c.id = p_client_id and c.workspace_id = p_workspace_id
      and c.organization_id = v_org and c.deleted_at is null
  ) then raise exception 'Client does not belong to this workspace' using errcode = '22023'; end if;

  v_owner := coalesce(p_owner_membership_id, v_actor);

  insert into public.projects (
    organization_id, workspace_id, client_id, team_id, name, description, status, visibility,
    start_date, due_date, project_owner_membership_id, color, icon, estimated_minutes,
    source_type, created_by, project_type, github_url
  ) values (
    v_org, p_workspace_id, p_client_id, p_team_id, p_name, nullif(p_description, ''), p_status, p_visibility,
    p_start_date, p_due_date, v_owner, p_color, p_icon, p_estimated_minutes,
    'internal', auth.uid(), v_type, p_github_url
  ) returning id into v_project;

  if not private.project_member_eligible(v_project, v_owner) then
    raise exception 'Project owner must be an active member with access to this workspace' using errcode = '22023';
  end if;

  if p_lead_membership_id is not null then
    if not private.project_member_eligible(v_project, p_lead_membership_id) then
      raise exception 'Project lead must be an active member of this workspace' using errcode = '22023';
    end if;
    update public.projects set lead_membership_id = p_lead_membership_id where id = v_project;
  end if;

  insert into public.project_members (project_id, organization_membership_id, project_role)
  values (v_project, v_owner, 'owner');

  foreach v_member in array coalesce(p_member_ids, '{}') loop
    if v_member <> v_owner then
      if not private.project_member_eligible(v_project, v_member) then
        raise exception 'A selected member does not have access to this workspace' using errcode = '22023';
      end if;
      insert into public.project_members (project_id, organization_membership_id, project_role)
      values (v_project, v_member, 'member')
      on conflict do nothing;
    end if;
  end loop;

  insert into public.project_sections (organization_id, workspace_id, project_id, name, position)
  values (v_org, p_workspace_id, v_project, 'To Do', 0),
         (v_org, p_workspace_id, v_project, 'In Progress', 1),
         (v_org, p_workspace_id, v_project, 'Completed', 2);

  perform private.project_audit(v_project, 'project_created', null, jsonb_build_object('name', p_name, 'status', p_status, 'visibility', p_visibility, 'project_type', v_type));

  return jsonb_build_object('project_id', v_project);
end; $function$;
REVOKE ALL ON FUNCTION public.create_project(uuid,text,text,uuid,uuid,uuid,uuid[],public.project_visibility,public.project_status,date,date,text,text,bigint,public.project_type,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_project(uuid,text,text,uuid,uuid,uuid,uuid[],public.project_visibility,public.project_status,date,date,text,text,bigint,public.project_type,uuid,text) TO authenticated, service_role;

-- 4. Update project with type / lead / GitHub
DROP FUNCTION public.update_project(uuid,text,text,project_status,project_visibility,uuid,uuid,date,date,bigint,text,text,billing_method,numeric,numeric,budget_type,numeric,budget_reset,boolean,boolean,boolean,integer[]);
CREATE FUNCTION public.update_project(
  p_project_id uuid, p_name text, p_description text DEFAULT NULL, p_status public.project_status DEFAULT NULL,
  p_visibility public.project_visibility DEFAULT NULL, p_team_id uuid DEFAULT NULL, p_client_id uuid DEFAULT NULL,
  p_start_date date DEFAULT NULL, p_due_date date DEFAULT NULL, p_estimated_minutes bigint DEFAULT NULL,
  p_color text DEFAULT NULL, p_icon text DEFAULT NULL, p_billing_method public.billing_method DEFAULT NULL,
  p_project_rate numeric DEFAULT NULL, p_fixed_fee numeric DEFAULT NULL, p_budget_type public.budget_type DEFAULT NULL,
  p_budget_limit numeric DEFAULT NULL, p_budget_reset public.budget_reset DEFAULT NULL,
  p_budget_includes_expenses boolean DEFAULT NULL, p_budget_visible_to_members boolean DEFAULT NULL,
  p_budget_prevent_tracking boolean DEFAULT NULL, p_budget_thresholds integer[] DEFAULT NULL,
  p_project_type public.project_type DEFAULT NULL,
  p_update_lead boolean DEFAULT false, p_lead_membership_id uuid DEFAULT NULL,
  p_update_github boolean DEFAULT false, p_github_url text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
declare p record; v_status public.project_status; v_visibility public.project_visibility; v_type public.project_type;
begin
  select * into p from public.projects where id = p_project_id;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_manage_project(p_project_id) then
    raise exception 'You do not have permission to edit this project' using errcode = '42501';
  end if;
  if coalesce(p_name, '') = '' then raise exception 'Project name is required' using errcode = '22023'; end if;

  v_status := coalesce(p_status, p.status);
  v_visibility := coalesce(p_visibility, p.visibility);
  if v_status = 'archived' and p.status <> 'archived' then
    raise exception 'Use archive to archive a project' using errcode = '22023';
  end if;
  if p_start_date is not null and p_due_date is not null and p_due_date < p_start_date then
    raise exception 'Due date cannot be before the start date' using errcode = '22023';
  end if;

  v_type := coalesce(p_project_type, case when p_client_id is not null then 'client'::public.project_type else 'internal'::public.project_type end);
  if v_type = 'client' and p_client_id is null then
    raise exception 'A client project must have a client selected' using errcode = '22023';
  end if;
  if v_type = 'internal' and p_client_id is not null then
    raise exception 'An internal project cannot have a client' using errcode = '22023';
  end if;

  if p_team_id is not null and not exists (
    select 1 from public.teams t where t.id = p_team_id and t.workspace_id = p.workspace_id
      and t.organization_id = p.organization_id and t.deleted_at is null and t.status = 'active'
  ) then raise exception 'Team does not belong to this workspace' using errcode = '22023'; end if;

  if p_client_id is not null and not exists (
    select 1 from public.clients c where c.id = p_client_id and c.workspace_id = p.workspace_id
      and c.organization_id = p.organization_id and c.deleted_at is null
  ) then raise exception 'Client does not belong to this workspace' using errcode = '22023'; end if;

  if v_visibility <> p.visibility and not private.can_administer_project(p_project_id) then
    raise exception 'You do not have permission to change project visibility' using errcode = '42501';
  end if;

  if ((p_update_lead and p_lead_membership_id is distinct from p.lead_membership_id)
      or (p_update_github and nullif(btrim(coalesce(p_github_url,'')),'') is distinct from p.github_url))
     and not private.has_org_role(p.organization_id, array['owner','manager']) then
    raise exception 'Only owners and managers can change the project lead or GitHub link' using errcode = '42501';
  end if;

  update public.projects set
    name = p_name,
    description = nullif(p_description, ''),
    status = v_status,
    visibility = v_visibility,
    team_id = p_team_id,
    client_id = p_client_id,
    project_type = v_type,
    start_date = p_start_date,
    due_date = p_due_date,
    estimated_minutes = p_estimated_minutes,
    color = coalesce(p_color, color),
    icon = coalesce(p_icon, icon),
    billing_method = coalesce(p_billing_method, billing_method),
    project_rate = p_project_rate,
    fixed_fee = p_fixed_fee,
    budget_type = coalesce(p_budget_type, budget_type),
    budget_limit = p_budget_limit,
    budget_reset = coalesce(p_budget_reset, budget_reset),
    budget_includes_expenses = coalesce(p_budget_includes_expenses, budget_includes_expenses),
    budget_visible_to_members = coalesce(p_budget_visible_to_members, budget_visible_to_members),
    budget_prevent_tracking = coalesce(p_budget_prevent_tracking, budget_prevent_tracking),
    budget_thresholds = coalesce(p_budget_thresholds, budget_thresholds),
    lead_membership_id = case when p_update_lead then p_lead_membership_id else lead_membership_id end,
    github_url = case when p_update_github then p_github_url else github_url end,
    updated_at = now()
  where id = p_project_id;

  perform private.project_audit(p_project_id, 'project_updated', jsonb_build_object('name', p.name), jsonb_build_object('name', p_name));
  if v_status is distinct from p.status then
    perform private.project_audit(p_project_id, 'project_status_changed', jsonb_build_object('status', p.status), jsonb_build_object('status', v_status));
  end if;
  if v_visibility is distinct from p.visibility then
    perform private.project_audit(p_project_id, 'project_visibility_changed', jsonb_build_object('visibility', p.visibility), jsonb_build_object('visibility', v_visibility));
  end if;
  if p_team_id is distinct from p.team_id then
    perform private.project_audit(p_project_id, 'project_team_changed', jsonb_build_object('team_id', p.team_id), jsonb_build_object('team_id', p_team_id));
  end if;
  if p_client_id is distinct from p.client_id or v_type is distinct from p.project_type then
    perform private.project_audit(p_project_id, 'project_client_changed', jsonb_build_object('client_id', p.client_id, 'project_type', p.project_type), jsonb_build_object('client_id', p_client_id, 'project_type', v_type));
  end if;
  if p_update_lead and p_lead_membership_id is distinct from p.lead_membership_id then
    perform private.project_audit(p_project_id, 'project_lead_changed', jsonb_build_object('lead_membership_id', p.lead_membership_id), jsonb_build_object('lead_membership_id', p_lead_membership_id));
  end if;

  return jsonb_build_object('project_id', p_project_id);
end; $function$;
REVOKE ALL ON FUNCTION public.update_project(uuid,text,text,public.project_status,public.project_visibility,uuid,uuid,date,date,bigint,text,text,public.billing_method,numeric,numeric,public.budget_type,numeric,public.budget_reset,boolean,boolean,boolean,integer[],public.project_type,boolean,uuid,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_project(uuid,text,text,public.project_status,public.project_visibility,uuid,uuid,date,date,bigint,text,text,public.billing_method,numeric,numeric,public.budget_type,numeric,public.budget_reset,boolean,boolean,boolean,integer[],public.project_type,boolean,uuid,boolean,text) TO authenticated, service_role;

-- 5. Per-user UI preferences (sort choice, collapsed sections)
CREATE TABLE public.user_ui_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  key text NOT NULL,
  value jsonb NOT NULL DEFAULT 'null'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, organization_id, key)
);
CREATE INDEX user_ui_preferences_org_idx ON public.user_ui_preferences (organization_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_ui_preferences TO authenticated;
GRANT ALL ON public.user_ui_preferences TO service_role;
ALTER TABLE public.user_ui_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own preferences" ON public.user_ui_preferences
  FOR ALL TO authenticated
  USING (user_id = auth.uid() AND private.current_membership_id(organization_id) IS NOT NULL)
  WITH CHECK (user_id = auth.uid() AND private.current_membership_id(organization_id) IS NOT NULL AND length(key) <= 100);
CREATE TRIGGER user_ui_preferences_updated_at BEFORE UPDATE ON public.user_ui_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();