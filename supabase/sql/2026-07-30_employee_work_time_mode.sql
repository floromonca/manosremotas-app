begin;

alter table public.company_members
add column if not exists work_time_mode text;

update public.company_members
set work_time_mode = 'scheduled'
where work_time_mode is null;

alter table public.company_members
alter column work_time_mode set default 'scheduled';

alter table public.company_members
alter column work_time_mode set not null;

alter table public.company_members
drop constraint if exists company_members_work_time_mode_check;

alter table public.company_members
add constraint company_members_work_time_mode_check
check (
  work_time_mode in (
    'scheduled',
    'flexible_hourly'
  )
);

comment on column public.company_members.work_time_mode is
  'Controls how Employee Payments calculates payable time. scheduled compares recorded shifts with assigned work schedules; flexible_hourly uses closed recorded shift duration without requiring a schedule.';

create index if not exists company_members_work_time_mode_idx
on public.company_members (
  company_id,
  active,
  include_in_employee_payments,
  work_time_mode
);

commit;
