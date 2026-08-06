-- Partner Assignment Internal Technician Assignment
-- Allows a partner company to assign received partner work
-- to one of its own internal technicians.
--
-- Security model:
-- - Provider owns the Work Order.
-- - Partner company owns internal technician assignment.
-- - Provider cannot assign the partner technician.
-- - Assigned technician must belong to partner_company_id.
-- - Allowed technician roles: tech, admin, owner.

alter table public.work_order_partner_assignments
add column if not exists assigned_technician_id uuid null,
add column if not exists assigned_technician_at timestamptz null,
add column if not exists assigned_technician_by uuid null;

create index if not exists work_order_partner_assignments_assigned_technician_idx
on public.work_order_partner_assignments (assigned_technician_id);

create or replace function public.assign_partner_assignment_technician(
  p_partner_assignment_id uuid,
  p_assigned_technician_id uuid
)
returns table (
  partner_assignment_id uuid,
  company_id uuid,
  partner_company_id uuid,
  assigned_technician_id uuid,
  assigned_technician_at timestamptz,
  assigned_technician_by uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
  v_member record;
begin
  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not public.app_is_company_role(
    v_assignment.partner_company_id,
    array['owner', 'admin']
  ) then
    raise exception 'Only partner company admins can assign internal technicians.';
  end if;

  select cm.user_id, cm.company_id, cm.role, cm.full_name
    into v_member
  from public.company_members cm
  where cm.company_id = v_assignment.partner_company_id
    and cm.user_id = p_assigned_technician_id
    and cm.role in ('tech', 'admin', 'owner')
  limit 1;

  if not found then
    raise exception 'Assigned technician must be a tech, admin, or owner of the partner company.';
  end if;

  update public.work_order_partner_assignments wopa
  set
    assigned_technician_id = p_assigned_technician_id,
    assigned_technician_at = now(),
    assigned_technician_by = auth.uid(),
    updated_at = now()
  where wopa.partner_assignment_id = p_partner_assignment_id;

  return query
  select
    updated_wopa.partner_assignment_id,
    updated_wopa.company_id,
    updated_wopa.partner_company_id,
    updated_wopa.assigned_technician_id,
    updated_wopa.assigned_technician_at,
    updated_wopa.assigned_technician_by
  from public.work_order_partner_assignments updated_wopa
  where updated_wopa.partner_assignment_id = p_partner_assignment_id;
end;
$$;

create or replace function public.clear_partner_assignment_technician(
  p_partner_assignment_id uuid
)
returns table (
  partner_assignment_id uuid,
  company_id uuid,
  partner_company_id uuid,
  assigned_technician_id uuid,
  assigned_technician_at timestamptz,
  assigned_technician_by uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
begin
  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not public.app_is_company_role(
    v_assignment.partner_company_id,
    array['owner', 'admin']
  ) then
    raise exception 'Only partner company admins can clear internal technician assignment.';
  end if;

  update public.work_order_partner_assignments wopa
  set
    assigned_technician_id = null,
    assigned_technician_at = null,
    assigned_technician_by = null,
    updated_at = now()
  where wopa.partner_assignment_id = p_partner_assignment_id;

  return query
  select
    updated_wopa.partner_assignment_id,
    updated_wopa.company_id,
    updated_wopa.partner_company_id,
    updated_wopa.assigned_technician_id,
    updated_wopa.assigned_technician_at,
    updated_wopa.assigned_technician_by
  from public.work_order_partner_assignments updated_wopa
  where updated_wopa.partner_assignment_id = p_partner_assignment_id;
end;
$$;

revoke all on function public.assign_partner_assignment_technician(uuid, uuid) from public;
revoke all on function public.clear_partner_assignment_technician(uuid) from public;

grant execute on function public.assign_partner_assignment_technician(uuid, uuid) to authenticated;
grant execute on function public.clear_partner_assignment_technician(uuid) to authenticated;
