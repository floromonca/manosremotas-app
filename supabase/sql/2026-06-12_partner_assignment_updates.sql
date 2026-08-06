-- Adds operational updates for partner-assigned Work Orders.
-- This table stores partner notes and future timeline events without exposing commercial data.

create table if not exists public.work_order_partner_assignment_updates (
  update_id uuid primary key default gen_random_uuid(),
  partner_assignment_id uuid not null references public.work_order_partner_assignments(partner_assignment_id) on delete cascade,
  company_id uuid not null references public.companies(company_id) on delete cascade,
  partner_company_id uuid not null references public.companies(company_id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  update_type text not null default 'note',
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint work_order_partner_assignment_updates_type_check
  check (
    update_type = any (
      array[
        'note'::text,
        'completion_note'::text,
        'issue'::text,
        'delay'::text,
        'clarification'::text,
        'material_note'::text
      ]
    )
  ),

  constraint work_order_partner_assignment_updates_body_not_blank
  check (length(trim(body)) > 0)
);

create index if not exists work_order_partner_assignment_updates_assignment_idx
on public.work_order_partner_assignment_updates(partner_assignment_id, created_at desc);

create index if not exists work_order_partner_assignment_updates_company_idx
on public.work_order_partner_assignment_updates(company_id, created_at desc);

create index if not exists work_order_partner_assignment_updates_partner_company_idx
on public.work_order_partner_assignment_updates(partner_company_id, created_at desc);

alter table public.work_order_partner_assignment_updates enable row level security;

drop policy if exists "No direct select partner assignment updates" on public.work_order_partner_assignment_updates;
drop policy if exists "No direct insert partner assignment updates" on public.work_order_partner_assignment_updates;
drop policy if exists "No direct update partner assignment updates" on public.work_order_partner_assignment_updates;
drop policy if exists "No direct delete partner assignment updates" on public.work_order_partner_assignment_updates;

create policy "No direct select partner assignment updates"
on public.work_order_partner_assignment_updates
for select
to authenticated
using (false);

create policy "No direct insert partner assignment updates"
on public.work_order_partner_assignment_updates
for insert
to authenticated
with check (false);

create policy "No direct update partner assignment updates"
on public.work_order_partner_assignment_updates
for update
to authenticated
using (false)
with check (false);

create policy "No direct delete partner assignment updates"
on public.work_order_partner_assignment_updates
for delete
to authenticated
using (false);

create or replace function public.create_partner_assignment_update(
  p_partner_assignment_id uuid,
  p_update_type text,
  p_body text
)
returns table (
  update_id uuid,
  partner_assignment_id uuid,
  company_id uuid,
  partner_company_id uuid,
  created_by uuid,
  update_type text,
  body text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
  v_update_type text;
  v_body text;
begin
  v_update_type := lower(trim(coalesce(p_update_type, 'note')));
  v_body := trim(coalesce(p_body, ''));

  if v_update_type not in ('note', 'completion_note', 'issue', 'delay', 'clarification', 'material_note') then
    raise exception 'Invalid update type.';
  end if;

  if length(v_body) = 0 then
    raise exception 'Update body is required.';
  end if;

  select *
    into v_assignment
  from public.work_order_partner_assignments
  where partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not public.app_is_company_member(v_assignment.partner_company_id) then
    raise exception 'Access denied for partner company.';
  end if;

  return query
  insert into public.work_order_partner_assignment_updates (
    partner_assignment_id,
    company_id,
    partner_company_id,
    created_by,
    update_type,
    body
  )
  values (
    v_assignment.partner_assignment_id,
    v_assignment.company_id,
    v_assignment.partner_company_id,
    auth.uid(),
    v_update_type,
    v_body
  )
  returning
    work_order_partner_assignment_updates.update_id,
    work_order_partner_assignment_updates.partner_assignment_id,
    work_order_partner_assignment_updates.company_id,
    work_order_partner_assignment_updates.partner_company_id,
    work_order_partner_assignment_updates.created_by,
    work_order_partner_assignment_updates.update_type,
    work_order_partner_assignment_updates.body,
    work_order_partner_assignment_updates.created_at,
    work_order_partner_assignment_updates.updated_at;
end;
$$;

create or replace function public.get_partner_assignment_updates(
  p_partner_assignment_id uuid
)
returns table (
  update_id uuid,
  partner_assignment_id uuid,
  company_id uuid,
  partner_company_id uuid,
  created_by uuid,
  update_type text,
  body text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
begin
  select *
    into v_assignment
  from public.work_order_partner_assignments
  where partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not (
    public.app_is_company_member(v_assignment.partner_company_id)
    or public.app_is_company_member(v_assignment.company_id)
  ) then
    raise exception 'Access denied for partner assignment updates.';
  end if;

  return query
  select
    updates.update_id,
    updates.partner_assignment_id,
    updates.company_id,
    updates.partner_company_id,
    updates.created_by,
    updates.update_type,
    updates.body,
    updates.created_at,
    updates.updated_at
  from public.work_order_partner_assignment_updates updates
  where updates.partner_assignment_id = p_partner_assignment_id
  order by updates.created_at asc;
end;
$$;

revoke all on function public.create_partner_assignment_update(uuid, text, text) from public;
revoke all on function public.get_partner_assignment_updates(uuid) from public;

grant execute on function public.create_partner_assignment_update(uuid, text, text) to authenticated;
grant execute on function public.get_partner_assignment_updates(uuid) to authenticated;
