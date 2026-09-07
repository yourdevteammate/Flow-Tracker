
create or replace function private.storage_task_id(_name text)
returns uuid language plpgsql immutable set search_path = public as $$
begin
  return nullif(split_part(_name, '/', 2), '')::uuid;
exception when others then
  return null;
end; $$;
