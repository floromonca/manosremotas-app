-- Adds provider approval for partner-completed assignments.
-- Partner completion means the partner says the work is done.
-- Provider approval means the owning company accepts the partner completion.

alter table public.work_order_partner_assignments
add column if not exists approved_at timestamptz;

alter table public.work_order_partner_assignments
drop constraint if exists work_order_partner_assignments_status_check;

alter table public.work_order_partner_assignments
add constraint work_order_partner_assignments_status_check
check (
  assignment_status = any (
    array[
      'pending'::text,
      'accepted'::text,
      'in_progress'::text,
      'completed'::text,
      'approved'::text,
      'cancelled'::text
    ]
  )
);

create or replace function public.approve_work_order_partner_assignment(
  p_partner_assignment_id uuid
)
returns table (
  partner_assignment_id uuid,
  assignment_status text,
  accepted_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  approved_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update public.work_order_partner_assignments wopa
     set assignment_status = 'approved',
         approved_at = coalesce(wopa.approved_at, now()),
         updated_at = now()
   where wopa.partner_assignment_id = p_partner_assignment_id
     and wopa.assignment_status = 'completed'
     and public.app_is_company_member(wopa.company_id)
   returning
     wopa.partner_assignment_id,
     wopa.assignment_status,
     wopa.accepted_at,
     wopa.started_at,
     wopa.completed_at,
     wopa.approved_at,
     wopa.updated_at;

  if not found then
    raise exception 'Partner assignment not found, not completed, or not accessible for this provider.';
  end if;
end;
$$;

revoke all on function public.approve_work_order_partner_assignment(uuid) from public;
grant execute on function public.approve_work_order_partner_assignment(uuid) to authenticated;
