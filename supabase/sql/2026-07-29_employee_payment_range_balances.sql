-- Employee Payments:
-- Aggregate multiple approval batches for the same employee and date range.
-- This view prepares the list experience for shift-level approval batches
-- without changing the current single-batch profile workflow yet.

create or replace view public.employee_payment_range_balances
with (security_invoker = true)
as
select
  balance.company_id,
  balance.employee_user_id,
  balance.period_start,
  balance.period_end,

  count(*) filter (
    where balance.approval_status = 'approved'
  )::integer
    as approved_batch_count,

  count(*) filter (
    where balance.approval_status = 'draft'
  )::integer
    as draft_batch_count,

  coalesce(
    sum(balance.approved_hours) filter (
      where balance.approval_status = 'approved'
    ),
    0
  )::numeric(10, 2)
    as approved_hours,

  coalesce(
    sum(balance.approved_amount) filter (
      where balance.approval_status = 'approved'
    ),
    0
  )::numeric(12, 2)
    as approved_amount,

  coalesce(
    sum(balance.amount_paid) filter (
      where balance.approval_status = 'approved'
    ),
    0
  )::numeric(12, 2)
    as amount_paid,

  coalesce(
    sum(balance.balance_due) filter (
      where balance.approval_status = 'approved'
    ),
    0
  )::numeric(12, 2)
    as balance_due,

  case
    when count(*) filter (
      where balance.approval_status = 'approved'
    ) = 0
      then 'draft'

    when coalesce(
      sum(balance.amount_paid) filter (
        where balance.approval_status = 'approved'
      ),
      0
    ) <= 0
      then 'approved'

    when coalesce(
      sum(balance.balance_due) filter (
        where balance.approval_status = 'approved'
      ),
      0
    ) > 0
      then 'partially_paid'

    else 'paid'
  end
    as payment_status

from public.employee_payment_period_balances balance

group by
  balance.company_id,
  balance.employee_user_id,
  balance.period_start,
  balance.period_end;

comment on view public.employee_payment_range_balances is
  'Aggregated employee payment approval batches and recorded balances for one employee and date range.';
