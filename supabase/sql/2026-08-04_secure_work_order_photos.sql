-- ============================================================
-- Secure Work Order photo mutations
-- Date: 2026-08-04
--
-- Rules:
-- - owner/admin/office_staff may manage Work Order photos.
-- - tech may upload/delete only while:
--     * the Work Order is assigned to them; and
--     * they have an open shift in the same company.
-- - tech may delete only photos/files they uploaded.
-- - Storage path must be:
--     company_id/work_order_id/file_name
-- ============================================================

begin;

-- ============================================================
-- 1. Shared authorization helper
-- ============================================================

create or replace function public.app_can_manage_work_order_photos(
  p_company_id uuid,
  p_work_order_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_user_id uuid;
begin
  v_user_id := auth.uid();

  if v_user_id is null
     or p_company_id is null
     or p_work_order_id is null then
    return false;
  end if;

  if public.app_is_company_role(
    p_company_id,
    array['owner', 'admin', 'office_staff']
  ) then
    return exists (
      select 1
      from public.work_orders work_order
      where work_order.work_order_id = p_work_order_id
        and work_order.company_id = p_company_id
    );
  end if;

  if not public.app_is_company_role(
    p_company_id,
    array['tech']
  ) then
    return false;
  end if;

  return exists (
    select 1
    from public.work_orders work_order
    where work_order.work_order_id = p_work_order_id
      and work_order.company_id = p_company_id
      and work_order.assigned_to = v_user_id
      and exists (
        select 1
        from public.shifts shift
        where shift.company_id = p_company_id
          and shift.user_id = v_user_id
          and shift.check_out_at is null
      )
  );
end;
$function$;

revoke all
on function public.app_can_manage_work_order_photos(uuid, uuid)
from public;

grant execute
on function public.app_can_manage_work_order_photos(uuid, uuid)
to authenticated;

-- ============================================================
-- 2. Validate a Storage object path safely
-- ============================================================

create or replace function public.app_can_manage_work_order_photo_path(
  p_object_name text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, storage
as $function$
declare
  v_folders text[];
  v_company_id uuid;
  v_work_order_id uuid;
begin
  if nullif(btrim(coalesce(p_object_name, '')), '') is null then
    return false;
  end if;

  v_folders := storage.foldername(p_object_name);

  if coalesce(array_length(v_folders, 1), 0) < 2 then
    return false;
  end if;

  if v_folders[1] !~
       '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
     or v_folders[2] !~
       '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
  then
    return false;
  end if;

  v_company_id := v_folders[1]::uuid;
  v_work_order_id := v_folders[2]::uuid;

  return public.app_can_manage_work_order_photos(
    v_company_id,
    v_work_order_id
  );
exception
  when others then
    return false;
end;
$function$;

revoke all
on function public.app_can_manage_work_order_photo_path(text)
from public;

grant execute
on function public.app_can_manage_work_order_photo_path(text)
to authenticated;

-- ============================================================
-- 3. Defense-in-depth trigger for the metadata table
-- ============================================================

create or replace function public.trg_work_order_photos_guardrails()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_company_id uuid;
  v_work_order_id uuid;
  v_uploaded_by uuid;
  v_is_admin boolean;
begin
  if tg_op = 'DELETE' then
    v_company_id := old.company_id;
    v_work_order_id := old.work_order_id;
    v_uploaded_by := old.uploaded_by;
  else
    v_company_id := new.company_id;
    v_work_order_id := new.work_order_id;
    v_uploaded_by := new.uploaded_by;
  end if;

  v_is_admin := public.app_is_company_role(
    v_company_id,
    array['owner', 'admin', 'office_staff']
  );

  if v_is_admin then
    if not exists (
      select 1
      from public.work_orders work_order
      where work_order.work_order_id = v_work_order_id
        and work_order.company_id = v_company_id
    ) then
      raise exception
        'The Work Order does not belong to the selected company.';
    end if;

    if tg_op = 'DELETE' then
      return old;
    end if;

    return new;
  end if;

  if v_uploaded_by is distinct from auth.uid() then
    raise exception
      'Technicians may manage only their own Work Order photos.';
  end if;

  if not public.app_can_manage_work_order_photos(
    v_company_id,
    v_work_order_id
  ) then
    raise exception
      'An assigned Work Order and active shift are required to manage photos.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$function$;

drop trigger if exists
trg_work_order_photos_guardrails
on public.work_order_photos;

create trigger trg_work_order_photos_guardrails
before insert or delete
on public.work_order_photos
for each row
execute function public.trg_work_order_photos_guardrails();

-- ============================================================
-- 4. Replace Work Order photo table mutation policies
-- ============================================================

drop policy if exists
work_order_photos_insert_company_members
on public.work_order_photos;

create policy work_order_photos_insert_authorized
on public.work_order_photos
for insert
to authenticated
with check (
  uploaded_by = auth.uid()
  and public.app_can_manage_work_order_photos(
    company_id,
    work_order_id
  )
);

drop policy if exists
work_order_photos_delete_company_members
on public.work_order_photos;

create policy work_order_photos_delete_authorized
on public.work_order_photos
for delete
to authenticated
using (
  public.app_is_company_role(
    company_id,
    array['owner', 'admin', 'office_staff']
  )
  or (
    uploaded_by = auth.uid()
    and public.app_can_manage_work_order_photos(
      company_id,
      work_order_id
    )
  )
);

-- Existing SELECT and UPDATE policies remain unchanged.

-- ============================================================
-- 5. Replace insecure Storage upload policy
-- ============================================================

drop policy if exists
"Allow authenticated uploads 120fggs_0"
on storage.objects;

create policy work_order_photos_storage_insert_authorized
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'work-order-photos'
  and public.app_can_manage_work_order_photo_path(name)
);

-- ============================================================
-- 6. Add controlled Storage delete policy
-- ============================================================

drop policy if exists
work_order_photos_storage_delete_authorized
on storage.objects;

create policy work_order_photos_storage_delete_authorized
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'work-order-photos'
  and public.app_can_manage_work_order_photo_path(name)
  and (
    public.app_is_company_role(
      ((storage.foldername(name))[1])::uuid,
      array['owner', 'admin', 'office_staff']
    )
    or owner_id::text = auth.uid()::text
  )
);

commit;
