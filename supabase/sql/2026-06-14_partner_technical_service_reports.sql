-- Partner Technical Service Reports
-- This module stores structured field execution reports for Partner Work.
-- It is intentionally separate from work_order_reports and work_order_photos.
--
-- Ownership model:
-- - company_id = provider company that owns the original Work Order
-- - partner_company_id = partner/subcontractor company executing the work
-- - partner_assignment_id = work_order_partner_assignments.partner_assignment_id
--
-- This table must not store pricing, invoices, margins, payroll, rates, costs, or billing data.

create table if not exists public.partner_technical_service_reports (
  partner_technical_service_report_id uuid primary key default gen_random_uuid(),

  partner_assignment_id uuid not null
    references public.work_order_partner_assignments(partner_assignment_id)
    on delete cascade,

  company_id uuid not null
    references public.companies(company_id)
    on delete cascade,

  partner_company_id uuid not null
    references public.companies(company_id)
    on delete cascade,

  work_order_id uuid not null
    references public.work_orders(work_order_id)
    on delete cascade,

  report_number text,

  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'approved', 'rejected')),

  service_type text
    check (
      service_type is null
      or service_type in (
        'preventive_maintenance',
        'corrective_maintenance',
        'technical_assistance',
        'emergency_attention'
      )
    ),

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

  performed_by uuid references public.profiles(id),
  received_by_name text,

  has_pending_items boolean default false,
  pending_items_notes text,

  submitted_at timestamptz,
  approved_at timestamptz,
  rejected_at timestamptz,
  rejection_reason text,

  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint partner_technical_service_reports_unique_assignment
    unique (partner_assignment_id),

  constraint partner_technical_service_reports_company_match
    check (company_id <> partner_company_id),

  constraint partner_technical_service_reports_time_check
    check (
      started_at is null
      or completed_at is null
      or completed_at >= started_at
    )
);

create table if not exists public.partner_technical_service_report_photos (
  photo_id uuid primary key default gen_random_uuid(),

  partner_technical_service_report_id uuid not null
    references public.partner_technical_service_reports(partner_technical_service_report_id)
    on delete cascade,

  partner_assignment_id uuid not null
    references public.work_order_partner_assignments(partner_assignment_id)
    on delete cascade,

  company_id uuid not null
    references public.companies(company_id)
    on delete cascade,

  partner_company_id uuid not null
    references public.companies(company_id)
    on delete cascade,

  uploaded_by uuid not null references public.profiles(id),

  category text not null
    check (category in ('before', 'during', 'after', 'issue', 'material', 'other')),

  file_url text not null,
  caption text,

  created_at timestamptz not null default now()
);

create index if not exists idx_partner_tsr_assignment
  on public.partner_technical_service_reports(partner_assignment_id);

create index if not exists idx_partner_tsr_provider_company
  on public.partner_technical_service_reports(company_id);

create index if not exists idx_partner_tsr_partner_company
  on public.partner_technical_service_reports(partner_company_id);

create index if not exists idx_partner_tsr_work_order
  on public.partner_technical_service_reports(work_order_id);

create index if not exists idx_partner_tsr_status
  on public.partner_technical_service_reports(status);

create index if not exists idx_partner_tsr_photos_report
  on public.partner_technical_service_report_photos(partner_technical_service_report_id);

create index if not exists idx_partner_tsr_photos_assignment
  on public.partner_technical_service_report_photos(partner_assignment_id);

create index if not exists idx_partner_tsr_photos_partner_company
  on public.partner_technical_service_report_photos(partner_company_id);

alter table public.partner_technical_service_reports enable row level security;
alter table public.partner_technical_service_report_photos enable row level security;

drop policy if exists partner_tsr_select_members
on public.partner_technical_service_reports;

create policy partner_tsr_select_members
on public.partner_technical_service_reports
for select
to authenticated
using (
  public.app_is_company_member(company_id)
  or public.app_is_company_member(partner_company_id)
);

drop policy if exists partner_tsr_photos_select_members
on public.partner_technical_service_report_photos;

create policy partner_tsr_photos_select_members
on public.partner_technical_service_report_photos
for select
to authenticated
using (
  public.app_is_company_member(company_id)
  or public.app_is_company_member(partner_company_id)
);

-- Write access should be added through controlled RPCs in the next step.
-- Do not open broad direct insert/update/delete policies yet.
