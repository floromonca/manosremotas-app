# Supabase Database Inventory Results — ManosRemotas

## Purpose

This document summarizes the first real Supabase database inventory for ManosRemotas.

The goal is to understand the live database before implementing the multi-company workflow:

- Old Oak → Lemus → Reno Quality → Technicians
- ETB → Elíptica → Mayse → Engineers

This document is based on the inventory query saved in:

- docs/product/supabase-database-inventory-query.sql

## Important confirmation

The live Supabase database contains objects that are not fully documented in the local `supabase/sql` folder.

This confirms that the local repository is not the complete database source of truth yet.

Before adding new multi-company tables, the live schema must be considered the current source of truth.

## Current company model

The `companies` table is the main company/tenant table.

It includes fields for:

- company identity
- contact information
- address information
- logo
- invoice settings
- work order numbering
- check-in policy
- plan/subscription fields

Important fields include:

- company_id
- company_name
- status
- created_by
- country_code
- tax_rate_default
- company_email
- company_phone
- company_website
- logo_url
- invoice_prefix
- invoice_next_number
- work_order_prefix
- work_order_next_number
- check_in_policy
- default_geofence_radius_m
- plan_key
- subscription_status

## Current membership model

The `company_members` table connects users to companies.

Important fields:

- company_id
- user_id
- role
- created_at
- full_name
- email
- active

The primary key is:

- company_id
- user_id

This confirms that one user can belong to more than one company, because membership is defined by the pair `company_id + user_id`.

## Important role warning

The live database constraint visible in the inventory shows these roles:

- owner
- admin
- tech
- viewer

However, the app and some policies reference additional roles:

- office_staff
- accountant

This mismatch must be reviewed before extending permissions for partners/subcontractors.

Do not design partner permissions until this role model is clarified.

## Current Work Order model

The `work_orders` table is currently owned by one company through:

- company_id

Important fields include:

- work_order_id
- company_id
- created_by
- assigned_to
- status
- priority
- job_type
- customer_name
- customer_phone
- customer_email
- service_address
- description
- scheduled_for
- customer_id
- location_id
- invoice_id
- invoiced_at
- work_order_number
- location_rule
- tech_report
- site_report

Current Work Order assignment is user-based:

- assigned_to references auth.users(id)

There is no current partner company assignment field.

There is no current provider/partner/subcontractor relationship field in `work_orders`.

## Current Work Order relationship limits

The current Work Order model supports:

- one owning company
- one assigned user
- one main invoice connection
- company-scoped items
- company-scoped photos
- company-scoped check-ins
- company-scoped reports

It does not currently support:

- assigning a Work Order to another company
- partner company access
- subcontractor company execution
- multiple private commercial relationships on the same Work Order

## Current Work Order Reports

The live database contains:

- work_order_reports

Important fields include:

- work_order_report_id
- company_id
- work_order_id
- report_number
- status
- work_completed_summary
- recommendations
- customer_facing_note
- completion_statement
- generated_summary
- generated_at
- created_by
- updated_by
- created_at
- updated_at

Important constraint:

- UNIQUE (company_id, work_order_id)

This confirms one Professional Work Report per Work Order per company.

Important note:

`work_order_reports` exists in the live database but was not found in the local SQL files during earlier searches.

This should be documented as a database documentation gap.

## Current invoice model

The `invoices` table is company-owned through:

- company_id

Important fields include:

- invoice_id
- company_id
- work_order_id
- invoice_number
- status
- currency_code
- customer_name
- customer_phone
- customer_email
- billing_address
- subtotal
- tax_total
- total
- balance_due
- tax_profile_id
- tax_name
- tax_rate
- notes
- invoice_type
- period_start
- period_end

Important constraints/indexes found:

- UNIQUE (company_id, invoice_number)
- UNIQUE (work_order_id)
- UNIQUE (company_id, work_order_id) where work_order_id is not null

This means the current simple invoice model is limited to one main invoice per Work Order.

This is not enough for the future multi-company billing model.

## Current invoice_work_orders model

The `invoice_work_orders` table links invoices to Work Orders.

Important fields include:

- invoice_work_order_id
- company_id
- invoice_id
- work_order_id
- work_order_number_snapshot
- service_address_snapshot
- customer_name_snapshot
- subtotal_snapshot
- tax_snapshot
- total_snapshot
- created_at

