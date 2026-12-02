create table public.member_rates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  monthly_rate numeric(14,2) not null check (monthly_rate > 0),
  currency text not null,
  effective_from date not null,
  effective_to date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.member_rates to authenticated;
grant all on public.member_rates to service_role;
alter table public.member_rates enable row level security;
create policy member_rates_owner_select on public.member_rates for select to authenticated
  using (private.has_org_role(organization_id, array['owner']));
create policy member_rates_owner_insert on public.member_rates for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner']));
create policy member_rates_owner_update on public.member_rates for update to authenticated
  using (private.has_org_role(organization_id, array['owner']))
  with check (private.has_org_role(organization_id, array['owner']));
create policy member_rates_owner_delete on public.member_rates for delete to authenticated
  using (private.has_org_role(organization_id, array['owner']));
create index member_rates_member_from_idx on public.member_rates (membership_id, effective_from);

create or replace function private.validate_member_rate()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.currency := upper(btrim(new.currency));
  if new.currency !~ '^[A-Z]{3}$' then raise exception 'Currency must be a 3-letter code'; end if;
  if not exists (select 1 from public.organization_memberships m
                 where m.id = new.membership_id and m.organization_id = new.organization_id) then
    raise exception 'Member does not belong to this organization';
  end if;
  new.effective_from := date_trunc('month', new.effective_from)::date;
  if new.effective_to is not null then
    new.effective_to := (date_trunc('month', new.effective_to) + interval '1 month - 1 day')::date;
    if new.effective_to < new.effective_from then raise exception 'End month must be on or after the start month'; end if;
  end if;
  if exists (select 1 from public.member_rates r
             where r.membership_id = new.membership_id and r.id <> new.id
               and daterange(r.effective_from, coalesce(r.effective_to, 'infinity'::date), '[]')
                   && daterange(new.effective_from, coalesce(new.effective_to, 'infinity'::date), '[]')) then
    raise exception 'This rate overlaps another rate for the same person; set an end month on the earlier rate first';
  end if;
  return new;
end $$;
create trigger member_rates_validate before insert or update on public.member_rates
  for each row execute function private.validate_member_rate();

alter table public.expenses add column if not exists vendor text;

create or replace function private.cost_ws_currency(_workspace uuid)
returns text language sql stable security definer set search_path = '' as $$
  select upper(coalesce(nullif(w.currency, ''), nullif(o.default_currency, ''), 'USD'))
  from public.workspaces w join public.organizations o on o.id = w.organization_id where w.id = _workspace
$$;

