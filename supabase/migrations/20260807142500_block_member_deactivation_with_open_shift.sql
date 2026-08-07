-- Prevent deactivating a company member while they still have an open shift.
--
-- Historical member rows are preserved with active = false, but operationally
-- a member must close their current shift before access can be deactivated.

create or replace function public.prevent_member_deactivation_with_open_shift()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  -- Only enforce the transition active -> inactive.
  if old.active = true
     and new.active = false
  then
    if exists (
      select 1
      from public.shifts s
      where s.company_id = old.company_id
        and s.user_id = old.user_id
        and s.check_out_at is null
    ) then
      raise exception
        'Cannot deactivate member while they have an open shift';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists company_members_block_deactivation_with_open_shift
on public.company_members;

create trigger company_members_block_deactivation_with_open_shift
before update of active
on public.company_members
for each row
execute function public.prevent_member_deactivation_with_open_shift();
