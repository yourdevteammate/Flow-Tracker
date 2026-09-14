create table public.workspace_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  apps jsonb not null default '{"clients":true,"invoices":true,"expenses":true,"timecards":true,"timeoff":true,"planner":true}'::jsonb,
  tracking jsonb not null default '{"allowWithoutTask":true,"requireEstimate":false,"preventAfterEstimate":false,"maxDailyHours":12,"maxWeeklyHours":60,"autoStopHours":10,"normalDayMin":7,"normalDayMax":9}'::jsonb,
  team jsonb not null default '{"approvalsEnabled":true,"editWindowDays":null}'::jsonb,
  billing jsonb not null default '{"defaultTax":0,"dueDays":14,"rounding":0}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.workspace_settings to authenticated;
grant all on public.workspace_settings to service_role;
alter table public.workspace_settings enable row level security;
create policy workspace_settings_select on public.workspace_settings for select to authenticated using (private.is_org_member(organization_id));
create policy workspace_settings_insert on public.workspace_settings for insert to authenticated with check (private.has_org_role(organization_id, array['owner','admin']) and private.can_access_workspace(workspace_id));
create policy workspace_settings_update on public.workspace_settings for update to authenticated using (private.has_org_role(organization_id, array['owner','admin'])) with check (private.has_org_role(organization_id, array['owner','admin']) and private.can_access_workspace(workspace_id));
create policy workspace_settings_delete on public.workspace_settings for delete to authenticated using (private.has_org_role(organization_id, array['owner','admin']));
create trigger set_workspace_settings_updated_at before update on public.workspace_settings for each row execute function public.set_updated_at();

insert into public.workspace_settings (workspace_id, organization_id)
select w.id, w.organization_id from public.workspaces w where w.deleted_at is null
on conflict (workspace_id) do nothing;