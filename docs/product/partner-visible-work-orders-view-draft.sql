-- =========================================================
-- Draft — Partner Visible Work Orders View
-- ManosRemotas
-- =========================================================
--
-- Purpose:
-- Define a partner-safe read model for Work Orders assigned to
-- partner/subcontractor companies.
--
-- This is a DRAFT only.
-- Do not run in Supabase yet.
--
-- Core rule:
--
-- - Partners may see operational scope.
-- - Partners must not see pricing, invoices, margins, payroll,
--   or private customer relationship data.
--
-- =========================================================


-- =========================================================
-- Proposed view: public.partner_visible_work_orders
-- =========================================================
--
-- This view intentionally exposes only safe operational fields.
--
-- It does NOT expose:
--
-- - work_orders.invoice_id
-- - work_orders.invoiced_at
-- - work_orders.customer_email
-- - work_orders.customer_phone
-- - invoice totals
-- - work_order_items.unit_price
-- - work_order_items.line_total
-- - payroll
-- - provider internal commercial fields
--
-- =========================================================

create or replace view public.partner_visible_work_orders as
select
  wopa.partner_assignment_id,

  wo.work_order_id,
  wo.work_order_number,

  wopa.company_id as provider_company_id,
  wopa.partner_company_id,

  wo.job_type,
  wo.description,
  wo.priority,
  wo.scheduled_for,
  wo.status as work_order_status,
  wo.service_address,
  wo.created_at as work_order_created_at,

  wopa.assignment_status,
  wopa.scope_summary,
  wopa.partner_instructions,
  wopa.assigned_at,
  wopa.accepted_at,
  wopa.started_at,
  wopa.completed_at,
  wopa.cancelled_at,

  wopa.created_at as assignment_created_at,
  wopa.updated_at as assignment_updated_at

from public.work_order_partner_assignments wopa
join public.work_orders wo
  on wo.work_order_id = wopa.work_order_id
 and wo.company_id = wopa.company_id
where wopa.assignment_status in (
  'pending',
  'accepted',
  'in_progress',
  'completed'
);


-- =========================================================
-- Security design note
-- =========================================================
--
-- This draft assumes that final access should be enforced either by:
--
-- Option A:
-- A server-side API that queries this view and validates membership.
--
-- Option B:
-- A SECURITY INVOKER view in PostgreSQL 15+, combined with underlying RLS.
--
-- Option C:
-- A separate SECURITY DEFINER RPC function with explicit membership checks.
--
-- Important:
--
-- A plain view may not be safe enough by itself if ownership/security context
-- bypasses RLS unexpectedly.
--
-- Before converting this draft into a real migration, decide whether
-- ManosRemotas will expose partner Work Orders through:
--
-- - server-side API
-- - security invoker view
-- - RPC function
--
-- =========================================================


-- =========================================================
-- Recommended access rule
-- =========================================================
--
-- A row should be visible only when:
--
-- 1. The authenticated user is a member of provider_company_id, or
-- 2. The authenticated user is a member of partner_company_id.
--
-- In SQL terms:
--
-- public.app_is_company_member(provider_company_id)
-- or public.app_is_company_member(partner_company_id)
--
-- However, this rule should not be added blindly to the view until the final
-- security strategy is selected.
--
-- =========================================================


-- =========================================================
-- Suggested test query after future migration
-- =========================================================
--
-- select *
-- from public.partner_visible_work_orders
-- limit 20;
--
-- Verify that the result does not include:
--
-- - invoice_id
-- - invoiced_at
-- - customer_email
-- - customer_phone
-- - unit_price
-- - line_total
-- - invoice totals
--
-- =========================================================
