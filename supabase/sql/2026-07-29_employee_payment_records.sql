-- Employee Payments v1:
-- Approve hours and record payments without tax, deduction,
-- remittance, direct-deposit, or regulated payroll calculations.

create table if not exists public.employee_payment_periods (
  payment_period_id uuid primary key default gen_random_uuid(),

  company_id uuid not null
    references public.companies(company_id)
    on delete cascade,

  employee_user_id uuid not null,

  period_start date not null,
  period_end date not null,

  approved_hours numeric(10, 2) not null default 0
    check (approved_hours >= 0),

  hourly_rate numeric(12, 2) not null
    check (hourly_rate > 0),

  currency_code text not null default 'CAD'
    check (
      char_length(currency_code) = 3
      and currency_code = upper(currency_code)
    ),

  approved_amount numeric(12, 2) not null
    check (approved_amount >= 0),

  approval_status text not null default 'draft'
    check (approval_status in ('draft', 'approved')),

  approved_by uuid null,
  approved_at timestamptz null,

  notes text null,

  created_by uuid null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint employee_payment_periods_valid_range
    check (period_end >= period_start),

  constraint employee_payment_periods_approval_metadata
    check (
      (
        approval_status = 'draft'
        and approved_by is null
        and approved_at is null
      )
      or
      (
        approval_status = 'approved'
        and approved_by is not null
        and approved_at is not null
      )
    ),

  constraint employee_payment_periods_unique_employee_range
    unique (
      company_id,
      employee_user_id,
      period_start,
      period_end
    ),

  constraint employee_payment_periods_company_pair
    unique (payment_period_id, company_id)
);

comment on table public.employee_payment_periods is
  'Approved employee hours and payment amount for one company, employee, and date range. This is not regulated payroll.';

comment on column public.employee_payment_periods.approved_hours is
  'Hours reviewed and accepted by an owner or administrator.';

comment on column public.employee_payment_periods.approved_amount is
  'Frozen approved payment amount before recorded payment transactions.';

create index if not exists employee_payment_periods_company_employee_idx
on public.employee_payment_periods(
  company_id,
  employee_user_id,
  period_start desc,
  period_end desc
);

create index if not exists employee_payment_periods_company_status_idx
on public.employee_payment_periods(
  company_id,
  approval_status,
  period_end desc
);


create table if not exists public.employee_payment_transactions (
  payment_transaction_id uuid primary key default gen_random_uuid(),

  payment_period_id uuid not null,
  company_id uuid not null,

  amount numeric(12, 2) not null
    check (amount > 0),

  currency_code text not null default 'CAD'
    check (
      char_length(currency_code) = 3
      and currency_code = upper(currency_code)
    ),

  payment_date date not null default current_date,

  payment_method text not null
    check (
      payment_method in (
        'cash',
        'e_transfer',
        'cheque',
        'bank_transfer',
        'other'
      )
    ),

  reference text null,
  notes text null,

  recorded_by uuid null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint employee_payment_transactions_period_company_fk
    foreign key (payment_period_id, company_id)
    references public.employee_payment_periods(
      payment_period_id,
      company_id
    )
    on delete cascade
);

comment on table public.employee_payment_transactions is
  'Payments recorded against an approved employee payment period. No money is transferred by this table.';

create index if not exists employee_payment_transactions_period_idx
on public.employee_payment_transactions(
  payment_period_id,
  payment_date desc,
  created_at desc
);

create index if not exists employee_payment_transactions_company_idx
on public.employee_payment_transactions(
  company_id,
  payment_date desc
);


drop trigger if exists employee_payment_periods_set_updated_at
on public.employee_payment_periods;

create trigger employee_payment_periods_set_updated_at
before update on public.employee_payment_periods
for each row
execute function public.set_updated_at();


drop trigger if exists employee_payment_transactions_set_updated_at
on public.employee_payment_transactions;

create trigger employee_payment_transactions_set_updated_at
before update on public.employee_payment_transactions
for each row
execute function public.set_updated_at();


-- Prevent invalid payment records:
-- - payments require an approved period;
-- - transaction currency must match the approved period;
-- - total recorded payments cannot exceed the approved amount.
create or replace function public.validate_employee_payment_transaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period public.employee_payment_periods%rowtype;
  v_existing_paid numeric(12, 2);
