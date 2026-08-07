-- Final inactive-member hardening for SECURITY DEFINER company creation
-- and partner technician assignment flows.

-- ---------------------------------------------------------------------------
-- create_company_for_current_user(text)
-- ---------------------------------------------------------------------------

create or replace function public.create_company_for_current_user(
  p_company_name text default 'My Company'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_uid uuid;
  v_company_id uuid;
begin
  v_uid := auth.uid();

  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  -- Reuse an ACTIVE membership only.
  select cm.company_id
    into v_company_id
  from public.company_members cm
  where cm.user_id = v_uid
    and coalesce(cm.active, true) = true
  order by cm.created_at asc nulls last
  limit 1;

  if v_company_id is not null then
    return v_company_id;
  end if;

  -- A historical/inactive membership means the account is not a brand-new
  -- customer bootstrap. Do not let this SECURITY DEFINER RPC silently create
  -- another company and bypass the disabled-access lifecycle.
  if exists (
    select 1
    from public.company_members cm
    where cm.user_id = v_uid
  ) then
    raise exception 'Company access disabled';
  end if;

  insert into public.companies (
    company_name,
    status,
    created_at,
    created_by
  )
  values (
    coalesce(nullif(btrim(p_company_name), ''), 'My Company'),
    'active',
    now(),
    v_uid
  )
  returning company_id into v_company_id;

  insert into public.company_members (
    company_id,
    user_id,
    role,
    active
  )
  values (
    v_company_id,
    v_uid,
    'owner',
    true
  );

  return v_company_id;
end;
$function$;


-- Keep the historical no-argument overload safe and consistent.
create or replace function public.create_company_for_current_user()
returns uuid
language plpgsql
security definer
set search_path = public
as $function$
begin
  return public.create_company_for_current_user('My Company'::text);
end;
$function$;


revoke all
on function public.create_company_for_current_user()
from public;

revoke all
on function public.create_company_for_current_user()
from anon;

revoke all
on function public.create_company_for_current_user(text)
from public;

revoke all
on function public.create_company_for_current_user(text)
from anon;

grant execute
on function public.create_company_for_current_user()
to authenticated, service_role;

grant execute
on function public.create_company_for_current_user(text)
to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Partner internal technician assignment
-- ---------------------------------------------------------------------------

create or replace function public.assign_partner_assignment_technician(
  p_partner_assignment_id uuid,
  p_assigned_technician_id uuid
)
returns table(
  partner_assignment_id uuid,
  company_id uuid,
  partner_company_id uuid,
  assigned_technician_id uuid,
  assigned_technician_at timestamptz,
  assigned_technician_by uuid
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
  v_member record;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not public.app_is_company_role(
    v_assignment.partner_company_id,
    array['owner', 'admin']
  ) then
    raise exception
      'Only active partner company admins can assign internal technicians.';
  end if;

  select
    cm.user_id,
    cm.company_id,
    cm.role,
    cm.full_name
  into v_member
  from public.company_members cm
  where cm.company_id = v_assignment.partner_company_id
    and cm.user_id = p_assigned_technician_id
    and coalesce(cm.active, true) = true
    and cm.role in ('tech', 'admin', 'owner')
  limit 1;

  if not found then
    raise exception
      'Assigned technician must be an active tech, admin, or owner of the partner company.';
  end if;

  update public.work_order_partner_assignments wopa
  set
    assigned_technician_id = p_assigned_technician_id,
    assigned_technician_at = now(),
    assigned_technician_by = auth.uid(),
    updated_at = now()
  where wopa.partner_assignment_id = p_partner_assignment_id;

  return query
  select
    updated_wopa.partner_assignment_id,
    updated_wopa.company_id,
    updated_wopa.partner_company_id,
    updated_wopa.assigned_technician_id,
    updated_wopa.assigned_technician_at,
    updated_wopa.assigned_technician_by
  from public.work_order_partner_assignments updated_wopa
  where updated_wopa.partner_assignment_id = p_partner_assignment_id;
end;
$function$;


revoke all
on function public.assign_partner_assignment_technician(uuid, uuid)
from public;

revoke all
on function public.assign_partner_assignment_technician(uuid, uuid)
from anon;

grant execute
on function public.assign_partner_assignment_technician(uuid, uuid)
to authenticated, service_role;
