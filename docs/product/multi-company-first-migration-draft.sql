-- =========================================================
-- ManosRemotas — Multi-company workflow draft migration
-- Draft only. Do not run in Supabase yet.
-- =========================================================
--
-- Purpose:
-- Add the minimum data model required to represent:
--
-- - Provider/Main contractor company
-- - Customer company
-- - Partner/Subcontractor company
-- - Work Order partner assignment
--
-- This draft intentionally does NOT modify:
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
-- Existing model:
--
-- - company_members = users inside one company
-- - company_relationships = relationships between companies
-- - work_order_partner_assignments = controlled operational assignment
--   from one company to another company
--
-- =========================================================


-- =========================================================
-- 1. Company relationships
-- =========================================================
--
-- From the perspective of `company_id`:
--
-- - relationship_type = 'customer'
--   Example: Lemus has Old Oak as a customer company.
--
-- - relationship_type = 'subcontractor'
--   Example: Lemus has Reno Quality as a subcontractor company.
--
-- - relationship_type = 'provider'
--   Example: Old Oak has Lemus as a provider company.
--
-- - relationship_type = 'partner'
--   Generic partner relationship.
--
-- Important:
-- This table does not replace company_members.
-- company_members controls users inside a company.
-- company_relationships controls company-to-company relationships.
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
--
-- Represents that a provider/main contractor assigned a Work Order
-- to a partner/subcontractor company for operational execution.
--
-- Example:
--
-- - Lemus owns the Work Order.
-- - Reno Quality receives controlled operational access.
-- - Reno technicians execute the work.
-- - Lemus pricing to Old Oak remains private.
--
-- Important:
-- This table does not create private invoices.
-- It only creates operational assignment.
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
-- Related/partner company members can read the relationship/assignment.
--
-- Partner write access is intentionally NOT opened yet.
-- Partner execution updates should be designed separately after reviewing:
--
-- - work_order_items guardrails
-- - work_order_photos policies
-- - work_order_check_ins policies
-- - pricing visibility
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


-- =========================================================
-- 4. Design notes before production
-- =========================================================
--
-- Before moving this draft to supabase/sql:
--
-- 1. Decide whether partner assignment is full Work Order or item-level.
-- 2. Decide whether partner technicians can create work_order_items.
-- 3. Decide whether partner photos use work_order_photos or a new table.
-- 4. Decide whether partner check-ins use work_order_check_ins or a new table.
-- 5. Decide what customer fields partner companies may see.
-- 6. Reconcile DB role constraint with app roles:
--    - owner
--    - admin
--    - tech
--    - viewer
--    - office_staff
--    - accountant
-- 7. Consider server-side APIs before opening partner write RLS.
--
-- =========================================================

-- =========================================================
-- 5. Current draft limitations
-- =========================================================
--
-- This draft only creates:
--
-- - company-to-company relationship records
-- - partner assignment records
-- - read access to those records for both sides
--
-- This draft does NOT yet grant partner companies access to:
--
-- - work_orders
-- - work_order_items
-- - work_order_photos
-- - work_order_check_ins
-- - work_order_reports
--
-- That access must be designed separately.
--
-- Reason:
-- The current live database is strongly company-scoped through company_id,
-- company_members, and RLS helper functions.
--
-- Opening partner access directly on operational tables could accidentally
-- expose pricing, customer data, invoice data, or internal provider notes.
--
-- Therefore, partner operational visibility must be designed in a second step,
-- preferably through:
--
-- - server-side APIs first, or
-- - carefully scoped partner-readable RLS policies, or
-- - dedicated partner-facing views/tables
--
-- This limitation is intentional.
-- =========================================================
