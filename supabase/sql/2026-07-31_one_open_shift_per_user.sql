-- Guarantee that a user cannot have more than one open shift,
-- even across different companies, devices, tabs, or simultaneous requests.
--
-- An open shift is a row whose check_out_at is null.
--
-- This migration intentionally fails if duplicate open shifts already exist.
-- Existing data must be reviewed rather than silently altered.

do $$
declare
  v_duplicate_user_id uuid;
begin
  select shifts.user_id
  into v_duplicate_user_id
  from public.shifts
  where shifts.check_out_at is null
  group by shifts.user_id
  having count(*) > 1
  limit 1;

  if v_duplicate_user_id is not null then
    raise exception
      'Cannot enforce one open shift per user. User % currently has multiple open shifts.',
      v_duplicate_user_id;
  end if;
end;
$$;

create unique index if not exists shifts_one_open_per_user_idx
  on public.shifts (user_id)
  where check_out_at is null;

comment on index public.shifts_one_open_per_user_idx is
  'Guarantees at most one open shift per user across all companies.';
