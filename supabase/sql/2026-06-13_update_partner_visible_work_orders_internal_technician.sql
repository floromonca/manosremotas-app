-- Updates partner-visible Work Orders to include partner internal technician assignment.
-- This remains operational-only.
-- It does not expose prices, invoices, margins, payroll, costs, rates, or billing data.

drop function if exists public.get_partner_visible_work_orders(uuid);

create function public.get_partner_visible_work_orders(
  p_partner_company_id uuid
)
returns table (
  partner_assignment_id uuid,
  work_order_id uuid,
  work_order_number text,
  provider_company_id uuid,
  partner_company_id uuid,
  job_type text,
  description text,
  priority text,
  scheduled_for timestamptz,
  work_order_status text,
  service_address text,
  assignment_status text,
  scope_summary text,
  partner_instructions text,
  assigned_at timestamptz,
  accepted_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  approved_at timestamptz,
  assigned_technician_id uuid,
  assigned_technician_at timestamptz,
  assigned_technician_by uuid,
  assigned_technician_name text,
  work_order_created_at timestamptz,
  assignment_created_at timestamptz,
  assignment_updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.app_is_company_member(p_partner_company_id) then
    raise exception 'Access denied for partner company.';
  end if;

  return query
  select
    wopa.partner_assignment_id,
    wo.work_order_id,
    wo.work_order_number,
    wopa.company_id as provider_company_id,
    wopa.partner_company_id,
    wo.job_type,
    wo.description,
    wo.priority,
    wo.scheduled_for,
    wo.status as work_order_status,
    wo.service_address,
    wopa.assignment_status,
    wopa.scope_summary,
    wopa.partner_instructions,
    wopa.assigned_at,
    wopa.accepted_at,
    wopa.started_at,
    wopa.completed_at,
    wopa.approved_at,
    wopa.assigned_technician_id,
    wopa.assigned_technician_at,
    wopa.assigned_technician_by,
    coalesce(
      nullif(cm.full_name, ''),
      nullif(p.full_name, ''),
      null
    ) as assigned_technician_name,
    wo.created_at as work_order_created_at,
    wopa.created_at as assignment_created_at,
    wopa.updated_at as assignment_updated_at
  from public.work_order_partner_assignments wopa
  join public.work_orders wo
    on wo.work_order_id = wopa.work_order_id
  left join public.company_members cm
    on cm.company_id = wopa.partner_company_id
   and cm.user_id = wopa.assigned_technician_id
  left join public.profiles p
    on p.user_id = wopa.assigned_technician_id
  where wopa.partner_company_id = p_partner_company_id
    and wopa.assignment_status in (
      'pending',
      'accepted',
      'in_progress',
      'completed',
      'approved'
    )
  order by
    coalesce(wo.scheduled_for, wo.created_at) desc,
    wopa.created_at desc;
end;
$$;

revoke all on function public.get_partner_visible_work_orders(uuid) from public;
grant execute on function public.get_partner_visible_work_orders(uuid) to authenticated;
