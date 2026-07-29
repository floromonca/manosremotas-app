-- Employee Payments:
-- Approve selected shifts while preserving the employee's original
-- recorded time and the administrator's approved payable time.

-- A payment period will become an approval batch.
-- Keep the existing employee/range uniqueness constraint temporarily
-- because the current UI still relies on it for upsert conflict handling.
-- It will be removed in a later migration together with the new
-- shift-selection approval workflow.

create index if not exists employee_payment_periods_employee_range_idx
on public.employee_payment_periods (
  company_id,
  employee_user_id,
  period_start,
  period_end
);


create table if not exists public.employee_payment_period_shifts (
  payment_period_shift_id uuid primary key default gen_random_uuid(),

  payment_period_id uuid not null,
  company_id uuid not null,

  shift_id uuid not null
    references public.shifts(shift_id)
    on delete restrict,

  employee_user_id uuid not null,

  original_check_in_at timestamptz not null,
  original_check_out_at timestamptz not null,
  original_hours numeric(10, 2) not null
    check (original_hours > 0),

  approved_check_in_at timestamptz not null,
  approved_check_out_at timestamptz not null,
  approved_hours numeric(10, 2) not null
    check (approved_hours > 0),

  hourly_rate numeric(12, 2) not null
    check (hourly_rate > 0),

  currency_code text not null default 'CAD'
    check (
      char_length(currency_code) = 3
      and currency_code = upper(currency_code)
    ),

  approved_amount numeric(12, 2) not null
    check (approved_amount >= 0),

  approval_mode text not null
    check (
      approval_mode in (
        'recorded_time',
        'adjusted_time'
      )
    ),

  adjustment_reason text null,

  approved_by uuid not null default auth.uid(),
  approved_at timestamptz not null default now(),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint employee_payment_period_shifts_period_company_fk
    foreign key (payment_period_id, company_id)
    references public.employee_payment_periods (
      payment_period_id,
      company_id
    )
    on delete cascade,

  constraint employee_payment_period_shifts_unique_shift
    unique (company_id, shift_id),

  constraint employee_payment_period_shifts_original_range
    check (original_check_out_at > original_check_in_at),

  constraint employee_payment_period_shifts_approved_range
    check (approved_check_out_at > approved_check_in_at),

  constraint employee_payment_period_shifts_adjustment_reason
    check (
      (
        approval_mode = 'recorded_time'
        and adjustment_reason is null
      )
      or
      (
        approval_mode = 'adjusted_time'
        and nullif(trim(adjustment_reason), '') is not null
      )
    )
);

comment on table public.employee_payment_period_shifts is
  'Selected shifts included in an employee payment approval batch. Original recorded time is preserved separately from approved payable time.';

comment on column public.employee_payment_period_shifts.original_check_in_at is
  'Immutable snapshot of the employee recorded check-in time when the shift was approved.';

comment on column public.employee_payment_period_shifts.original_check_out_at is
  'Immutable snapshot of the employee recorded check-out time when the shift was approved.';

comment on column public.employee_payment_period_shifts.approved_check_in_at is
  'Administrator-approved payable start time.';

comment on column public.employee_payment_period_shifts.approved_check_out_at is
  'Administrator-approved payable end time.';

comment on column public.employee_payment_period_shifts.adjustment_reason is
  'Required explanation when approved payable time differs from recorded time.';


create index if not exists employee_payment_period_shifts_period_idx
on public.employee_payment_period_shifts (
  payment_period_id,
  approved_check_in_at
);

create index if not exists employee_payment_period_shifts_employee_idx
on public.employee_payment_period_shifts (
  company_id,
  employee_user_id,
  approved_check_in_at desc
);


create or replace function public.validate_employee_payment_period_shift()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period public.employee_payment_periods%rowtype;
  v_shift public.shifts%rowtype;
  v_original_hours numeric(10, 2);
  v_approved_hours numeric(10, 2);