This supports period invoices or invoices containing multiple Work Orders.

However, it does not solve private multi-company billing by itself.

It does not represent:

- Reno Quality → Lemus
- Lemus → Old Oak
- Mayse → Elíptica
- Elíptica → ETB

Those require a separate private billing relationship layer later.

## Current operational item model

The `work_order_items` table is company-scoped.

Important fields include:

- item_id
- company_id
- work_order_id
- item_type
- description
- quantity
- unit_price
- line_total
- taxable
- uom
- qty_planned
- qty_done
- tech_note
- pricing_status
- catalog_item_id
- pending_pricing

This is important because the app already separates technician operational reporting from pricing approval.

This supports the future principle:

- operational data may be shared
- pricing must remain private

## Current photos and check-ins

The `work_order_photos` table is company-scoped through:

- company_id
- work_order_id

The `work_order_check_ins` table is also company-scoped through:

- company_id
- work_order_id
- user_id

This means partner access will require either:

- partner-readable access policies, or
- a separate partner assignment/access table that grants controlled visibility.

## Current RLS model

RLS is enabled on the important tables reviewed.

The current RLS/security model is based mainly on:

- company_members
- company_id
- app_is_company_member
- app_is_company_role
- is_company_member
- is_company_role

This is a single-company membership model.

It does not currently represent company-to-company access.

## Current helper functions

Important helper functions found include:

- app_is_company_member
- app_is_company_role
- is_company_member
- is_company_role
- current_company_id
- allocate_next_invoice_number
- allocate_next_work_order_number
- generate_invoice_from_work_order
- generate_period_invoice
- generate_period_invoice_from_selection
- get_invoice_full
- get_eligible_work_orders_for_period
- check_in_to_work_order
- has_open_shift

These functions confirm that many workflows depend on `company_id` and current membership.

## Architecture risk

The current app and database are strongly company-scoped.

That is good for simple companies.

But for multi-company collaboration, we must not simply add partner users into the provider company.

That would mix company ownership, access, pricing, and invoices.

## Multi-company gap

The current database does not have a clear model for:

- provider company
- customer company
- partner company
- subcontractor company
- partner assignment
- partner operational access
- private billing relationship

Therefore, new tables are still needed.

## Recommended first migration direction

The first migration should focus only on relationship and operational assignment.

Recommended first tables:

- company_relationships
- work_order_partner_assignments

Do not start with invoices.

Do not remove or replace `work_orders.invoice_id`.

Do not remove or replace the current invoice model.

Do not modify the current invoice uniqueness constraints until the private billing layer is fully designed.

## Proposed company_relationships purpose

`company_relationships` should represent company-to-company relationships such as:

- Lemus works for Old Oak
- Reno Quality works for Lemus
- Elíptica works for ETB
- Mayse works for Elíptica

This table should not replace `company_members`.

Company members are users inside a company.

Company relationships are relationships between companies.

## Proposed work_order_partner_assignments purpose

`work_order_partner_assignments` should represent that a provider company assigned a Work Order, or part of a Work Order, to a partner/subcontractor company.

Example:

- Lemus owns the Work Order
- Reno Quality receives controlled operational access
- Reno technician executes the work
- Lemus keeps customer pricing private

## Critical implementation rule

Partner access must be operational first.

Billing comes later.

First objective:

- allow provider to assign Work Order to partner
- allow partner to see operational scope
- allow partner technician to add operational updates
- prevent partner from seeing provider customer pricing

## Open questions before SQL design

1. Should partner assignments be for the full Work Order or selected items/scope?
2. Should partner technicians create items directly or only update assigned items?
3. Should partner photos be stored in the same `work_order_photos` table?
4. Should partner check-ins use the same `work_order_check_ins` table?
5. Should partner companies be allowed to see customer contact details?
6. Should customers like Old Oak exist as companies, customers, or both?
7. How should we reconcile database roles with app roles such as `office_staff` and `accountant`?
8. Should partner access be managed by RLS or by server-side APIs first?

## Recommended next step

Before writing production SQL, draft a proposed migration for:

- company_relationships
- work_order_partner_assignments

Then review it against:

