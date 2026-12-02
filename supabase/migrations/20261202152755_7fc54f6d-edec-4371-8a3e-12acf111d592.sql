create table public.project_updates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  author_membership_id uuid references public.organization_memberships(id) on delete set null,
  author_name text,
  body text not null check (char_length(body) between 1 and 10000),
  tag text check (tag in ('on_track','at_risk','blocked')),
  source text not null default 'manual' check (source in ('manual','external')),
  external_id text,
  source_system text,
  extra jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index project_updates_ext_uq on public.project_updates (workspace_id, external_id) where external_id is not null;
create index project_updates_project_idx on public.project_updates (project_id, occurred_at desc);
create index project_updates_ws_idx on public.project_updates (workspace_id, occurred_at desc);
create index project_updates_org_idx on public.project_updates (organization_id);
create index project_updates_author_idx on public.project_updates (author_membership_id);

create table public.project_update_inbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  external_id text not null,
  raw jsonb not null,
  author_name text not null,
  body text not null,
  tag text,
  occurred_at timestamptz not null,
  source_system text,
  reason text not null,
  status text not null default 'pending' check (status in ('pending','assigned','dismissed')),
  update_id uuid references public.project_updates(id) on delete set null,
  resolved_by_membership_id uuid references public.organization_memberships(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, external_id)
);
create index project_update_inbox_ws_idx on public.project_update_inbox (workspace_id, status, created_at desc);
create index project_update_inbox_org_idx on public.project_update_inbox (organization_id);
create index project_update_inbox_upd_idx on public.project_update_inbox (update_id);
create index project_update_inbox_res_idx on public.project_update_inbox (resolved_by_membership_id);

create table public.workspace_api_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  purpose text not null default 'project_updates' check (purpose in ('project_updates')),
  key_hash text not null unique,
  last4 text not null,
  label text not null default '',
  created_by_membership_id uuid references public.organization_memberships(id) on delete set null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index workspace_api_keys_ws_idx on public.workspace_api_keys (workspace_id);
create index workspace_api_keys_org_idx on public.workspace_api_keys (organization_id);
create index workspace_api_keys_creator_idx on public.workspace_api_keys (created_by_membership_id);

create table public.integration_inbound_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  key_id uuid references public.workspace_api_keys(id) on delete set null,
  endpoint text not null default 'project_updates',
  status_code int not null,
  error_code text,
  external_id text,
  created_at timestamptz not null default now()
);
create index integration_inbound_log_ws_idx on public.integration_inbound_log (workspace_id, created_at desc);
create index integration_inbound_log_key_idx on public.integration_inbound_log (key_id, created_at desc);
create index integration_inbound_log_org_idx on public.integration_inbound_log (organization_id);

grant select on public.project_updates, public.project_update_inbox, public.workspace_api_keys, public.integration_inbound_log to authenticated;
grant all on public.project_updates, public.project_update_inbox, public.workspace_api_keys, public.integration_inbound_log to service_role;
alter table public.project_updates enable row level security;
alter table public.project_update_inbox enable row level security;
alter table public.workspace_api_keys enable row level security;
alter table public.integration_inbound_log enable row level security;

create policy project_updates_select on public.project_updates for select to authenticated
  using (private.can_view_project(project_id));
create policy project_update_inbox_select on public.project_update_inbox for select to authenticated
  using (private.has_org_role(organization_id, array['owner','manager']) and private.can_access_workspace(workspace_id));
create policy workspace_api_keys_select on public.workspace_api_keys for select to authenticated
  using (private.has_org_role(organization_id, array['owner']));
create policy integration_inbound_log_select on public.integration_inbound_log for select to authenticated
  using (organization_id is not null and private.has_org_role(organization_id, array['owner']));

alter publication supabase_realtime add table public.project_updates;

alter table public.clients add column if not exists mimas_id text;
alter table public.projects add column if not exists mimas_id text;
create unique index if not exists clients_mimas_uq on public.clients (workspace_id, mimas_id) where mimas_id is not null and deleted_at is null;
create unique index if not exists projects_mimas_uq on public.projects (workspace_id, mimas_id) where mimas_id is not null and deleted_at is null;

