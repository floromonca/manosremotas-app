-- =========================================================
-- ManosRemotas — Multi-company relationships
-- Date: 2026-06-12
-- =========================================================
--
-- Purpose:
-- Add the minimum data model required for company-to-company
-- relationships and Work Order partner assignments.
--
-- This migration intentionally does NOT modify:
--
-- - invoices
-- - invoice_items
-- - invoice_work_orders
-- - work_orders.invoice_id
-- - current invoice uniqueness constraints
--
-- Billing/private commercial relationships will be designed later.
--
-- Core principle:
--
-- - Operational data may be shared.
-- - Pricing/commercial data must remain private.
--
-- =========================================================


-- =========================================================
-- 1. Company relationships
-- =========================================================

create table if not exists public.company_relationships (
  relationship_id uuid primary key default gen_random_uuid(),

  company_id uuid not null
    references public.companies(company_id) on delete cascade,

  related_company_id uuid not null
    references public.companies(company_id) on delete cascade,

  relationship_type text not null,

  status text not null default 'active',

  display_name text,
  notes text,

  created_by uuid
    references auth.users(id) on delete set null,

  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),

  constraint company_relationships_not_self_check
    check (company_id <> related_company_id),

  constraint company_relationships_type_check
    check (
      relationship_type in (
        'customer',
        'provider',
        'partner',
        'subcontractor'
      )
    ),

  constraint company_relationships_status_check
    check (
      status in (
        'pending',
        'active',
        'inactive',
        'blocked'
      )
    ),

  constraint company_relationships_unique
    unique (company_id, related_company_id, relationship_type)
);

create index if not exists idx_company_relationships_company
  on public.company_relationships(company_id);

create index if not exists idx_company_relationships_related_company
  on public.company_relationships(related_company_id);

create index if not exists idx_company_relationships_status
  on public.company_relationships(status);


-- =========================================================
-- 2. Work Order partner assignments
-- =========================================================

create table if not exists public.work_order_partner_assignments (
  partner_assignment_id uuid primary key default gen_random_uuid(),

  company_id uuid not null
    references public.companies(company_id) on delete cascade,

  work_order_id uuid not null
    references public.work_orders(work_order_id) on delete cascade,

  relationship_id uuid
    references public.company_relationships(relationship_id) on delete set null,

  partner_company_id uuid not null
    references public.companies(company_id) on delete cascade,

  assignment_status text not null default 'pending',

  scope_summary text,
  partner_instructions text,

  assigned_by uuid
    references auth.users(id) on delete set null,

  assigned_at timestamp with time zone not null default now(),
  accepted_at timestamp with time zone,
  started_at timestamp with time zone,
  completed_at timestamp with time zone,
  cancelled_at timestamp with time zone,

  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),

  constraint work_order_partner_assignments_not_self_check
    check (company_id <> partner_company_id),

  constraint work_order_partner_assignments_status_check
    check (
      assignment_status in (
        'pending',
        'accepted',
        'in_progress',
        'completed',
        'cancelled'
      )
    ),

  constraint work_order_partner_assignments_unique
    unique (company_id, work_order_id, partner_company_id)
);

create index if not exists idx_work_order_partner_assignments_company
  on public.work_order_partner_assignments(company_id);

create index if not exists idx_work_order_partner_assignments_partner_company
  on public.work_order_partner_assignments(partner_company_id);

create index if not exists idx_work_order_partner_assignments_work_order
  on public.work_order_partner_assignments(work_order_id);

create index if not exists idx_work_order_partner_assignments_status
  on public.work_order_partner_assignments(assignment_status);


-- =========================================================
-- 3. Row Level Security
-- =========================================================
--
-- First version:
--
-- Provider company owner/admin can manage relationships and assignments.
-- Related/partner company members can read relationship/assignment records.
--
-- This migration does NOT yet grant partner companies access to:
--
-- - work_orders
-- - work_order_items
-- - work_order_photos
-- - work_order_check_ins
-- - work_order_reports
--
-- Partner operational access must be designed separately through
-- server-side APIs, partner-safe views, or carefully scoped RLS.
--
-- =========================================================

alter table public.company_relationships enable row level security;

drop policy if exists company_relationships_select_members on public.company_relationships;
create policy company_relationships_select_members
on public.company_relationships
for select
to authenticated
using (
  public.app_is_company_member(company_id)
  or public.app_is_company_member(related_company_id)
);

drop policy if exists company_relationships_insert_owner_admin on public.company_relationships;
create policy company_relationships_insert_owner_admin
on public.company_relationships
for insert
to authenticated
with check (
  public.app_is_company_role(company_id, array['owner', 'admin'])
);

drop policy if exists company_relationships_update_owner_admin on public.company_relationships;
create policy company_relationships_update_owner_admin
on public.company_relationships
for update
to authenticated
using (
  public.app_is_company_role(company_id, array['owner', 'admin'])
)
with check (
  public.app_is_company_role(company_id, array['owner', 'admin'])
);

drop policy if exists company_relationships_delete_owner_admin on public.company_relationships;
create policy company_relationships_delete_owner_admin
on public.company_relationships
for delete
to authenticated
using (
  public.app_is_company_role(company_id, array['owner', 'admin'])
);


alter table public.work_order_partner_assignments enable row level security;

drop policy if exists work_order_partner_assignments_select_members on public.work_order_partner_assignments;
create policy work_order_partner_assignments_select_members
on public.work_order_partner_assignments
for select
to authenticated
using (
  public.app_is_company_member(company_id)
  or public.app_is_company_member(partner_company_id)
);

drop policy if exists work_order_partner_assignments_insert_owner_admin on public.work_order_partner_assignments;
create policy work_order_partner_assignments_insert_owner_admin
on public.work_order_partner_assignments
for insert
to authenticated
with check (
  public.app_is_company_role(company_id, array['owner', 'admin'])
  and exists (
    select 1
    from public.work_orders wo
    where wo.work_order_id = work_order_partner_assignments.work_order_id
      and wo.company_id = work_order_partner_assignments.company_id
  )
);

drop policy if exists work_order_partner_assignments_update_owner_admin on public.work_order_partner_assignments;
create policy work_order_partner_assignments_update_owner_admin
on public.work_order_partner_assignments
for update
to authenticated
using (
  public.app_is_company_role(company_id, array['owner', 'admin'])
)
with check (
  public.app_is_company_role(company_id, array['owner', 'admin'])
  and exists (
    select 1
    from public.work_orders wo
    where wo.work_order_id = work_order_partner_assignments.work_order_id
      and wo.company_id = work_order_partner_assignments.company_id
  )
);

drop policy if exists work_order_partner_assignments_delete_owner_admin on public.work_order_partner_assignments;
create policy work_order_partner_assignments_delete_owner_admin
on public.work_order_partner_assignments
for delete
to authenticated
using (
  public.app_is_company_role(company_id, array['owner', 'admin'])
);
