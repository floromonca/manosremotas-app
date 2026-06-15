-- Partner Technical Service Report RPCs
-- Controlled read/write access for Partner Work technical reports.
--
-- This file assumes partner_technical_service_reports already exists.
-- Do not expose direct broad insert/update/delete policies.

create or replace function public.get_partner_technical_service_report(
  p_partner_assignment_id uuid
)
returns table (
  partner_technical_service_report_id uuid,
  partner_assignment_id uuid,
  company_id uuid,
  partner_company_id uuid,
  work_order_id uuid,
  report_number text,
  status text,
  service_type text,
  site_name text,
  city text,
  contact_name text,
  service_area text,
  system_serviced text,
  external_ticket_number text,
  initial_operating_condition text,
  reported_alarm_failure_or_event text,
  work_performed text,
  diagnosis_cause text,
  corrective_actions_solution text,
  final_operating_condition text,
  materials_tools_spare_parts text,
  observations_recommendations text,
  started_at timestamptz,
  completed_at timestamptz,
  performed_by uuid,
  received_by_name text,
  has_pending_items boolean,
  pending_items_notes text,
  submitted_at timestamptz,
  approved_at timestamptz,
  rejected_at timestamptz,
  rejection_reason text,
  created_by uuid,
  updated_by uuid,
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
    public.app_is_company_member(v_assignment.company_id)
    or public.app_is_company_member(v_assignment.partner_company_id)
  ) then
    raise exception 'Access denied for partner technical service report.';
  end if;

  return query
  select
    report.partner_technical_service_report_id,
    report.partner_assignment_id,
    report.company_id,
    report.partner_company_id,
    report.work_order_id,
    report.report_number,
    report.status,
    report.service_type,
    report.site_name,
    report.city,
    report.contact_name,
    report.service_area,
    report.system_serviced,
    report.external_ticket_number,
    report.initial_operating_condition,
    report.reported_alarm_failure_or_event,
    report.work_performed,
    report.diagnosis_cause,
    report.corrective_actions_solution,
    report.final_operating_condition,
    report.materials_tools_spare_parts,
    report.observations_recommendations,
    report.started_at,
    report.completed_at,
    report.performed_by,
    report.received_by_name,
    report.has_pending_items,
    report.pending_items_notes,
    report.submitted_at,
    report.approved_at,
    report.rejected_at,
    report.rejection_reason,
    report.created_by,
    report.updated_by,
    report.created_at,
    report.updated_at
  from public.partner_technical_service_reports report
  where report.partner_assignment_id = p_partner_assignment_id;
end;
$$;

