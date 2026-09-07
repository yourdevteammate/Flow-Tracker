revoke all on function public.create_team(uuid, text, text, text, text, uuid[], uuid[]) from public, anon;
revoke all on function public.update_team(uuid, text, text, text, text) from public, anon;
revoke all on function public.set_team_status(uuid, public.team_status) from public, anon;
revoke all on function public.add_team_members(uuid, uuid[], public.team_role) from public, anon;
revoke all on function public.remove_team_member(uuid, uuid) from public, anon;
revoke all on function public.change_team_role(uuid, uuid, public.team_role) from public, anon;
revoke all on function public.set_project_team(uuid, uuid) from public, anon;

grant execute on function public.create_team(uuid, text, text, text, text, uuid[], uuid[]) to authenticated, service_role;
grant execute on function public.update_team(uuid, text, text, text, text) to authenticated, service_role;
grant execute on function public.set_team_status(uuid, public.team_status) to authenticated, service_role;
grant execute on function public.add_team_members(uuid, uuid[], public.team_role) to authenticated, service_role;
grant execute on function public.remove_team_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.change_team_role(uuid, uuid, public.team_role) to authenticated, service_role;
grant execute on function public.set_project_team(uuid, uuid) to authenticated, service_role;