begin
  select *
  into v_period
  from public.employee_payment_periods
  where payment_period_id = new.payment_period_id
    and company_id = new.company_id
  for update;

  if not found then
    raise exception
      'Employee payment period was not found for this company.';
  end if;

  if v_period.approval_status <> 'approved' then
    raise exception
      'Payments can only be recorded against an approved employee payment period.';
  end if;

  if upper(new.currency_code) <> upper(v_period.currency_code) then
    raise exception
      'Payment currency must match the approved employee payment period currency.';
  end if;

  select coalesce(sum(amount), 0)
  into v_existing_paid
  from public.employee_payment_transactions
  where payment_period_id = new.payment_period_id
    and company_id = new.company_id
    and (
      tg_op <> 'UPDATE'
      or payment_transaction_id <> new.payment_transaction_id
    );

  if v_existing_paid + new.amount > v_period.approved_amount then
    raise exception
      'Recorded payments cannot exceed the approved employee payment amount.';
  end if;

  new.currency_code := upper(new.currency_code);

  return new;
end;
$$;

drop trigger if exists employee_payment_transactions_validate
on public.employee_payment_transactions;

create trigger employee_payment_transactions_validate
before insert or update
on public.employee_payment_transactions
for each row
execute function public.validate_employee_payment_transaction();


-- Once payments exist, the approved snapshot must remain stable.
create or replace function public.protect_paid_employee_payment_period()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.employee_payment_transactions
    where payment_period_id = old.payment_period_id
      and company_id = old.company_id
  )
  and (
    new.company_id is distinct from old.company_id
    or new.employee_user_id is distinct from old.employee_user_id
    or new.period_start is distinct from old.period_start
    or new.period_end is distinct from old.period_end
    or new.approved_hours is distinct from old.approved_hours
    or new.hourly_rate is distinct from old.hourly_rate
    or new.currency_code is distinct from old.currency_code
    or new.approved_amount is distinct from old.approved_amount
    or new.approval_status is distinct from old.approval_status
  ) then
    raise exception
      'An employee payment period with recorded payments cannot be changed.';
  end if;

  new.currency_code := upper(new.currency_code);

  return new;
end;
$$;

drop trigger if exists employee_payment_periods_protect_paid
on public.employee_payment_periods;

create trigger employee_payment_periods_protect_paid
before update
on public.employee_payment_periods
for each row
execute function public.protect_paid_employee_payment_period();


alter table public.employee_payment_periods
enable row level security;

drop policy if exists employee_payment_periods_admin_only
on public.employee_payment_periods;

create policy employee_payment_periods_admin_only
on public.employee_payment_periods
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


alter table public.employee_payment_transactions
enable row level security;

drop policy if exists employee_payment_transactions_admin_only
on public.employee_payment_transactions;

create policy employee_payment_transactions_admin_only
on public.employee_payment_transactions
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


create or replace view public.employee_payment_period_balances
with (security_invoker = true)
as
select
  period.payment_period_id,
  period.company_id,
  period.employee_user_id,
  period.period_start,
  period.period_end,
  period.approved_hours,
  period.hourly_rate,
  period.currency_code,
  period.approved_amount,
  period.approval_status,
  period.approved_by,
  period.approved_at,
  period.notes,
  period.created_by,
  period.created_at,
  period.updated_at,

  coalesce(sum(payment.amount), 0)::numeric(12, 2)
    as amount_paid,

  greatest(
    period.approved_amount - coalesce(sum(payment.amount), 0),
    0
  )::numeric(12, 2)
    as balance_due,

  case
    when period.approval_status = 'draft'
      then 'draft'

    when coalesce(sum(payment.amount), 0) <= 0
      then 'approved'

    when coalesce(sum(payment.amount), 0) < period.approved_amount
      then 'partially_paid'

    else 'paid'
  end
    as payment_status

from public.employee_payment_periods period

left join public.employee_payment_transactions payment
  on payment.payment_period_id = period.payment_period_id
  and payment.company_id = period.company_id

group by
  period.payment_period_id,
  period.company_id,
  period.employee_user_id,
  period.period_start,
  period.period_end,
  period.approved_hours,
  period.hourly_rate,
  period.currency_code,
  period.approved_amount,
  period.approval_status,
  period.approved_by,
  period.approved_at,
  period.notes,
  period.created_by,
  period.created_at,
  period.updated_at;

comment on view public.employee_payment_period_balances is
  'Approved employee payment periods with recorded payment total, remaining balance, and derived payment status.';
