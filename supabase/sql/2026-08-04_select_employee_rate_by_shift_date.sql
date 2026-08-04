-- Employee Payments:
-- Select the frozen hourly rate from the local dates of the shifts
-- being approved instead of requiring one rate to cover the complete
-- visible reporting period.

-- Employee Payments:
-- Approve selected closed shifts exactly as recorded.
-- The operation is atomic: either the complete approval batch succeeds,
-- or no payment period or shift approval item is retained.

create or replace function public.approve_recorded_employee_shifts(
  p_company_id uuid,
  p_employee_user_id uuid,
  p_period_start date,
  p_period_end date,
  p_shift_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment_period_id uuid;
  v_shift_ids uuid[];
  v_requested_count integer;
  v_found_count integer;

  v_company_timezone text;
  v_company_currency text;

  v_hourly_rate numeric(12, 2);
  v_currency_code text;

  v_period_start_at timestamptz;
  v_period_end_exclusive_at timestamptz;

  v_approved_at timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  if p_company_id is null or p_employee_user_id is null then
    raise exception
      'Company and employee are required.';
  end if;

  if not public.app_is_company_role(
    p_company_id,
    array['owner', 'admin']
  ) then
    raise exception
      'Only a company owner or administrator can approve employee payments.';
  end if;

  if p_period_start is null or p_period_end is null then
    raise exception
      'Payment period dates are required.';
  end if;

  if p_period_end < p_period_start then
    raise exception
      'Payment period end cannot be before its start.';
  end if;

  select
    nullif(trim(company.timezone), ''),
    upper(
      coalesce(
        nullif(trim(company.currency_code), ''),
        'CAD'
      )
    )
  into
    v_company_timezone,
    v_company_currency
  from public.companies company
  where company.company_id = p_company_id;

  if not found then
    raise exception
      'Company was not found.';
  end if;

  if v_company_timezone is null then
    raise exception
      'Configure the company timezone before approving employee payments.';
  end if;

  -- Validate the configured IANA timezone before using it to construct
  -- the local reporting range.
  if not exists (
    select 1
    from pg_timezone_names timezone_name
    where timezone_name.name = v_company_timezone
  ) then
    raise exception
      'The company timezone configuration is invalid.';
  end if;

  select
    rate.hourly_rate,
    upper(
      coalesce(
        nullif(trim(rate.currency_code), ''),
        v_company_currency
      )
    )
  into
    v_hourly_rate,
    v_currency_code
  from public.member_pay_rates rate
  where rate.company_id = p_company_id
    and rate.user_id = p_employee_user_id

    -- One approval batch uses one frozen hourly rate.
    -- Therefore, the selected rate must cover the local check-in dates
    -- of every selected shift, rather than the complete visible period.
    and rate.effective_from <= (
      select min(
        (
          selected_shift.check_in_at
          at time zone v_company_timezone
        )::date
      )
      from public.shifts selected_shift
      where selected_shift.shift_id = any(
        coalesce(
          p_shift_ids,
          array[]::uuid[]
        )
      )
    )
    and (
      rate.effective_to is null
      or rate.effective_to >= (
        select max(
          (
            selected_shift.check_in_at
            at time zone v_company_timezone
          )::date
        )
        from public.shifts selected_shift
        where selected_shift.shift_id = any(
          coalesce(
            p_shift_ids,
            array[]::uuid[]
          )
        )
      )
    )
  order by
    rate.effective_from desc,
    rate.created_at desc,
    rate.pay_rate_id desc
  limit 1;

  if not found or v_hourly_rate is null or v_hourly_rate <= 0 then
    raise exception
      'A valid employee hourly rate is required for this payment period.';
  end if;

  if
    v_currency_code is null
    or char_length(v_currency_code) <> 3
  then
    raise exception
      'A valid three-letter employee payment currency is required.';
  end if;

  select array_agg(distinct shift_id)
  into v_shift_ids
  from unnest(
    coalesce(
      p_shift_ids,
      array[]::uuid[]
    )
  ) as selected(shift_id)
  where shift_id is not null;

  v_requested_count :=
    coalesce(cardinality(v_shift_ids), 0);

  if v_requested_count = 0 then
    raise exception
      'Select at least one closed shift to approve.';
  end if;

  -- Convert the company's local date range into absolute timestamps.
  v_period_start_at :=
    p_period_start::timestamp
      at time zone v_company_timezone;

  v_period_end_exclusive_at :=
    (p_period_end + 1)::timestamp
      at time zone v_company_timezone;

  select count(*)
  into v_found_count
  from public.shifts shift
  where shift.shift_id = any(v_shift_ids)
    and shift.company_id = p_company_id
    and shift.user_id = p_employee_user_id
    and shift.check_out_at is not null
    and shift.check_out_at > shift.check_in_at
    and shift.check_out_at - shift.check_in_at < interval '24 hours'
    and shift.check_in_at >= v_period_start_at
    and shift.check_out_at <= v_period_end_exclusive_at;

  if v_found_count <> v_requested_count then
    raise exception
      'Every selected shift must be closed, valid, under 24 hours, within the payment period, and assigned to this employee.';
  end if;

  if exists (
    select 1
    from public.employee_payment_period_shifts approved_shift
    where approved_shift.company_id = p_company_id
      and approved_shift.shift_id = any(v_shift_ids)
  ) then
    raise exception
      'One or more selected shifts have already been approved.';
  end if;

  insert into public.employee_payment_periods (
    company_id,
    employee_user_id,
    period_start,
    period_end,
    approved_hours,
    hourly_rate,
    currency_code,
    approved_amount,
    approval_status,
    created_by
  )
  values (
    p_company_id,
    p_employee_user_id,
    p_period_start,
    p_period_end,
    0,
    v_hourly_rate,
    v_currency_code,
    0,
    'draft',
    auth.uid()
  )
  returning payment_period_id
  into v_payment_period_id;

  insert into public.employee_payment_period_shifts (
    payment_period_id,
    company_id,
    shift_id,
    employee_user_id,
    original_check_in_at,
    original_check_out_at,
    original_hours,
    approved_check_in_at,
    approved_check_out_at,
    approved_hours,
    hourly_rate,
    currency_code,
    approved_amount,
    approval_mode,
    adjustment_reason,
    approved_by,
    approved_at
  )
  select
    v_payment_period_id,
    p_company_id,
    shift.shift_id,
    p_employee_user_id,

    shift.check_in_at,
    shift.check_out_at,

    round(
      (
        extract(
          epoch from (
            shift.check_out_at -
            shift.check_in_at
          )
        ) / 3600
      )::numeric,
      2
    ),

    shift.check_in_at,
    shift.check_out_at,

    round(
      (
        extract(
          epoch from (
            shift.check_out_at -
            shift.check_in_at
          )
        ) / 3600
      )::numeric,
      2
    ),

    v_hourly_rate,
    v_currency_code,

    round(
      (
        extract(
          epoch from (
            shift.check_out_at -
            shift.check_in_at
          )
        ) / 3600
      )::numeric * v_hourly_rate,
      2
    ),

    'recorded_time',
    null,
    auth.uid(),
    v_approved_at

  from public.shifts shift
  where shift.shift_id = any(v_shift_ids);

  update public.employee_payment_periods
  set
    approval_status = 'approved',
    approved_by = auth.uid(),
    approved_at = v_approved_at
  where payment_period_id = v_payment_period_id
    and company_id = p_company_id;

  if not found then
    raise exception
      'The employee payment approval batch could not be finalized.';
  end if;

  return v_payment_period_id;
end;
$$;


revoke all
on function public.approve_recorded_employee_shifts(
  uuid,
  uuid,
  date,
  date,
  uuid[]
)
from public;

grant execute
on function public.approve_recorded_employee_shifts(
  uuid,
  uuid,
  date,
  date,
  uuid[]
)
to authenticated;


-- Shift-level approval requires multiple approval batches for the same
-- employee and reporting range.
alter table public.employee_payment_periods
drop constraint if exists employee_payment_periods_unique_employee_range;


-- Employee Payments:
-- Adjust and approve one closed shift while preserving the employee's
-- original recorded time and requiring an audit reason.

create or replace function public.adjust_and_approve_employee_shift(
  p_company_id uuid,
  p_employee_user_id uuid,
  p_period_start date,
  p_period_end date,
  p_shift_id uuid,
  p_approved_check_in_at timestamptz,
  p_approved_check_out_at timestamptz,
  p_adjustment_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment_period_id uuid;
  v_company_timezone text;
  v_company_currency text;
  v_hourly_rate numeric(12, 2);
  v_currency_code text;
  v_period_start_at timestamptz;
  v_period_end_exclusive_at timestamptz;
  v_shift public.shifts%rowtype;
  v_approved_at timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  if
    p_company_id is null
    or p_employee_user_id is null
    or p_shift_id is null
  then
    raise exception
      'Company, employee, and shift are required.';
  end if;

  if not public.app_is_company_role(
    p_company_id,
    array['owner', 'admin']
  ) then
    raise exception
      'Only a company owner or administrator can adjust and approve employee shifts.';
  end if;

  if p_period_start is null or p_period_end is null then
    raise exception
      'Payment period dates are required.';
  end if;

  if p_period_end < p_period_start then
    raise exception
      'Payment period end cannot be before its start.';
  end if;

  if
    p_approved_check_in_at is null
    or p_approved_check_out_at is null
  then
    raise exception
      'Approved check-in and check-out are required.';
  end if;

  if nullif(trim(coalesce(p_adjustment_reason, '')), '') is null then
    raise exception
      'An adjustment reason is required.';
  end if;

  select
    nullif(trim(company.timezone), ''),
    upper(
      coalesce(
        nullif(trim(company.currency_code), ''),
        'CAD'
      )
    )
  into
    v_company_timezone,
    v_company_currency
  from public.companies company
  where company.company_id = p_company_id;

  if not found then
    raise exception 'Company was not found.';
  end if;

  if v_company_timezone is null then
    raise exception
      'Configure the company timezone before approving employee payments.';
  end if;

  if not exists (
    select 1
    from pg_timezone_names timezone_name
    where timezone_name.name = v_company_timezone
  ) then
    raise exception
      'The company timezone configuration is invalid.';
  end if;

  select
    rate.hourly_rate,
    upper(
      coalesce(
        nullif(trim(rate.currency_code), ''),
        v_company_currency
      )
    )
  into
    v_hourly_rate,
    v_currency_code
  from public.member_pay_rates rate
  where rate.company_id = p_company_id
    and rate.user_id = p_employee_user_id
    -- The frozen rate is selected from the employee rate history
    -- using the shift's local check-in date, not the visible period.
    and rate.effective_from <= (
      select (
        selected_shift.check_in_at
        at time zone v_company_timezone
      )::date
      from public.shifts selected_shift
      where selected_shift.shift_id = p_shift_id
        and selected_shift.company_id = p_company_id
        and selected_shift.user_id = p_employee_user_id
    )
    and (
      rate.effective_to is null
      or rate.effective_to >= (
        select (
          selected_shift.check_in_at
          at time zone v_company_timezone
        )::date
        from public.shifts selected_shift
        where selected_shift.shift_id = p_shift_id
          and selected_shift.company_id = p_company_id
          and selected_shift.user_id = p_employee_user_id
      )
    )
  order by
    rate.effective_from desc,
    rate.created_at desc,
    rate.pay_rate_id desc
  limit 1;

  if not found or v_hourly_rate is null or v_hourly_rate <= 0 then
    raise exception
      'A valid employee hourly rate is required for this payment period.';
  end if;

  if
    v_currency_code is null
    or char_length(v_currency_code) <> 3
  then
    raise exception
      'A valid three-letter employee payment currency is required.';
  end if;

  v_period_start_at :=
    p_period_start::timestamp
      at time zone v_company_timezone;

  v_period_end_exclusive_at :=
    (p_period_end + 1)::timestamp
      at time zone v_company_timezone;

  select shift.*
  into v_shift
  from public.shifts shift
  where shift.shift_id = p_shift_id
    and shift.company_id = p_company_id
    and shift.user_id = p_employee_user_id
  for update;

  if not found then
    raise exception
      'The selected shift was not found for this employee and company.';
  end if;

  if v_shift.check_out_at is null then
    raise exception
      'An open shift cannot be adjusted and approved.';
  end if;

  if v_shift.check_out_at <= v_shift.check_in_at then
    raise exception
      'The selected shift has an invalid recorded time range.';
  end if;

  if v_shift.check_out_at - v_shift.check_in_at >= interval '24 hours' then
    raise exception
      'The selected recorded shift must be less than 24 hours.';
  end if;

  if
    v_shift.check_in_at < v_period_start_at
    or v_shift.check_out_at > v_period_end_exclusive_at
  then
    raise exception
      'The selected shift must be contained within the payment period.';
  end if;

  if exists (
    select 1
    from public.employee_payment_period_shifts approved_shift
    where approved_shift.company_id = p_company_id
      and approved_shift.shift_id = p_shift_id
  ) then
    raise exception
      'The selected shift has already been approved.';
  end if;

  if
    p_approved_check_in_at = v_shift.check_in_at
    and p_approved_check_out_at = v_shift.check_out_at
  then
    raise exception
      'Use recorded-time approval when no payable-time adjustment is required.';
  end if;

  insert into public.employee_payment_periods (
    company_id,
    employee_user_id,
    period_start,
    period_end,
    approved_hours,
    hourly_rate,
    currency_code,
    approved_amount,
    approval_status,
    created_by
  )
  values (
    p_company_id,
    p_employee_user_id,
    p_period_start,
    p_period_end,
    0,
    v_hourly_rate,
    v_currency_code,
    0,
    'draft',
    auth.uid()
  )
  returning payment_period_id
  into v_payment_period_id;

  insert into public.employee_payment_period_shifts (
    payment_period_id,
    company_id,
    shift_id,
    employee_user_id,
    original_check_in_at,
    original_check_out_at,
    original_hours,
    approved_check_in_at,
    approved_check_out_at,
    approved_hours,
    hourly_rate,
    currency_code,
    approved_amount,
    approval_mode,
    adjustment_reason,
    approved_by,
    approved_at
  )
  values (
    v_payment_period_id,
    p_company_id,
    p_shift_id,
    p_employee_user_id,

    v_shift.check_in_at,
    v_shift.check_out_at,
    1,

    p_approved_check_in_at,
    p_approved_check_out_at,
    1,

    v_hourly_rate,
    v_currency_code,
    0,

    'adjusted_time',
    trim(p_adjustment_reason),
    auth.uid(),
    v_approved_at
  );

  -- The employee_payment_period_shifts validation trigger replaces the
  -- temporary hour and amount values above with calculated snapshots.
  -- Its totals trigger then synchronizes the draft approval batch.

  update public.employee_payment_periods
  set
    approval_status = 'approved',
    approved_by = auth.uid(),
    approved_at = v_approved_at
  where payment_period_id = v_payment_period_id
    and company_id = p_company_id;

  if not found then
    raise exception
      'The adjusted employee payment approval batch could not be finalized.';
  end if;

  return v_payment_period_id;
end;
$$;


revoke all
on function public.adjust_and_approve_employee_shift(
  uuid,
  uuid,
  date,
  date,
  uuid,
  timestamptz,
  timestamptz,
  text
)
from public;


grant execute
on function public.adjust_and_approve_employee_shift(
  uuid,
  uuid,
  date,
  date,
  uuid,
  timestamptz,
  timestamptz,
  text
)
to authenticated;
