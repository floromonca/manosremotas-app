-- =========================================================
-- Draft — get_partner_visible_work_orders RPC
-- ManosRemotas
-- =========================================================
--
-- Purpose:
-- Return a safe list of Work Orders assigned to a partner company.
--
-- This is a DRAFT only.
-- Do not run in Supabase yet.
--
-- Core rule:
--
-- - Partner users may see assigned operational scope.
-- - Partner users must not see invoices, prices, margins,
--   payroll, or unrestricted customer contact information.
--
-- =========================================================


-- =========================================================
-- Proposed RPC
-- =========================================================

create or replace function public.get_partner_visible_work_orders(
  p_partner_company_id uuid
)
returns table (
  partner_assignment_id uuid,
  work_order_id uuid,
  work_order_number text,
  provider_company_id uuid,
  partner_company_id uuid,
  job_type text,
  description text,
  priority text,
  scheduled_for timestamp with time zone,
  work_order_status text,
  service_address text,
  assignment_status text,
  scope_summary text,
  partner_instructions text,
  assigned_at timestamp with time zone,
  accepted_at timestamp with time zone,
  started_at timestamp with time zone,
  completed_at timestamp with time zone,
  work_order_created_at timestamp with time zone,
  assignment_created_at timestamp with time zone,
  assignment_updated_at timestamp with time zone
)
language sql
security definer
set search_path = public
as $$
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

    wopa.assignment_status,
    wopa.scope_summary,
    wopa.partner_instructions,
    wopa.assigned_at,
    wopa.accepted_at,
    wopa.started_at,
    wopa.completed_at,

    wo.created_at as work_order_created_at,
    wopa.created_at as assignment_created_at,
    wopa.updated_at as assignment_updated_at

  from public.work_order_partner_assignments wopa
  join public.work_orders wo
    on wo.work_order_id = wopa.work_order_id
   and wo.company_id = wopa.company_id

  where wopa.partner_company_id = p_partner_company_id
    and wopa.assignment_status in (
      'pending',
      'accepted',
      'in_progress',
      'completed'
    )
    and public.app_is_company_member(p_partner_company_id);
$$;


-- =========================================================
-- Permissions
-- =========================================================
--
-- This function should be executable by authenticated users only.
--
-- Future migration should include:
--
-- revoke all on function public.get_partner_visible_work_orders(uuid) from public;
-- grant execute on function public.get_partner_visible_work_orders(uuid) to authenticated;
--
-- =========================================================


-- =========================================================
-- Important safety notes
-- =========================================================
--
-- This RPC intentionally does NOT return:
--
-- - wo.invoice_id
-- - wo.invoiced_at
-- - wo.customer_email
-- - wo.customer_phone
-- - work_order_items.unit_price
-- - work_order_items.line_total
-- - invoice totals
-- - payroll
-- - provider margin
-- - provider internal commercial notes
--
-- This RPC intentionally does NOT join:
--
-- - invoices
-- - invoice_items
-- - invoice_work_orders
-- - work_order_items
-- - work_order_photos
-- - work_order_check_ins
-- - work_order_reports
--
-- =========================================================


-- =========================================================
-- Test queries after future migration
-- =========================================================
--
-- 1. As a partner company member:
--
-- select *
-- from public.get_partner_visible_work_orders('<partner_company_id>');
--
-- Expected:
--
-- - returns only Work Orders assigned to that partner company
-- - does not return invoice/pricing/customer contact fields
--
-- 2. As a user who is not a member of the partner company:
--
-- select *
-- from public.get_partner_visible_work_orders('<partner_company_id>');
--
-- Expected:
--
-- - returns zero rows
--
-- =========================================================


-- =========================================================
-- Proposed execution permissions for future migration
-- =========================================================
--
-- Include these statements when converting this draft into a real migration:
--
-- revoke all on function public.get_partner_visible_work_orders(uuid) from public;
-- grant execute on function public.get_partner_visible_work_orders(uuid) to authenticated;
--
-- =========================================================