create or replace function public.upsert_partner_technical_service_report(
  p_partner_assignment_id uuid,
  p_service_type text default null,
  p_site_name text default null,
  p_city text default null,
  p_contact_name text default null,
  p_service_area text default null,
  p_system_serviced text default null,
  p_external_ticket_number text default null,
  p_initial_operating_condition text default null,
  p_reported_alarm_failure_or_event text default null,
  p_work_performed text default null,
  p_diagnosis_cause text default null,
  p_corrective_actions_solution text default null,
  p_final_operating_condition text default null,
  p_materials_tools_spare_parts text default null,
  p_observations_recommendations text default null,
  p_received_by_name text default null,
  p_has_pending_items boolean default false,
  p_pending_items_notes text default null
)
returns table (
  partner_technical_service_report_id uuid,
  partner_assignment_id uuid,
  company_id uuid,
  partner_company_id uuid,
  work_order_id uuid,
  report_number text,
  status text,
  service_type text,
  site_name text,
  city text,
  contact_name text,
  service_area text,
  system_serviced text,
  external_ticket_number text,
  initial_operating_condition text,
  reported_alarm_failure_or_event text,
  work_performed text,
  diagnosis_cause text,
  corrective_actions_solution text,
  final_operating_condition text,
  materials_tools_spare_parts text,
  observations_recommendations text,
  started_at timestamptz,
  completed_at timestamptz,
  performed_by uuid,
  received_by_name text,
  has_pending_items boolean,
  pending_items_notes text,
  submitted_at timestamptz,
  approved_at timestamptz,
  rejected_at timestamptz,
  rejection_reason text,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
  v_service_type text;
  v_can_edit boolean;
begin
  v_service_type := nullif(trim(coalesce(p_service_type, '')), '');

  if v_service_type is not null
    and v_service_type not in (
      'preventive_maintenance',
      'corrective_maintenance',
      'technical_assistance',
      'emergency_attention'
    )
  then
    raise exception 'Invalid service type.';
  end if;

  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if v_assignment.assignment_status not in ('accepted', 'in_progress', 'completed') then
    raise exception 'Partner technical service report can only be edited for accepted, in progress, or completed partner work.';
  end if;

  v_can_edit :=
    public.app_is_company_role(v_assignment.partner_company_id, array['owner', 'admin'])
    or (
      public.app_is_company_member(v_assignment.partner_company_id)
      and v_assignment.assigned_technician_id = auth.uid()
    );

  if not v_can_edit then
    raise exception 'Only the partner admin or assigned partner technician can edit this report.';
  end if;

  return query
  insert into public.partner_technical_service_reports (
    partner_assignment_id,
    company_id,
    partner_company_id,
    work_order_id,
    status,
    service_type,
    site_name,
    city,
    contact_name,
    service_area,
    system_serviced,
    external_ticket_number,
    initial_operating_condition,
    reported_alarm_failure_or_event,
    work_performed,
    diagnosis_cause,
    corrective_actions_solution,
    final_operating_condition,
    materials_tools_spare_parts,
    observations_recommendations,
    started_at,
    completed_at,
    performed_by,
    received_by_name,
    has_pending_items,
    pending_items_notes,
    created_by,
    updated_by
  )
  values (
    v_assignment.partner_assignment_id,
    v_assignment.company_id,
    v_assignment.partner_company_id,
    v_assignment.work_order_id,
    'draft',
    v_service_type,
    nullif(trim(coalesce(p_site_name, '')), ''),
    nullif(trim(coalesce(p_city, '')), ''),
    nullif(trim(coalesce(p_contact_name, '')), ''),
    nullif(trim(coalesce(p_service_area, '')), ''),
    nullif(trim(coalesce(p_system_serviced, '')), ''),
    nullif(trim(coalesce(p_external_ticket_number, '')), ''),
    nullif(trim(coalesce(p_initial_operating_condition, '')), ''),
    nullif(trim(coalesce(p_reported_alarm_failure_or_event, '')), ''),
    nullif(trim(coalesce(p_work_performed, '')), ''),
    nullif(trim(coalesce(p_diagnosis_cause, '')), ''),
    nullif(trim(coalesce(p_corrective_actions_solution, '')), ''),
    nullif(trim(coalesce(p_final_operating_condition, '')), ''),
    nullif(trim(coalesce(p_materials_tools_spare_parts, '')), ''),
    nullif(trim(coalesce(p_observations_recommendations, '')), ''),
    v_assignment.started_at,
    v_assignment.completed_at,
    coalesce(v_assignment.assigned_technician_id, auth.uid()),
    nullif(trim(coalesce(p_received_by_name, '')), ''),
    coalesce(p_has_pending_items, false),
    nullif(trim(coalesce(p_pending_items_notes, '')), ''),
    auth.uid(),
    auth.uid()
  )
  on conflict on constraint partner_technical_service_reports_unique_assignment
  do update set
    service_type = excluded.service_type,
    site_name = excluded.site_name,
    city = excluded.city,
    contact_name = excluded.contact_name,
    service_area = excluded.service_area,
    system_serviced = excluded.system_serviced,
    external_ticket_number = excluded.external_ticket_number,
    initial_operating_condition = excluded.initial_operating_condition,
    reported_alarm_failure_or_event = excluded.reported_alarm_failure_or_event,
    work_performed = excluded.work_performed,
    diagnosis_cause = excluded.diagnosis_cause,
    corrective_actions_solution = excluded.corrective_actions_solution,
    final_operating_condition = excluded.final_operating_condition,
    materials_tools_spare_parts = excluded.materials_tools_spare_parts,
    observations_recommendations = excluded.observations_recommendations,
    started_at = v_assignment.started_at,
    completed_at = v_assignment.completed_at,
    performed_by = coalesce(v_assignment.assigned_technician_id, auth.uid()),
    received_by_name = excluded.received_by_name,
    has_pending_items = excluded.has_pending_items,
    pending_items_notes = excluded.pending_items_notes,
    updated_by = auth.uid(),
    updated_at = now()
  returning
    partner_technical_service_reports.partner_technical_service_report_id,
    partner_technical_service_reports.partner_assignment_id,
    partner_technical_service_reports.company_id,
    partner_technical_service_reports.partner_company_id,
    partner_technical_service_reports.work_order_id,
    partner_technical_service_reports.report_number,
    partner_technical_service_reports.status,
    partner_technical_service_reports.service_type,
    partner_technical_service_reports.site_name,
    partner_technical_service_reports.city,
    partner_technical_service_reports.contact_name,
    partner_technical_service_reports.service_area,
    partner_technical_service_reports.system_serviced,
    partner_technical_service_reports.external_ticket_number,
    partner_technical_service_reports.initial_operating_condition,
    partner_technical_service_reports.reported_alarm_failure_or_event,
    partner_technical_service_reports.work_performed,
    partner_technical_service_reports.diagnosis_cause,
    partner_technical_service_reports.corrective_actions_solution,
    partner_technical_service_reports.final_operating_condition,
    partner_technical_service_reports.materials_tools_spare_parts,
    partner_technical_service_reports.observations_recommendations,
    partner_technical_service_reports.started_at,
    partner_technical_service_reports.completed_at,
    partner_technical_service_reports.performed_by,
    partner_technical_service_reports.received_by_name,
    partner_technical_service_reports.has_pending_items,
    partner_technical_service_reports.pending_items_notes,
    partner_technical_service_reports.submitted_at,
    partner_technical_service_reports.approved_at,
    partner_technical_service_reports.rejected_at,
    partner_technical_service_reports.rejection_reason,
    partner_technical_service_reports.created_by,
    partner_technical_service_reports.updated_by,
    partner_technical_service_reports.created_at,
    partner_technical_service_reports.updated_at;
end;
$$;

do $$
declare
  v_get_function regprocedure;
  v_upsert_function regprocedure;
begin
  select p.oid::regprocedure
    into v_get_function
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'get_partner_technical_service_report'
  limit 1;

  select p.oid::regprocedure
    into v_upsert_function
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'upsert_partner_technical_service_report'
  limit 1;

  if v_get_function is null then
    raise exception 'get_partner_technical_service_report function not found.';
  end if;

  if v_upsert_function is null then
    raise exception 'upsert_partner_technical_service_report function not found.';
  end if;

  execute format('revoke all on function %s from public', v_get_function);
  execute format('revoke all on function %s from public', v_upsert_function);

  execute format('grant execute on function %s to authenticated', v_get_function);
  execute format('grant execute on function %s to authenticated', v_upsert_function);
end;
$$;