create or replace function private.cost_owner_org(_workspace uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select w.organization_id into v_org from public.workspaces w where w.id = _workspace;
  if v_org is null or not private.can_access_workspace(_workspace)
     or not private.has_org_role(v_org, array['owner']) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  return v_org;
end $$;

create or replace function public.project_costs(p_workspace_id uuid, p_year int)
returns table(project_id uuid, project_name text, project_type public.project_type, project_archived boolean,
  client_id uuid, client_name text, month date, labor_cost numeric, tech_cost numeric, total_cost numeric,
  currency text, skipped_rate_count int)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_cur text; v_from date; v_to date; v_skipped int;
begin
  v_org := private.cost_owner_org(p_workspace_id);
  v_cur := private.cost_ws_currency(p_workspace_id);
  v_from := make_date(p_year, 1, 1); v_to := make_date(p_year, 12, 31);
  select count(*)::int into v_skipped from public.member_rates r
   where r.organization_id = v_org and r.currency <> v_cur
     and r.effective_from <= v_to and coalesce(r.effective_to, v_to) >= v_from;
  return query
  with hrs as (
    select e.organization_membership_id mid, date_trunc('month', e.entry_date)::date mo,
           e.project_id pid, e.workspace_id wid, sum(e.duration_seconds)::numeric secs
    from public.time_entries e
    where e.organization_id = v_org and e.deleted_at is null and e.entry_date between v_from and v_to
    group by 1, 2, 3, 4
  ),
  tot as (select mid, mo, sum(secs) secs from hrs group by 1, 2),
  rate as (
    select t.mid, t.mo, (
      select r.monthly_rate from public.member_rates r
      where r.membership_id = t.mid and r.currency = v_cur and r.effective_from <= t.mo
        and (r.effective_to is null or r.effective_to >= (t.mo + interval '1 month - 1 day')::date)
      order by r.effective_from desc limit 1) amt
    from tot t
  ),
  labor as (
    select h.pid, h.mo, sum(coalesce(ra.amt, 0) * h.secs / nullif(t.secs, 0)) amt
    from hrs h join tot t on t.mid = h.mid and t.mo = h.mo
    join rate ra on ra.mid = h.mid and ra.mo = h.mo
    where h.wid = p_workspace_id
    group by 1, 2
  ),
  tech as (
    select x.project_id pid, date_trunc('month', x.expense_date)::date mo, sum(x.amount) amt
    from public.expenses x
    where x.workspace_id = p_workspace_id and x.count_as_cost and x.project_id is not null
      and x.expense_date between v_from and v_to
    group by 1, 2
  ),
  keys as (select pid, mo from labor union select pid, mo from tech)
  select k.pid, coalesce(p.name, 'Unallocated (no project)'), p.project_type,
    coalesce(p.deleted_at is not null or p.status = 'archived', false),
    c.id, c.name, k.mo,
    round(coalesce(l.amt, 0), 2), round(coalesce(t.amt, 0), 2),
    round(coalesce(l.amt, 0) + coalesce(t.amt, 0), 2), v_cur, v_skipped
  from keys k
  left join labor l on l.pid is not distinct from k.pid and l.mo = k.mo
  left join tech t on t.pid is not distinct from k.pid and t.mo = k.mo
  left join public.projects p on p.id = k.pid
  left join public.clients c on c.id = p.client_id
  where coalesce(l.amt, 0) + coalesce(t.amt, 0) <> 0;
end $$;

create or replace function public.project_cost_breakdown(p_workspace_id uuid, p_project_id uuid, p_month date)
returns table(membership_id uuid, member_name text, monthly_rate numeric, project_hours numeric,
  total_hours numeric, fraction numeric, labor_cost numeric)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_cur text; v_ms date; v_me date;
begin
  v_org := private.cost_owner_org(p_workspace_id);
  v_cur := private.cost_ws_currency(p_workspace_id);
  v_ms := date_trunc('month', p_month)::date; v_me := (v_ms + interval '1 month - 1 day')::date;
  return query
  with tot as (
    select e.organization_membership_id mid, sum(e.duration_seconds)::numeric secs,
           sum(e.duration_seconds) filter (where e.workspace_id = p_workspace_id
             and e.project_id is not distinct from p_project_id)::numeric psecs
    from public.time_entries e
    where e.organization_id = v_org and e.deleted_at is null and e.entry_date between v_ms and v_me
    group by 1
  )
  select t.mid, coalesce(nullif(btrim(pr.full_name), ''), pr.email, 'Unknown'), ra.amt,
    round(t.psecs / 3600, 2), round(t.secs / 3600, 2), round(t.psecs / nullif(t.secs, 0), 4),
    round(coalesce(ra.amt, 0) * t.psecs / nullif(t.secs, 0), 2)
  from tot t
  join public.organization_memberships m on m.id = t.mid
  left join public.profiles pr on pr.id = m.user_id
  left join lateral (
    select r.monthly_rate amt from public.member_rates r
    where r.membership_id = t.mid and r.currency = v_cur and r.effective_from <= v_ms
      and (r.effective_to is null or r.effective_to >= v_me)
    order by r.effective_from desc limit 1) ra on true
  where coalesce(t.psecs, 0) > 0
  order by 7 desc nulls last;
end $$;

revoke all on function public.project_costs(uuid, int) from public, anon;
revoke all on function public.project_cost_breakdown(uuid, uuid, date) from public, anon;
grant execute on function public.project_costs(uuid, int) to authenticated, service_role;
grant execute on function public.project_cost_breakdown(uuid, uuid, date) to authenticated, service_role;