- existing company_members RLS
- existing work_orders RLS
- existing work_order_items guardrails
- existing invoices uniqueness constraints
- future private billing requirements

## Product decision

The live database confirms the baseline decision:

ManosRemotas should keep the current simple company workflow.

The multi-company workflow must be added as an optional advanced layer.

The first implementation must not redesign invoices.

The first implementation must create a safe relationship/access model between companies.

## Applied migration — 2026-06-12

The following migration was applied successfully in Supabase SQL Editor:

- supabase/sql/2026-06-12_multi_company_relationships.sql

Supabase returned:

- Success. No rows returned

Verification query confirmed that both tables exist in the live database:

- company_relationships
- work_order_partner_assignments

This migration added only the first multi-company relationship layer.

It did not modify:

- invoices
- invoice_items
- invoice_work_orders
- work_orders.invoice_id
- existing invoice uniqueness constraints
- existing Work Order operational RLS policies

Partner operational access is still not open yet.

Next design step:

- partner operational read model
- partner execution update model
- partner-safe APIs or views

## Applied RPC migration — 2026-06-12

The following migration was applied successfully in Supabase SQL Editor:

- supabase/sql/2026-06-12_get_partner_visible_work_orders.sql

Supabase returned:

- Success. No rows returned

Verification query confirmed that the RPC exists in the live database:

- get_partner_visible_work_orders
- routine_type: FUNCTION
- data_type: record

This RPC returns a partner-safe operational list of Work Orders assigned to a partner company.

The RPC intentionally does not expose:

- invoice_id
- invoiced_at
- customer_email
- customer_phone
- work_order_items
- unit_price
- line_total
- invoices
- invoice_items
- invoice_work_orders
- payroll
- provider margin
- provider internal commercial notes

The RPC validates access using:

- public.app_is_company_member(p_partner_company_id)

This keeps partner read access limited to users who belong to the requested partner company.

Next technical step:

- create a typed client function for get_partner_visible_work_orders
- then design a partner-facing UI after backend testing

## Browser RPC test — 2026-06-12

The RPC `get_partner_visible_work_orders` was tested from the local app browser console using an authenticated Cytelsat user.

Test context:

- Partner company: Cytelsat
- partner_company_id: 9cf65561-4ef7-4ade-a4d7-4b9fe59cf944
- Provider company: Empresa3
- provider_company_id: 28523bba-118c-4013-9fb0-f4efd1082920
- Work Order: WO-0002
- work_order_id: 21c41f7e-c007-432e-bc40-771af4dfb6b3
- partner_assignment_id: 88faf7eb-7fd2-44bf-a9c6-f9d5265c46c2

Browser console test:

- RPC returned status 200
- error was null
- data returned Array(1)

Returned safe fields included:

- partner_assignment_id
- work_order_id
- work_order_number
- provider_company_id
- partner_company_id
- job_type
- description
- priority
- scheduled_for
- work_order_status
- service_address
- assignment_status
- scope_summary
- partner_instructions
- assigned_at
- accepted_at
- started_at
- completed_at
- work_order_created_at
- assignment_created_at

The result did not expose:

- invoice_id
- invoiced_at
- customer_email
- customer_phone
- unit_price
- line_total
- invoice totals

Conclusion:

The first partner-safe operational read path is working from the app with a real authenticated session.

## Provider to partner UI test — 2026-06-12

A full provider-to-partner assignment flow was tested successfully from the local app UI.

Provider context:

- Provider company: Empresa3
- provider_company_id: 28523bba-118c-4013-9fb0-f4efd1082920
- Provider user role: owner

Partner context:

- Partner company: Cytelsat
- partner_company_id: 9cf65561-4ef7-4ade-a4d7-4b9fe59cf944

Test 1 — Existing assignment visible from provider Work Order detail:

- Work Order: WO-0002
- work_order_id: 21c41f7e-c007-432e-bc40-771af4dfb6b3
- The provider Work Order detail screen showed the Partner Assignment card.
- The existing Cytelsat assignment appeared with status `pending`.
- Scope and partner instructions were displayed correctly.

Test 2 — New assignment created from provider UI:

- Work Order: WO-0001
- work_order_id: 0e5aeba2-aed2-4b6e-a2b0-c8029b8ec765
- The provider selected Cytelsat from the Partner Assignment card.
- The provider entered an operational scope summary and partner instructions.
- The assignment was created successfully from the Work Order detail screen.
- The new assignment appeared under Current partner assignments with status `pending`.

