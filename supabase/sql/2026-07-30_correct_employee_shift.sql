begin;

create table if not exists public.employee_shift_corrections (
  shift_correction_id uuid primary key default gen_random_uuid(),

  shift_id uuid not null
    references public.shifts(shift_id)
    on delete restrict,

  company_id uuid not null,
  employee_user_id uuid not null,

  previous_check_in_at timestamptz not null,
  previous_check_out_at timestamptz null,

  corrected_check_in_at timestamptz not null,
  corrected_check_out_at timestamptz not null,

  correction_reason text not null
    check (nullif(btrim(correction_reason), '') is not null),

  corrected_by uuid not null,
  corrected_at timestamptz not null default now(),

  constraint employee_shift_corrections_changed_time
    check (
      corrected_check_in_at is distinct from previous_check_in_at
      or corrected_check_out_at is distinct from previous_check_out_at
    ),

  constraint employee_shift_corrections_valid_range
    check (
      corrected_check_out_at > corrected_check_in_at
      and corrected_check_out_at
        < corrected_check_in_at + interval '24 hours'
    )
);

comment on table public.employee_shift_corrections is
  'Immutable audit history for administrator corrections to recorded employee shifts.';

create index if not exists employee_shift_corrections_shift_idx
on public.employee_shift_corrections (
  shift_id,
  corrected_at desc
);

create index if not exists employee_shift_corrections_company_idx
on public.employee_shift_corrections (
  company_id,
  corrected_at desc
);

create or replace function public.protect_employee_shift_correction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception
    'Employee shift correction history is immutable.';
end;
$$;

drop trigger if exists employee_shift_corrections_protect
on public.employee_shift_corrections;

create trigger employee_shift_corrections_protect
before update or delete
on public.employee_shift_corrections
for each row
execute function public.protect_employee_shift_correction();

alter table public.employee_shift_corrections
enable row level security;

drop policy if exists employee_shift_corrections_admin_select
on public.employee_shift_corrections;

create policy employee_shift_corrections_admin_select
on public.employee_shift_corrections
for select
to authenticated
using (
  public.app_is_company_role(
    company_id,
    array['owner', 'admin']
  )
);

create or replace function public.correct_employee_shift(
  p_shift_id uuid,
  p_corrected_check_in_at timestamptz,
  p_corrected_check_out_at timestamptz,
  p_correction_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_shift public.shifts%rowtype;
  v_reason text;
  v_correction_id uuid;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication is required.';
  end if;

  if p_shift_id is null then
    raise exception 'Shift is required.';
  end if;

  v_reason := nullif(btrim(p_correction_reason), '');

  if v_reason is null then
    raise exception 'A correction reason is required.';
  end if;

  if
    p_corrected_check_in_at is null
    or p_corrected_check_out_at is null
  then
    raise exception
      'Corrected check-in and check-out are required.';
  end if;

  if p_corrected_check_out_at <= p_corrected_check_in_at then
    raise exception
      'Corrected check-out must be after corrected check-in.';
  end if;

  if
    p_corrected_check_out_at
      >= p_corrected_check_in_at + interval '24 hours'
  then
    raise exception
      'A corrected shift must be shorter than 24 hours.';
  end if;

  select *
  into v_shift
  from public.shifts
  where shift_id = p_shift_id
  for update;

  if not found then
    raise exception 'Employee shift was not found.';
  end if;

  if not public.app_is_company_role(
    v_shift.company_id,
    array['owner', 'admin']
  ) then
    raise exception
      'Only a company owner or administrator can correct an employee shift.';
  end if;

  if exists (
    select 1
    from public.employee_payment_period_shifts
    where shift_id = v_shift.shift_id
  ) then
    raise exception
      'This shift has already been used in an employee payment approval and cannot be corrected.';
  end if;

  if
    p_corrected_check_in_at is not distinct from v_shift.check_in_at
    and p_corrected_check_out_at is not distinct from v_shift.check_out_at
  then
    raise exception
      'The corrected shift times must differ from the recorded times.';
  end if;

  insert into public.employee_shift_corrections (
    shift_id,
    company_id,
    employee_user_id,
    previous_check_in_at,
    previous_check_out_at,
    corrected_check_in_at,
    corrected_check_out_at,
    correction_reason,
    corrected_by
  )
  values (
    v_shift.shift_id,
    v_shift.company_id,
    v_shift.user_id,
    v_shift.check_in_at,
    v_shift.check_out_at,
    p_corrected_check_in_at,
    p_corrected_check_out_at,
    v_reason,
    v_user_id
  )
  returning shift_correction_id
  into v_correction_id;

  update public.shifts
  set
    check_in_at = p_corrected_check_in_at,
    check_out_at = p_corrected_check_out_at
  where shift_id = v_shift.shift_id;

  return v_correction_id;
end;
$$;

revoke all
on function public.correct_employee_shift(
  uuid,
  timestamptz,
  timestamptz,
  text
)
from public;

grant execute
on function public.correct_employee_shift(
  uuid,
  timestamptz,
  timestamptz,
  text
)
to authenticated;

-- Employees may continue updating their own recorded shifts.
-- Owner/admin corrections to another employee's shift must use the
-- audited correct_employee_shift function.
drop policy if exists shifts_update_own_or_admin
on public.shifts;

drop policy if exists shifts_update_own
on public.shifts;

create policy shifts_update_own
on public.shifts
for update
to authenticated
using (
  user_id = auth.uid()
  and public.app_is_company_member(company_id)
)
with check (
  user_id = auth.uid()
  and public.app_is_company_member(company_id)
);

commit;
