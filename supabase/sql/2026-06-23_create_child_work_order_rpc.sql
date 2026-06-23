-- 2026-06-23_create_child_work_order_rpc.sql
-- Securely creates a child Work Order in a connected company from a parent Work Order.
-- Parent company can trigger the operation only if the user has parent admin/office permission
-- and there is an active company relationship to the child company.

create or replace function public.create_child_work_order_from_parent(
  p_parent_work_order_id uuid,
  p_parent_company_id uuid,
  p_child_company_id uuid,
  p_relationship_id uuid,
  p_job_type text,
  p_description text,
  p_priority text,
  p_scheduled_for timestamptz,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_service_address text
)
returns table (
  child_work_order_id uuid,
  child_work_order_number text,
  link_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_work_order_number text;
  v_child_work_order_id uuid;
  v_link_id uuid;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if not public.is_company_role(
    p_parent_company_id,
    array['owner', 'admin', 'office_staff']
  ) then
    raise exception 'Not authorized to create child Work Orders for this parent company';
  end if;

  if not exists (
    select 1
    from public.work_orders wo
    where wo.work_order_id = p_parent_work_order_id
      and wo.company_id = p_parent_company_id
  ) then
    raise exception 'Parent Work Order does not belong to the parent company';
  end if;

  if not exists (
    select 1
    from public.company_relationships cr
    where cr.relationship_id = p_relationship_id
      and cr.company_id = p_parent_company_id
      and cr.related_company_id = p_child_company_id
      and cr.status = 'active'
      and cr.relationship_type in ('partner', 'subcontractor')
  ) then
    raise exception 'Active connected company relationship was not found';
  end if;

  if p_parent_company_id = p_child_company_id then
    raise exception 'Child company must be different from parent company';
  end if;

  v_work_order_number := public.allocate_next_work_order_number(p_child_company_id);

  if v_work_order_number is null or btrim(v_work_order_number) = '' then
    raise exception 'Could not allocate child Work Order number';
  end if;

  insert into public.work_orders (
    company_id,
    work_order_number,
    job_type,
    description,
    status,
    priority,
    scheduled_for,
    customer_name,
    customer_email,
    customer_phone,
    service_address,
    created_by
  )
  values (
    p_child_company_id,
    v_work_order_number,
    nullif(btrim(coalesce(p_job_type, '')), ''),
    nullif(btrim(coalesce(p_description, '')), ''),
    'new',
    coalesce(nullif(btrim(coalesce(p_priority, '')), ''), 'medium'),
    p_scheduled_for,
    nullif(btrim(coalesce(p_customer_name, '')), ''),
    nullif(btrim(coalesce(p_customer_email, '')), ''),
    nullif(btrim(coalesce(p_customer_phone, '')), ''),
    nullif(btrim(coalesce(p_service_address, '')), ''),
    v_user_id
  )
  returning work_order_id into v_child_work_order_id;

  insert into public.work_order_child_links (
    parent_work_order_id,
    child_work_order_id,
    parent_company_id,
    child_company_id,
    relationship_id,
    created_by,
    status
  )
  values (
    p_parent_work_order_id,
    v_child_work_order_id,
    p_parent_company_id,
    p_child_company_id,
    p_relationship_id,
    v_user_id,
    'active'
  )
  returning work_order_child_links.link_id into v_link_id;

  child_work_order_id := v_child_work_order_id;
  child_work_order_number := v_work_order_number;
  link_id := v_link_id;

  return next;
end;
$$;

revoke all on function public.create_child_work_order_from_parent(
  uuid, uuid, uuid, uuid, text, text, text, timestamptz, text, text, text, text
) from public;

grant execute on function public.create_child_work_order_from_parent(
  uuid, uuid, uuid, uuid, text, text, text, timestamptz, text, text, text, text
) to authenticated;