begin
  select *
  into v_period
  from public.employee_payment_periods
  where payment_period_id = new.payment_period_id
    and company_id = new.company_id
  for update;

  if not found then
    raise exception
      'Employee payment approval batch was not found for this company.';
  end if;

  if v_period.approval_status <> 'draft' then
    raise exception
      'Shifts can only be added or adjusted while the approval batch is in draft.';
  end if;

  select *
  into v_shift
  from public.shifts
  where shift_id = new.shift_id
  for share;

  if not found then
    raise exception 'The selected shift was not found.';
  end if;

  if v_shift.company_id <> new.company_id then
    raise exception
      'The selected shift does not belong to this company.';
  end if;

  if v_shift.user_id <> v_period.employee_user_id then
    raise exception
      'The selected shift does not belong to the employee in this approval batch.';
  end if;

  if new.employee_user_id <> v_period.employee_user_id then
    raise exception
      'The approval item employee must match the approval batch employee.';
  end if;

  if v_shift.check_out_at is null then
    raise exception
      'An open shift cannot be approved.';
  end if;

  if v_shift.check_out_at <= v_shift.check_in_at then
    raise exception
      'The selected shift has an invalid recorded time range.';
  end if;

  if new.approved_check_out_at <= new.approved_check_in_at then
    raise exception
      'Approved check-out must be after approved check-in.';
  end if;

  if
    new.approved_check_in_at < v_shift.check_in_at
    or new.approved_check_out_at > v_shift.check_out_at
  then
    raise exception
      'Approved payable time must remain within the employee recorded shift.';
  end if;

  v_original_hours :=
    round(
      (
        extract(
          epoch from (
            v_shift.check_out_at - v_shift.check_in_at
          )
        ) / 3600
      )::numeric,
      2
    );

  v_approved_hours :=
    round(
      (
        extract(
          epoch from (
            new.approved_check_out_at -
            new.approved_check_in_at
          )
        ) / 3600
      )::numeric,
      2
    );

  if v_approved_hours <= 0 or v_approved_hours >= 24 then
    raise exception
      'Approved shift duration must be greater than zero and less than 24 hours.';
  end if;

  new.employee_user_id := v_period.employee_user_id;

  new.original_check_in_at := v_shift.check_in_at;
  new.original_check_out_at := v_shift.check_out_at;
  new.original_hours := v_original_hours;

  new.approved_hours := v_approved_hours;

  -- The approval item inherits the frozen rate and currency
  -- from its payment approval batch.
  new.hourly_rate := v_period.hourly_rate;
  new.currency_code := upper(v_period.currency_code);

  new.approved_amount :=
    round(
      new.approved_hours * new.hourly_rate,
      2
    );

  if
    new.approved_check_in_at = v_shift.check_in_at
    and new.approved_check_out_at = v_shift.check_out_at
  then
    new.approval_mode := 'recorded_time';
    new.adjustment_reason := null;
  else
    new.approval_mode := 'adjusted_time';

    if nullif(trim(coalesce(new.adjustment_reason, '')), '') is null then
      raise exception
        'An adjustment reason is required when approved time differs from recorded time.';
    end if;
  end if;

  return new;
end;
$$;


drop trigger if exists employee_payment_period_shifts_validate
on public.employee_payment_period_shifts;

create trigger employee_payment_period_shifts_validate
before insert or update
on public.employee_payment_period_shifts
for each row
execute function public.validate_employee_payment_period_shift();


create or replace function public.protect_employee_payment_period_shift_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_approval_status text;
begin
  select period.approval_status
  into v_approval_status
  from public.employee_payment_periods period
  where period.payment_period_id = old.payment_period_id
    and period.company_id = old.company_id
  for update;

  if not found then
    raise exception
      'Employee payment approval batch was not found for this company.';
  end if;

  if v_approval_status <> 'draft' then
    raise exception
      'Shifts cannot be removed after the employee payment approval batch is approved.';
  end if;

  return old;
end;
$$;


drop trigger if exists employee_payment_period_shifts_protect_delete
on public.employee_payment_period_shifts;

create trigger employee_payment_period_shifts_protect_delete
before delete
on public.employee_payment_period_shifts
for each row
execute function public.protect_employee_payment_period_shift_delete();


drop trigger if exists employee_payment_period_shifts_set_updated_at
on public.employee_payment_period_shifts;

create trigger employee_payment_period_shifts_set_updated_at
before update
on public.employee_payment_period_shifts
for each row
execute function public.set_updated_at();


create or replace function public.sync_employee_payment_period_totals()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment_period_id uuid;
  v_company_id uuid;
begin
  v_payment_period_id :=
    coalesce(new.payment_period_id, old.payment_period_id);

  v_company_id :=
    coalesce(new.company_id, old.company_id);

  update public.employee_payment_periods period
  set
    approved_hours = totals.approved_hours,
    approved_amount = totals.approved_amount
  from (
    select
      coalesce(sum(item.approved_hours), 0)::numeric(10, 2)
        as approved_hours,
      coalesce(sum(item.approved_amount), 0)::numeric(12, 2)
        as approved_amount
    from public.employee_payment_period_shifts item
    where item.payment_period_id = v_payment_period_id
      and item.company_id = v_company_id
  ) totals
  where period.payment_period_id = v_payment_period_id
    and period.company_id = v_company_id;

  return coalesce(new, old);
end;
$$;


drop trigger if exists employee_payment_period_shifts_sync_totals
on public.employee_payment_period_shifts;

create trigger employee_payment_period_shifts_sync_totals
after insert or update or delete
on public.employee_payment_period_shifts
for each row
execute function public.sync_employee_payment_period_totals();


alter table public.employee_payment_period_shifts
enable row level security;

drop policy if exists employee_payment_period_shifts_admin_only
on public.employee_payment_period_shifts;

create policy employee_payment_period_shifts_admin_only
on public.employee_payment_period_shifts
for all
to authenticated
using (
  public.app_is_company_role(
    company_id,
    array['owner', 'admin']
  )
)
with check (
  public.app_is_company_role(
    company_id,
    array['owner', 'admin']
  )
);
