begin;

alter table public.member_work_schedules
enable row level security;

drop policy if exists member_work_schedules_select_own
on public.member_work_schedules;

create policy member_work_schedules_select_own
on public.member_work_schedules
for select
to authenticated
using (
  user_id = auth.uid()
  and public.app_is_company_member(company_id)
);

commit;