-- Posting
create or replace function private.can_post_project_update(_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_project_member(_project) or private.can_manage_project(_project)
$$;

create or replace function public.post_project_update(p_project_id uuid, p_body text, p_tag text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare p record; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select id, organization_id, workspace_id into p from public.projects where id = p_project_id and deleted_at is null;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_post_project_update(p.id) then
    raise exception 'Only project members, owners and managers can post updates' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 10000 then raise exception 'Write an update (up to 10,000 characters)' using errcode = '22023'; end if;
  if p_tag is not null and p_tag not in ('on_track','at_risk','blocked') then raise exception 'Invalid tag' using errcode = '22023'; end if;
  insert into public.project_updates (organization_id, workspace_id, project_id, author_membership_id, body, tag, source)
  values (p.organization_id, p.workspace_id, p.id, private.current_membership_id(p.organization_id), btrim(p_body), p_tag, 'manual')
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.edit_project_update(p_update_id uuid, p_body text, p_tag text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare u record;
begin
  select * into u from public.project_updates where id = p_update_id;
  if u.id is null then raise exception 'Update not found' using errcode = '22023'; end if;
  if u.source <> 'manual' or u.author_membership_id is distinct from private.current_membership_id(u.organization_id) then
    raise exception 'Only the author can edit their own update' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 10000 then raise exception 'Write an update (up to 10,000 characters)' using errcode = '22023'; end if;
  if p_tag is not null and p_tag not in ('on_track','at_risk','blocked') then raise exception 'Invalid tag' using errcode = '22023'; end if;
  update public.project_updates set body = btrim(p_body), tag = p_tag, updated_at = now() where id = u.id;
end $$;

create or replace function public.delete_project_update(p_update_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare u record;
begin
  select * into u from public.project_updates where id = p_update_id;
  if u.id is null then raise exception 'Update not found' using errcode = '22023'; end if;
  if not ((u.source = 'manual' and u.author_membership_id = private.current_membership_id(u.organization_id))
          or (private.has_org_role(u.organization_id, array['owner','manager']) and private.can_access_workspace(u.workspace_id))) then
    raise exception 'You cannot delete this update' using errcode = '42501';
  end if;
  delete from public.project_updates where id = u.id;
end $$;

-- Keys
create or replace function public.create_workspace_api_key(p_workspace_id uuid, p_label text default '')
returns table(key_id uuid, api_key text) language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_key text; v_id uuid;
begin
  select organization_id into v_org from public.workspaces where id = p_workspace_id;
  if v_org is null or not private.has_org_role(v_org, array['owner']) or not private.can_access_workspace(p_workspace_id) then
    raise exception 'Only owners can manage API keys' using errcode = '42501';
  end if;
  v_key := 'ftk_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.workspace_api_keys (organization_id, workspace_id, key_hash, last4, label, created_by_membership_id)
  values (v_org, p_workspace_id, encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), right(v_key, 4), left(coalesce(p_label, ''), 80),
          private.current_membership_id(v_org))
  returning id into v_id;
  return query select v_id, v_key;
end $$;

create or replace function public.revoke_workspace_api_key(p_key_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare k record;
begin
  select * into k from public.workspace_api_keys where id = p_key_id;
  if k.id is null or not private.has_org_role(k.organization_id, array['owner']) then
    raise exception 'Only owners can manage API keys' using errcode = '42501';
  end if;
  update public.workspace_api_keys set revoked_at = coalesce(revoked_at, now()) where id = k.id;
end $$;

-- Unmatched queue
create or replace function public.assign_unmatched_update(p_inbox_id uuid, p_project_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare i record; p record; v_id uuid;
begin
  select * into i from public.project_update_inbox where id = p_inbox_id for update;
  if i.id is null then raise exception 'Update not found' using errcode = '22023'; end if;
  if not (private.has_org_role(i.organization_id, array['owner','manager']) and private.can_access_workspace(i.workspace_id)) then
    raise exception 'Only owners and managers can assign updates' using errcode = '42501';
  end if;
  if i.status <> 'pending' then raise exception 'This update was already handled' using errcode = '22023'; end if;
  select id into p from public.projects where id = p_project_id and workspace_id = i.workspace_id and deleted_at is null;
  if p.id is null then raise exception 'Project is not in this workspace' using errcode = '22023'; end if;
  insert into public.project_updates (organization_id, workspace_id, project_id, author_name, body, tag, source, external_id, source_system, extra, occurred_at)
  values (i.organization_id, i.workspace_id, p.id, i.author_name, i.body, i.tag, 'external', i.external_id, i.source_system, i.raw->'extra', i.occurred_at)
  returning id into v_id;
  update public.project_update_inbox set status = 'assigned', update_id = v_id, resolved_at = now(),
    resolved_by_membership_id = private.current_membership_id(i.organization_id) where id = i.id;
  return v_id;
end $$;

create or replace function public.dismiss_unmatched_update(p_inbox_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare i record;
begin
  select * into i from public.project_update_inbox where id = p_inbox_id for update;
  if i.id is null then raise exception 'Update not found' using errcode = '22023'; end if;
  if not (private.has_org_role(i.organization_id, array['owner','manager']) and private.can_access_workspace(i.workspace_id)) then
    raise exception 'Only owners and managers can dismiss updates' using errcode = '42501';
  end if;
  update public.project_update_inbox set status = 'dismissed', resolved_at = now(),
    resolved_by_membership_id = private.current_membership_id(i.organization_id) where id = i.id and status = 'pending';
end $$;

-- Service ingest (server route only, service role)
create or replace function public.service_log_inbound(p_key_hash text, p_status int, p_error text, p_external_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare k record;
begin
  select * into k from public.workspace_api_keys where key_hash = p_key_hash;
  insert into public.integration_inbound_log (organization_id, workspace_id, key_id, status_code, error_code, external_id)
  values (k.organization_id, k.workspace_id, k.id, p_status, left(p_error, 200), left(p_external_id, 200));
end $$;

create or replace function public.service_ingest_project_update(p_key_hash text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k record; v_ext text; v_proj jsonb; v_pid uuid; v_cnt int; v_reason text; v_id uuid; v_occ timestamptz; v_tag text;
begin
  select * into k from public.workspace_api_keys where key_hash = p_key_hash and revoked_at is null;
  if k.id is null then
    insert into public.integration_inbound_log (status_code, error_code, external_id) values (401, 'unauthorized', left(p_payload->>'external_id', 200));
    return jsonb_build_object('code', 401, 'status', 'unauthorized');
  end if;
  if (select count(*) from public.integration_inbound_log l where l.key_id = k.id and l.created_at > now() - interval '1 minute') >= 120 then
    insert into public.integration_inbound_log (organization_id, workspace_id, key_id, status_code, error_code, external_id)
    values (k.organization_id, k.workspace_id, k.id, 429, 'rate_limited', left(p_payload->>'external_id', 200));
    return jsonb_build_object('code', 429, 'status', 'rate_limited');
  end if;
  update public.workspace_api_keys set last_used_at = now() where id = k.id;
  v_ext := p_payload->>'external_id';
  v_tag := nullif(p_payload->>'tag', '');
  v_occ := coalesce((p_payload->>'occurred_at')::timestamptz, now());

  select id into v_id from public.project_updates where workspace_id = k.workspace_id and external_id = v_ext;
  if v_id is not null then
    insert into public.integration_inbound_log (organization_id, workspace_id, key_id, status_code, external_id) values (k.organization_id, k.workspace_id, k.id, 200, v_ext);
    return jsonb_build_object('code', 200, 'status', 'duplicate', 'update_id', v_id);
  end if;
  select id into v_id from public.project_update_inbox where workspace_id = k.workspace_id and external_id = v_ext;
  if v_id is not null then
    insert into public.integration_inbound_log (organization_id, workspace_id, key_id, status_code, external_id) values (k.organization_id, k.workspace_id, k.id, 200, v_ext);
    return jsonb_build_object('code', 200, 'status', 'duplicate', 'unmatched_id', v_id);
  end if;

  v_proj := p_payload->'project';
  if v_proj ? 'id' then
    select id into v_pid from public.projects where id = (v_proj->>'id')::uuid and workspace_id = k.workspace_id and deleted_at is null;
    if v_pid is null then v_reason := 'No project with this id in the workspace'; end if;
  elsif v_proj ? 'mimas_id' then
    select id into v_pid from public.projects where mimas_id = v_proj->>'mimas_id' and workspace_id = k.workspace_id and deleted_at is null;
    if v_pid is null then v_reason := 'No project with this Mimas ID'; end if;
  else
    select count(*), min(id::text)::uuid into v_cnt, v_pid from public.projects
     where lower(name) = lower(btrim(v_proj->>'name')) and workspace_id = k.workspace_id and deleted_at is null;
    if v_cnt = 0 then v_reason := 'No project with this name'; v_pid := null;
    elsif v_cnt > 1 then v_reason := 'Several projects share this name'; v_pid := null; end if;
  end if;

  if v_pid is null then
    insert into public.project_update_inbox (organization_id, workspace_id, external_id, raw, author_name, body, tag, occurred_at, source_system, reason)
    values (k.organization_id, k.workspace_id, v_ext, p_payload, p_payload->>'author_name', p_payload->>'body', v_tag, v_occ, p_payload->>'source_system', v_reason)
    on conflict (workspace_id, external_id) do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.project_update_inbox where workspace_id = k.workspace_id and external_id = v_ext;
      return jsonb_build_object('code', 200, 'status', 'duplicate', 'unmatched_id', v_id);
    end if;
    insert into public.integration_inbound_log (organization_id, workspace_id, key_id, status_code, error_code, external_id) values (k.organization_id, k.workspace_id, k.id, 202, 'unmatched', v_ext);
    return jsonb_build_object('code', 202, 'status', 'unmatched', 'unmatched_id', v_id, 'reason', v_reason);
  end if;

  insert into public.project_updates (organization_id, workspace_id, project_id, author_name, body, tag, source, external_id, source_system, extra, occurred_at)
  values (k.organization_id, k.workspace_id, v_pid, p_payload->>'author_name', p_payload->>'body', v_tag, 'external', v_ext,
          p_payload->>'source_system', p_payload->'extra', v_occ)
  on conflict (workspace_id, external_id) where external_id is not null do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.project_updates where workspace_id = k.workspace_id and external_id = v_ext;
    return jsonb_build_object('code', 200, 'status', 'duplicate', 'update_id', v_id);
  end if;
  insert into public.integration_inbound_log (organization_id, workspace_id, key_id, status_code, external_id) values (k.organization_id, k.workspace_id, k.id, 201, v_ext);
  return jsonb_build_object('code', 201, 'status', 'created', 'update_id', v_id);
end $$;

revoke all on function public.post_project_update(uuid, text, text), public.edit_project_update(uuid, text, text), public.delete_project_update(uuid),
  public.create_workspace_api_key(uuid, text), public.revoke_workspace_api_key(uuid), public.assign_unmatched_update(uuid, uuid),
  public.dismiss_unmatched_update(uuid), public.service_ingest_project_update(text, jsonb), public.service_log_inbound(text, int, text, text) from public, anon;
grant execute on function public.post_project_update(uuid, text, text), public.edit_project_update(uuid, text, text), public.delete_project_update(uuid),
  public.create_workspace_api_key(uuid, text), public.revoke_workspace_api_key(uuid), public.assign_unmatched_update(uuid, uuid),
  public.dismiss_unmatched_update(uuid) to authenticated, service_role;
revoke all on function public.service_ingest_project_update(text, jsonb), public.service_log_inbound(text, int, text, text) from authenticated;
grant execute on function public.service_ingest_project_update(text, jsonb), public.service_log_inbound(text, int, text, text) to service_role;