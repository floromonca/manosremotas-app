-- Fixes ambiguous column references in partner assignment updates RPCs.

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

  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not public.app_is_company_member(v_assignment.partner_company_id) then
    raise exception 'Access denied for partner company.';
  end if;

  return query
  insert into public.work_order_partner_assignment_updates as updates (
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
    updates.update_id,
    updates.partner_assignment_id,
    updates.company_id,
    updates.partner_company_id,
    updates.created_by,
    updates.update_type,
    updates.body,
    updates.created_at,
    updates.updated_at;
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
  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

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
