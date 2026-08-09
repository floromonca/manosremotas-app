-- Harden Partner Assignment authorization.
--
-- Provider:
--   owner/admin -> create assignment (existing RLS), approve completed partner work
--
-- Partner:
--   owner/admin -> accept/decline, assign/clear technician, operational override
--   assigned active tech -> start/complete work, technical report, photos
--
-- Technical reports and photo evidence:
--   editable only while assignment is in_progress or completed
--
-- Anonymous execution is removed from mutation RPCs.

-- ============================================================================
-- Partner accepts / declines assignment
-- ============================================================================

create or replace function public.respond_to_work_order_partner_assignment(
  p_partner_assignment_id uuid,
  p_response text
)
returns table(
  partner_assignment_id uuid,
  assignment_status text,
  accepted_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_response text;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated.';
  end if;

  v_response := lower(trim(coalesce(p_response, '')));

  if v_response not in ('accepted', 'cancelled') then
    raise exception
      'Invalid partner assignment response. Use accepted or cancelled.';
  end if;

  return query
  update public.work_order_partner_assignments wopa
  set
    assignment_status = v_response,
    accepted_at = case
      when v_response = 'accepted'
        then coalesce(wopa.accepted_at, now())
      else wopa.accepted_at
    end,
    cancelled_at = case
      when v_response = 'cancelled'
        then coalesce(wopa.cancelled_at, now())
      else wopa.cancelled_at
    end,
    updated_at = now()
  where wopa.partner_assignment_id = p_partner_assignment_id
    and wopa.assignment_status = 'pending'
    and public.app_is_company_role(
      wopa.partner_company_id,
      array['owner', 'admin']
    )
  returning
    wopa.partner_assignment_id,
    wopa.assignment_status,
    wopa.accepted_at,
    wopa.cancelled_at,
    wopa.updated_at;

  if not found then
    raise exception
      'Only a partner company owner or admin can respond to a pending assignment.';
  end if;
end;
$function$;

revoke all
on function public.respond_to_work_order_partner_assignment(uuid, text)
from public;

revoke all
on function public.respond_to_work_order_partner_assignment(uuid, text)
from anon;

grant execute
on function public.respond_to_work_order_partner_assignment(uuid, text)
to authenticated, service_role;


-- ============================================================================
-- Partner starts / completes execution
-- ============================================================================

create or replace function public.advance_work_order_partner_assignment(
  p_partner_assignment_id uuid,
  p_next_status text
)
returns table(
  partner_assignment_id uuid,
  assignment_status text,
  accepted_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_next_status text;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated.';
  end if;

  v_next_status := lower(trim(coalesce(p_next_status, '')));

  if v_next_status not in ('in_progress', 'completed') then
    raise exception
      'Invalid partner assignment status. Use in_progress or completed.';
  end if;

  if v_next_status = 'in_progress' then
    return query
    update public.work_order_partner_assignments wopa
    set
      assignment_status = 'in_progress',
      started_at = coalesce(wopa.started_at, now()),
      updated_at = now()
    where wopa.partner_assignment_id = p_partner_assignment_id
      and wopa.assignment_status = 'accepted'
      and (
        public.app_is_company_role(
          wopa.partner_company_id,
          array['owner', 'admin']
        )
        or (
          wopa.assigned_technician_id = auth.uid()
          and exists (
            select 1
            from public.company_members cm
            where cm.company_id = wopa.partner_company_id
              and cm.user_id = auth.uid()
              and cm.role = 'tech'
              and coalesce(cm.active, true) = true
          )
        )
      )
    returning
      wopa.partner_assignment_id,
      wopa.assignment_status,
      wopa.accepted_at,
      wopa.started_at,
      wopa.completed_at,
      wopa.updated_at;

    if not found then
      raise exception
        'Only a partner owner/admin or the assigned active technician can start this work.';
    end if;

    return;
  end if;

  return query
  update public.work_order_partner_assignments wopa
  set
    assignment_status = 'completed',
    completed_at = coalesce(wopa.completed_at, now()),
    updated_at = now()
  where wopa.partner_assignment_id = p_partner_assignment_id
    and wopa.assignment_status = 'in_progress'
    and (
      public.app_is_company_role(
        wopa.partner_company_id,
        array['owner', 'admin']
      )
      or (
        wopa.assigned_technician_id = auth.uid()
        and exists (
          select 1
          from public.company_members cm
          where cm.company_id = wopa.partner_company_id
            and cm.user_id = auth.uid()
            and cm.role = 'tech'
            and coalesce(cm.active, true) = true
        )
      )
    )
  returning
    wopa.partner_assignment_id,
    wopa.assignment_status,
    wopa.accepted_at,
    wopa.started_at,
    wopa.completed_at,
    wopa.updated_at;

  if not found then
    raise exception
      'Only a partner owner/admin or the assigned active technician can complete this work.';
  end if;
end;
$function$;

revoke all
on function public.advance_work_order_partner_assignment(uuid, text)
from public;

revoke all
on function public.advance_work_order_partner_assignment(uuid, text)
from anon;

grant execute
on function public.advance_work_order_partner_assignment(uuid, text)
to authenticated, service_role;


-- ============================================================================
-- Provider approval
-- ============================================================================

create or replace function public.approve_work_order_partner_assignment(
  p_partner_assignment_id uuid
)
returns table(
  partner_assignment_id uuid,
  assignment_status text,
  accepted_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  approved_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $function$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated.';
  end if;

  return query
  update public.work_order_partner_assignments wopa
  set
    assignment_status = 'approved',
    approved_at = coalesce(wopa.approved_at, now()),
    updated_at = now()
  where wopa.partner_assignment_id = p_partner_assignment_id
    and wopa.assignment_status = 'completed'
    and public.app_is_company_role(
      wopa.company_id,
      array['owner', 'admin']
    )
  returning
    wopa.partner_assignment_id,
    wopa.assignment_status,
    wopa.accepted_at,
    wopa.started_at,
    wopa.completed_at,
    wopa.approved_at,
    wopa.updated_at;

  if not found then
    raise exception
      'Only a provider company owner or admin can approve completed partner work.';
  end if;
end;
$function$;

revoke all
on function public.approve_work_order_partner_assignment(uuid)
from public;

revoke all
on function public.approve_work_order_partner_assignment(uuid)
from anon;

grant execute
on function public.approve_work_order_partner_assignment(uuid)
to authenticated, service_role;


-- ============================================================================
-- Partner internal technician assignment: only active role=tech
-- ============================================================================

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
begin
  if auth.uid() is null then
    raise exception 'Not authenticated.';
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
      'Only a partner company owner or admin can assign technicians.';
  end if;

  if not exists (
    select 1
    from public.company_members cm
    where cm.company_id = v_assignment.partner_company_id
      and cm.user_id = p_assigned_technician_id
      and cm.role = 'tech'
      and coalesce(cm.active, true) = true
  ) then
    raise exception
      'Assigned technician must be an active technician of the partner company.';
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


-- ============================================================================
-- Technical report DB guardrail
-- ============================================================================

create or replace function public.guard_partner_technical_report_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated.';
  end if;

  select wopa.*
  into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = new.partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if v_assignment.assignment_status not in ('in_progress', 'completed') then
    raise exception
      'Technical reports can only be edited while partner work is in progress or completed.';
  end if;

  if not (
    public.app_is_company_role(
      v_assignment.partner_company_id,
      array['owner', 'admin']
    )
    or (
      v_assignment.assigned_technician_id = auth.uid()
      and exists (
        select 1
        from public.company_members cm
        where cm.company_id = v_assignment.partner_company_id
          and cm.user_id = auth.uid()
          and cm.role = 'tech'
          and coalesce(cm.active, true) = true
      )
    )
  ) then
    raise exception
      'Only a partner owner/admin or the assigned active technician can edit this report.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_partner_technical_report_write_guard
on public.partner_technical_service_reports;

create trigger trg_partner_technical_report_write_guard
before insert or update
on public.partner_technical_service_reports
for each row
execute function public.guard_partner_technical_report_write();


-- ============================================================================
-- Partner technical report photo DB guardrail
-- ============================================================================

create or replace function public.guard_partner_technical_report_photo_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
  v_assignment_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated.';
  end if;

  v_assignment_id :=
    case
      when tg_op = 'DELETE' then old.partner_assignment_id
      else new.partner_assignment_id
    end;

  select wopa.*
  into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = v_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if v_assignment.assignment_status not in ('in_progress', 'completed') then
    raise exception
      'Photo evidence can only be changed while partner work is in progress or completed.';
  end if;

  if not (
    public.app_is_company_role(
      v_assignment.partner_company_id,
      array['owner', 'admin']
    )
    or (
      v_assignment.assigned_technician_id = auth.uid()
      and exists (
        select 1
        from public.company_members cm
        where cm.company_id = v_assignment.partner_company_id
          and cm.user_id = auth.uid()
          and cm.role = 'tech'
          and coalesce(cm.active, true) = true
      )
    )
  ) then
    raise exception
      'Only a partner owner/admin or the assigned active technician can change photo evidence.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_partner_technical_report_photo_write_guard
on public.partner_technical_service_report_photos;

create trigger trg_partner_technical_report_photo_write_guard
before insert or delete
on public.partner_technical_service_report_photos
for each row
execute function public.guard_partner_technical_report_photo_write();


-- ============================================================================
-- Remove anonymous mutation access
-- ============================================================================

revoke all
on function public.clear_partner_assignment_technician(uuid)
from anon;

revoke all
on function public.upsert_partner_technical_service_report(
  uuid, text, text, text, text, text, text, text, text, text,
  text, text, text, text, text, text, text, boolean, text
)
from anon;

revoke all
on function public.create_partner_technical_service_report_photo(
  uuid, text, text, text
)
from anon;

revoke all
on function public.delete_partner_technical_service_report_photo(uuid)
from anon;
