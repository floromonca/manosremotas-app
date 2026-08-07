-- Defense-in-depth boundary for inactive company memberships.
--
-- Existing legacy PERMISSIVE policies are not all consistent about checking
-- company_members.active. These RESTRICTIVE policies guarantee that an
-- authenticated user must hold an active membership in the target company
-- before any older permissive policy can grant access.
--
-- Platform superadmins remain compatible because enter-company creates an
-- active owner membership before entering the company.
--
-- Service-role/server operations continue to bypass RLS normally.

-- companies:
-- Do not restrict INSERT here because company bootstrap may create the company
-- before its first membership exists.
drop policy if exists companies_require_active_member_select on public.companies;
create policy companies_require_active_member_select
on public.companies
as restrictive
for select
to authenticated
using (public.app_is_company_member(company_id));

drop policy if exists companies_require_active_member_update on public.companies;
create policy companies_require_active_member_update
on public.companies
as restrictive
for update
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));

drop policy if exists companies_require_active_member_delete on public.companies;
create policy companies_require_active_member_delete
on public.companies
as restrictive
for delete
to authenticated
using (public.app_is_company_member(company_id));


-- company_invites
drop policy if exists company_invites_require_active_member on public.company_invites;
create policy company_invites_require_active_member
on public.company_invites
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));


-- company_members
drop policy if exists company_members_require_active_actor on public.company_members;
create policy company_members_require_active_actor
on public.company_members
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));


-- customers
drop policy if exists customers_require_active_member on public.customers;
create policy customers_require_active_member
on public.customers
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));


-- invoice_items
drop policy if exists invoice_items_require_active_member on public.invoice_items;
create policy invoice_items_require_active_member
on public.invoice_items
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));


-- invoices
drop policy if exists invoices_require_active_member on public.invoices;
create policy invoices_require_active_member
on public.invoices
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));


-- locations
drop policy if exists locations_require_active_member on public.locations;
create policy locations_require_active_member
on public.locations
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));


-- shifts
drop policy if exists shifts_require_active_member on public.shifts;
create policy shifts_require_active_member
on public.shifts
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));


-- work_order_audit
drop policy if exists work_order_audit_require_active_member on public.work_order_audit;
create policy work_order_audit_require_active_member
on public.work_order_audit
as restrictive
for select
to authenticated
using (public.app_is_company_member(company_id));


-- work_order_comments
drop policy if exists work_order_comments_require_active_member on public.work_order_comments;
create policy work_order_comments_require_active_member
on public.work_order_comments
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));


-- work_order_item_notes
drop policy if exists work_order_item_notes_require_active_member on public.work_order_item_notes;
create policy work_order_item_notes_require_active_member
on public.work_order_item_notes
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));


-- work_order_items
drop policy if exists work_order_items_require_active_member on public.work_order_items;
create policy work_order_items_require_active_member
on public.work_order_items
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));


-- work_orders
drop policy if exists work_orders_require_active_member on public.work_orders;
create policy work_orders_require_active_member
on public.work_orders
as restrictive
for all
to authenticated
using (public.app_is_company_member(company_id))
with check (public.app_is_company_member(company_id));