Test 3 — Partner visibility confirmed:

- Active company was switched to Cytelsat.
- The partner-facing page `/work-orders/partner-assigned` showed two assigned Work Orders:
  - WO-0002
  - WO-0001

Security confirmation:

The partner-facing view showed operational fields only and did not expose:

- invoice_id
- invoiced_at
- invoice totals
- unit_price
- line_total
- provider margin
- customer billing information
- provider internal commercial notes

Conclusion:

The first complete provider-to-partner operational assignment flow is working end-to-end:

Provider Work Order detail → Partner Assignment → Partner Assigned Work Orders.

Invoices, pricing, photos, check-ins, reports, and partner execution status changes remain outside this completed block.

## Partner assignment response test — 2026-06-12

The partner assignment response flow was tested successfully from the local app UI.

RPC added:

- respond_to_work_order_partner_assignment

Purpose:

- Allow a partner company member to respond to a pending assignment using a controlled RPC.
- Avoid opening broad direct update access on `work_order_partner_assignments`.

Rules validated:

- Only `accepted` and `cancelled` responses are allowed.
- Only pending assignments can be updated.
- Access is validated through `public.app_is_company_member(wopa.partner_company_id)`.
- The RPC updates `accepted_at` when accepted.
- The RPC updates `cancelled_at` when cancelled.
- The RPC does not modify Work Order pricing, invoices, customer billing data, photos, check-ins, or reports.

UI test:

- Active partner company: Cytelsat
- Page tested: `/work-orders/partner-assigned`

Test results:

- WO-0002 was accepted from the partner-facing page.
- WO-0002 changed from `pending` to `accepted`.
- Accept / Decline buttons disappeared after acceptance.
- WO-0001 was declined from the partner-facing page.
- WO-0001 changed from `pending` to `cancelled`.
- WO-0001 disappeared from the partner-facing page because cancelled assignments are not included in the partner visible Work Orders RPC.

Provider confirmation:

- Active provider company: Empresa3
- Page tested: Work Order detail for WO-0001
- The provider-facing Partner Assignment card showed Cytelsat with status `cancelled`.

Security confirmation:

The partner response flow did not expose or modify:

- invoice_id
- invoiced_at
- invoice totals
- unit_price
- line_total
- provider margin
- customer billing information
- provider internal commercial notes

Conclusion:

The first partner response flow is working end-to-end:

Provider assigns Work Order → Partner accepts or declines → Provider can see the assignment result.

## Trial extension and new partner assignment acceptance test — 2026-06-12

During partner workflow testing, the test companies had expired starter trials.

Test companies:

- Empresa3
- company_id: 28523bba-118c-4013-9fb0-f4efd1082920
- Cytelsat
- company_id: 9cf65561-4ef7-4ade-a4d7-4b9fe59cf944

Both companies were updated from:

- subscription_status: trial_expired
- trial_ends_at: 2026-05-01

to:

- subscription_status: trialing
- trial_ends_at: 2026-07-12

This was acceptable because both companies are test companies used for the partner/subcontractor workflow validation.

New Work Order test:

- Provider company: Empresa3
- Partner company: Cytelsat
- Work Order: WO-0004
- Job type: Partner flow test
- partner_assignment_id: 5e63aa8a-385a-4a8b-a71c-d041cba0eb6f

Flow validated:

- Empresa3 created a new Work Order.
- Empresa3 assigned the Work Order to Cytelsat from the Work Order detail Partner Assignment card.
- Cytelsat saw the Work Order in `/work-orders/partner-assigned`.
- Cytelsat accepted the assignment from the partner-facing page.
- The database confirmed the assignment status as `accepted`.

Database confirmation:

- assignment_status: accepted
- assigned_at: 2026-06-12 16:03:22.361195+00
- accepted_at: 2026-06-12 16:04:45.200234+00
- cancelled_at: null
- started_at: null
- completed_at: null

Conclusion:

The provider-to-partner assignment flow was validated again using a newly created Work Order after extending the test company trials.

The flow remains limited to operational assignment visibility and response. Pricing, invoices, margins, and customer billing data remain outside the partner-facing view.
