# Partner Operational API Strategy v1 — ManosRemotas

## Purpose

This document defines the safest first strategy to expose assigned Work Orders to partner/subcontractor companies.

This comes after:

- company_relationships
- work_order_partner_assignments
- partner operational read model
- partner visible Work Orders view draft

## Core decision

For v1, ManosRemotas should expose partner operational data through a controlled RPC or server-side API.

Do not expose partner operational data through unrestricted table access.

Do not rely on a plain public view alone.

## Why RPC/API first

The partner workflow has sensitive boundaries:

- Lemus owns the Work Order.
- Reno Quality may need operational visibility.
- Reno Quality must not see Lemus pricing.
- Reno Quality must not see Lemus invoices.
- Reno Quality must not see Lemus margins.
- Reno Quality must not see unrestricted customer contact data.

A controlled RPC/API allows ManosRemotas to validate access before returning data.

## Recommended v1 approach

Create a controlled read function or API route that returns assigned partner Work Orders.

Recommended name for Supabase RPC:

- get_partner_visible_work_orders

## Required input

The function/API should receive:

- partner_company_id

Optional future filters:

- assignment_status
- scheduled_from
- scheduled_to
- search
- limit
- offset

## Required access validation

The function/API must check:

1. The authenticated user exists.
2. The authenticated user is a member of partner_company_id.
3. The Work Order has an assignment where work_order_partner_assignments.partner_company_id = partner_company_id.
4. The assignment_status is not cancelled for the default active list.
5. The function/API returns only safe fields.

Provider users should use a different provider-facing endpoint later.

## Safe fields to return

The function/API may return:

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
- assignment_updated_at

## Fields never returned in v1

The function/API must not return:

- invoice_id
- invoiced_at
- customer_email
- customer_phone
- unit_price
- line_total
- taxable
- invoice totals
- payroll
- provider internal notes
- provider margin
- customer billing/payment fields

## Work Order items

Do not return raw work_order_items in this first API.

Reason:

work_order_items contains pricing fields.

A future partner-safe items API may return only:

- item_id
- item_type
- description
- qty_planned
- qty_done
- uom
- tech_note if intended for partner

But not:

- unit_price
- line_total
- taxable
- pricing_status
- pending_pricing

## Photos

Do not return raw work_order_photos in this first API.

Future design should support:

- partner-visible photos
- partner-uploaded photos
- provider-internal photos
- customer-facing photos

## Check-ins

Do not return or write raw work_order_check_ins in this first API.

Future design should define partner check-in behavior separately.

## Reports

Do not return full work_order_reports in this first API.

Future design may define:

- partner execution report
- partner-safe completion summary
- provider-controlled shared report

## Recommended Supabase RPC shape

Conceptual function:

Function name:

- public.get_partner_visible_work_orders

Input:

- p_partner_company_id uuid

Returns table:

- partner_assignment_id uuid
- work_order_id uuid
- work_order_number text
- provider_company_id uuid
- partner_company_id uuid
- job_type text
- description text
- priority text
- scheduled_for timestamp with time zone
- work_order_status text
- service_address text
- assignment_status text
- scope_summary text
- partner_instructions text
- assigned_at timestamp with time zone
- accepted_at timestamp with time zone
- started_at timestamp with time zone
- completed_at timestamp with time zone
- work_order_created_at timestamp with time zone
- assignment_created_at timestamp with time zone
- assignment_updated_at timestamp with time zone

Security recommendation:

- language sql or plpgsql
- security definer
- set search_path = public
- include explicit membership validation

Required membership validation:

- public.app_is_company_member(p_partner_company_id)

If the user is not a member of the partner company, return no rows.

## Recommended query logic

The function should query:

- work_order_partner_assignments
- work_orders

Join condition:

- work_orders.work_order_id = work_order_partner_assignments.work_order_id
- work_orders.company_id = work_order_partner_assignments.company_id

Filter:

- work_order_partner_assignments.partner_company_id = p_partner_company_id
- work_order_partner_assignments.assignment_status in pending, accepted, in_progress, completed

Access condition:

- public.app_is_company_member(p_partner_company_id)

## Provider-facing access

Provider access should be separate.

Do not use the partner endpoint for Lemus admin workflows.

Future provider endpoint could be:

- get_provider_partner_assignments
- list_work_order_partner_assignments_for_provider

Provider users may need:

- all partner assignment statuses
- cancelled assignments
- partner company name
- assignment management actions

## UI direction

Future partner UI could show:

- Assigned Work Orders
- Assignment status
- Job location
- Schedule
- Scope
- Instructions
- Start / complete actions later

Do not show:

- invoice card
- pricing card
- customer billing info
- provider internal report
- payroll

## Version 1 implementation order

1. Draft RPC SQL in docs/product.
2. Review returned fields.
3. Review access validation.
4. Convert to migration in supabase/sql.
5. Run in Supabase SQL Editor.
6. Test with SQL.
7. Add typed client function.
8. Add UI only after backend behavior is confirmed.

## Decision for now

Use a controlled RPC/API-first approach.

Do not expose partner operational access through direct RLS on core Work Order tables yet.

Do not expose raw Work Order items, photos, check-ins, reports, or invoices yet.
