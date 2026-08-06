begin;

alter table public.employee_payment_transactions
  add column if not exists voided_at timestamptz null,
  add column if not exists voided_by uuid null,
  add column if not exists void_reason text null;

alter table public.employee_payment_transactions
  drop constraint if exists employee_payment_transactions_void_metadata;

alter table public.employee_payment_transactions
  add constraint employee_payment_transactions_void_metadata
  check (
    (
      voided_at is null
      and voided_by is null
      and void_reason is null
    )
    or
    (
      voided_at is not null
      and voided_by is not null
      and nullif(btrim(void_reason), '') is not null
    )
  );

comment on column public.employee_payment_transactions.voided_at is
  'Timestamp when this recorded payment was voided. The original payment remains preserved for audit.';

comment on column public.employee_payment_transactions.voided_by is
  'Authenticated owner or administrator who voided the recorded payment.';

comment on column public.employee_payment_transactions.void_reason is
  'Required audit reason explaining why the recorded payment was voided.';

create index if not exists employee_payment_transactions_active_period_idx
on public.employee_payment_transactions (
  payment_period_id,
  company_id,
  payment_date desc,
  created_at desc
)
where voided_at is null;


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
    and voided_at is null
    and (
      tg_op <> 'UPDATE'
      or payment_transaction_id <> new.payment_transaction_id
    );

  if new.voided_at is null
    and v_existing_paid + new.amount > v_period.approved_amount then
    raise exception
      'Recorded payments cannot exceed the approved employee payment amount.';
  end if;

  new.currency_code := upper(new.currency_code);

  return new;
end;
$$;


create or replace function public.protect_employee_payment_transaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception
      'Recorded employee payments cannot be deleted. Void the payment instead.';
  end if;

  if
    new.payment_transaction_id is distinct from old.payment_transaction_id
    or new.payment_period_id is distinct from old.payment_period_id
    or new.company_id is distinct from old.company_id
    or new.amount is distinct from old.amount
    or new.currency_code is distinct from old.currency_code
    or new.payment_date is distinct from old.payment_date
    or new.payment_method is distinct from old.payment_method
    or new.reference is distinct from old.reference
    or new.notes is distinct from old.notes
    or new.recorded_by is distinct from old.recorded_by
    or new.created_at is distinct from old.created_at
  then
    raise exception
      'Recorded employee payment details are immutable. Void the payment instead.';
  end if;

  if old.voided_at is not null then
    raise exception
      'A voided employee payment cannot be changed.';
  end if;

  return new;
end;
$$;

drop trigger if exists employee_payment_transactions_protect
on public.employee_payment_transactions;

create trigger employee_payment_transactions_protect
before update or delete
on public.employee_payment_transactions
for each row
execute function public.protect_employee_payment_transaction();


create or replace function public.void_employee_payment_transaction(
  p_payment_transaction_id uuid,
  p_void_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_transaction public.employee_payment_transactions%rowtype;
  v_reason text;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication is required.';
  end if;

  v_reason := nullif(btrim(p_void_reason), '');

  if v_reason is null then
    raise exception 'A void reason is required.';
  end if;

  select *
  into v_transaction
  from public.employee_payment_transactions
  where payment_transaction_id = p_payment_transaction_id
  for update;

  if not found then
    raise exception 'Employee payment transaction was not found.';
  end if;

  if not public.app_is_company_role(
    v_transaction.company_id,
    array['owner', 'admin']
  ) then
    raise exception
      'Only a company owner or administrator can void an employee payment.';
  end if;

  if v_transaction.voided_at is not null then
    raise exception 'This employee payment is already voided.';
  end if;

  update public.employee_payment_transactions
  set
    voided_at = now(),
    voided_by = v_user_id,
    void_reason = v_reason
  where payment_transaction_id = p_payment_transaction_id;

  return p_payment_transaction_id;
end;
$$;

revoke all
on function public.void_employee_payment_transaction(uuid, text)
from public;

grant execute
on function public.void_employee_payment_transaction(uuid, text)
to authenticated;


drop policy if exists employee_payment_transactions_admin_only
on public.employee_payment_transactions;

drop policy if exists employee_payment_transactions_admin_select
on public.employee_payment_transactions;

drop policy if exists employee_payment_transactions_admin_insert
on public.employee_payment_transactions;

create policy employee_payment_transactions_admin_select
on public.employee_payment_transactions
for select
to authenticated
using (
  public.app_is_company_role(
    company_id,
    array['owner', 'admin']
  )
);

create policy employee_payment_transactions_admin_insert
on public.employee_payment_transactions
for insert
to authenticated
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

  coalesce(
    sum(payment.amount) filter (
      where payment.voided_at is null
    ),
    0
  )::numeric(12, 2)
    as amount_paid,

  greatest(
    period.approved_amount
      - coalesce(
          sum(payment.amount) filter (
            where payment.voided_at is null
          ),
          0
        ),
    0
  )::numeric(12, 2)
    as balance_due,

  case
    when period.approval_status = 'draft'
      then 'draft'

    when coalesce(
      sum(payment.amount) filter (
        where payment.voided_at is null
      ),
      0
    ) <= 0
      then 'approved'

    when coalesce(
      sum(payment.amount) filter (
        where payment.voided_at is null
      ),
      0
    ) < period.approved_amount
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
  'Approved employee payment periods with active recorded payment total, remaining balance, and derived payment status. Voided payments remain preserved but do not affect balances.';

commit;
