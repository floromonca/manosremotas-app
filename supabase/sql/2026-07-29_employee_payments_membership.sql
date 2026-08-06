-- Employee Payments membership control.
-- Determines which active company members participate in hourly payment tracking.

alter table public.company_members
add column if not exists include_in_employee_payments boolean not null default true;

comment on column public.company_members.include_in_employee_payments is
'Controls whether this company member appears in Employee Payments calculations and payment tracking.';

-- Platform super administrators are not employees of the companies they access.
update public.company_members cm
set include_in_employee_payments = false
from auth.users au
where au.id = cm.user_id
  and lower(au.email) = 'floromonca@gmail.com'
  and cm.include_in_employee_payments = true;

create index if not exists company_members_employee_payments_idx
on public.company_members(company_id, active, include_in_employee_payments);
