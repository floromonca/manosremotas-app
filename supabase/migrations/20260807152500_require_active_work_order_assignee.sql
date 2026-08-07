-- A Work Order may only be newly assigned/reassigned to an active member
-- of the same company.
--
-- Existing historical assignments are preserved when a member is later
-- deactivated. The guard only validates INSERT assignments and actual
-- changes to assigned_to.

create or replace function public.require_active_work_order_assignee()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  -- Unassigned Work Orders are valid.
  if new.assigned_to is null then
    return new;
  end if;

  -- On UPDATE, preserve historical assignments when assigned_to did not change.
  if tg_op = 'UPDATE'
     and new.assigned_to is not distinct from old.assigned_to
  then
    return new;
  end if;

  if not exists (
    select 1
    from public.company_members cm
    where cm.company_id = new.company_id
      and cm.user_id = new.assigned_to
      and coalesce(cm.active, true) = true
  ) then
    raise exception
      'Assigned technician must be an active member of this company';
  end if;

  return new;
end;
$function$;

drop trigger if exists work_orders_require_active_assignee
on public.work_orders;

create trigger work_orders_require_active_assignee
before insert or update of assigned_to
on public.work_orders
for each row
execute function public.require_active_work_order_assignee();
