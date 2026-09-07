
-- Task id lives in the second path segment: {organization_id}/{task_id}/{file}
create or replace function private.storage_task_id(_name text)
returns uuid language plpgsql immutable as $$
begin
  return nullif(split_part(_name, '/', 2), '')::uuid;
exception when others then
  return null;
end; $$;

drop policy if exists task_attachments_objects_select on storage.objects;
create policy task_attachments_objects_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'task-attachments'
    and private.storage_task_id(name) is not null
    and private.can_view_task(private.storage_task_id(name))
  );

drop policy if exists task_attachments_objects_insert on storage.objects;
create policy task_attachments_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'task-attachments'
    and private.storage_task_id(name) is not null
    and private.can_collaborate_task(private.storage_task_id(name))
  );

drop policy if exists task_attachments_objects_update on storage.objects;
create policy task_attachments_objects_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'task-attachments'
    and private.storage_task_id(name) is not null
    and private.can_collaborate_task(private.storage_task_id(name))
  )
  with check (
    bucket_id = 'task-attachments'
    and private.storage_task_id(name) is not null
    and private.can_collaborate_task(private.storage_task_id(name))
  );

drop policy if exists task_attachments_objects_delete on storage.objects;
create policy task_attachments_objects_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'task-attachments'
    and private.storage_task_id(name) is not null
    and (
      owner = auth.uid()
      or private.can_manage_task(private.storage_task_id(name))
    )
  );
