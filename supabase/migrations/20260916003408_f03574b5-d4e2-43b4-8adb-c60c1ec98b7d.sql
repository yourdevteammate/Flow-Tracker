delete from public.profiles p
where not exists (select 1 from auth.users u where u.id = p.id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare _invite record; _email text;
begin
  _email := lower(nullif(trim(coalesce(new.email, '')), ''));

  -- Remove leftover profile rows whose auth account no longer exists,
  -- so a re-signup with the same email is not blocked.
  if _email is not null then
    delete from public.profiles p
     where lower(p.email) = _email
       and p.id <> new.id
       and not exists (select 1 from auth.users u where u.id = p.id);
  end if;

  insert into public.profiles (id, full_name, display_name, timezone, locale, email)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(coalesce(new.email, 'member@unknown'), '@', 1)
    ),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'timezone', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'locale', '')), ''),
    _email
  )
  on conflict (id) do update set email = coalesce(public.profiles.email, excluded.email);

  select * into _invite from public.platform_admin_invites where email = _email;

  if _invite.id is not null then
    insert into public.platform_admins (user_id, role, status)
    values (new.id, _invite.role, 'active')
    on conflict (user_id) do nothing;
  end if;

  return new;
end;
$function$;