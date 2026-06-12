-- Allows a partner company member to accept or decline a pending Work Order assignment.
-- This keeps partner writes behind a controlled RPC instead of opening broad table updates.

create or replace function public.respond_to_work_order_partner_assignment(
  p_partner_assignment_id uuid,
  p_response text
)
returns table (
  partner_assignment_id uuid,
  assignment_status text,
  accepted_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_response text;
begin
  v_response := lower(trim(coalesce(p_response, '')));

  if v_response not in ('accepted', 'cancelled') then
    raise exception 'Invalid partner assignment response. Use accepted or cancelled.';
  end if;

  return query
  update public.work_order_partner_assignments wopa
     set assignment_status = v_response,
         accepted_at = case
           when v_response = 'accepted' then coalesce(wopa.accepted_at, now())
           else wopa.accepted_at
         end,
         cancelled_at = case
           when v_response = 'cancelled' then coalesce(wopa.cancelled_at, now())
           else wopa.cancelled_at
         end,
         updated_at = now()
   where wopa.partner_assignment_id = p_partner_assignment_id
     and wopa.assignment_status = 'pending'
     and public.app_is_company_member(wopa.partner_company_id)
   returning
     wopa.partner_assignment_id,
     wopa.assignment_status,
     wopa.accepted_at,
     wopa.cancelled_at,
     wopa.updated_at;

  if not found then
    raise exception 'Partner assignment not found, not pending, or not accessible for this user.';
  end if;
end;
$$;

revoke all on function public.respond_to_work_order_partner_assignment(uuid, text) from public;
grant execute on function public.respond_to_work_order_partner_assignment(uuid, text) to authenticated;
