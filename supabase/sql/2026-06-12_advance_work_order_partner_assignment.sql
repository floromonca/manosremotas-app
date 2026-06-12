-- Allows a partner company member to advance execution status for an accepted assignment.
-- This controls partner execution state without modifying the provider-owned Work Order.

create or replace function public.advance_work_order_partner_assignment(
  p_partner_assignment_id uuid,
  p_next_status text
)
returns table (
  partner_assignment_id uuid,
  assignment_status text,
  accepted_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next_status text;
begin
  v_next_status := lower(trim(coalesce(p_next_status, '')));

  if v_next_status not in ('in_progress', 'completed') then
    raise exception 'Invalid partner assignment status. Use in_progress or completed.';
  end if;

  if v_next_status = 'in_progress' then
    return query
    update public.work_order_partner_assignments wopa
       set assignment_status = 'in_progress',
           started_at = coalesce(wopa.started_at, now()),
           updated_at = now()
     where wopa.partner_assignment_id = p_partner_assignment_id
       and wopa.assignment_status = 'accepted'
       and public.app_is_company_member(wopa.partner_company_id)
     returning
       wopa.partner_assignment_id,
       wopa.assignment_status,
       wopa.accepted_at,
       wopa.started_at,
       wopa.completed_at,
       wopa.updated_at;

    if not found then
      raise exception 'Partner assignment not found, not accepted, or not accessible for this user.';
    end if;

    return;
  end if;

  if v_next_status = 'completed' then
    return query
    update public.work_order_partner_assignments wopa
       set assignment_status = 'completed',
           completed_at = coalesce(wopa.completed_at, now()),
           updated_at = now()
     where wopa.partner_assignment_id = p_partner_assignment_id
       and wopa.assignment_status = 'in_progress'
       and public.app_is_company_member(wopa.partner_company_id)
     returning
       wopa.partner_assignment_id,
       wopa.assignment_status,
       wopa.accepted_at,
       wopa.started_at,
       wopa.completed_at,
       wopa.updated_at;

    if not found then
      raise exception 'Partner assignment not found, not in progress, or not accessible for this user.';
    end if;

    return;
  end if;
end;
$$;

revoke all on function public.advance_work_order_partner_assignment(uuid, text) from public;
grant execute on function public.advance_work_order_partner_assignment(uuid, text) to authenticated;
