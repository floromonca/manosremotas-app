# Partner Operational Read Model v1 — ManosRemotas

## Purpose

This document defines what a partner/subcontractor company can safely read when a Work Order is assigned to them.

This is the next layer after:

- company_relationships
- work_order_partner_assignments

The goal is to allow operational collaboration without exposing commercial/private information.

## Core principle

Partners should see enough information to execute the work.

Partners should not see pricing, invoices, margins, payroll, or private customer relationship data.

## Example scenario

- Old Oak is the final customer.
- Lemus owns the Work Order.
- Lemus assigns the Work Order to Reno Quality.
- Reno Quality sends its technician.
- Reno Quality needs operational information to do the job.
- Reno Quality must not see Lemus pricing or invoice information.

## Current database state

The first migration created:

- company_relationships
- work_order_partner_assignments

The first migration did not open partner access to:

- work_orders
- work_order_items
- work_order_photos
- work_order_check_ins
- work_order_reports
- invoices
- invoice_items
- invoice_work_orders

This is intentional.

## Recommended v1 approach

Do not give partners direct unrestricted access to `work_orders`.

Instead, create a partner-safe read model.

Preferred implementation options:

1. Server-side API that returns only safe fields.
2. Database view exposing only safe fields.
3. Later, carefully scoped RLS policies if needed.

For v1, the safest direction is:

- create a partner-safe read view or server-side query
- expose only selected fields
- keep write actions separate

## Partner-visible Work Order fields

The partner company may see:

- work_order_id
- work_order_number
- company_id of provider
- partner_company_id
- partner_assignment_id
- assignment_status
- scope_summary
- partner_instructions
- job_type
- description
- priority
- scheduled_for
- status
- service_address
- created_at

These fields are operational and help the partner understand the job.

## Partner-hidden Work Order fields

The partner company must not see:

- invoice_id
- invoiced_at
- customer_email by default
- customer_phone by default
- customer billing details
- internal pricing
- invoice status
- provider internal commercial notes
- provider payroll information

## Customer information rule

For v1, customer contact visibility should be limited.

Recommended default:

Partner can see:

- service address
- job description
- job schedule

Partner cannot see by default:

- customer email
- customer phone
- billing details
- payment terms
- customer internal notes

Future option:

Add explicit sharing flags, for example:

- share_site_contact_name
- share_site_contact_phone
- share_customer_email

But do not add these in the first read model unless necessary.

## Work Order items rule

`work_order_items` contains pricing fields.

Examples:

- unit_price
- line_total
- taxable
- pricing_status
- pending_pricing

Because of this, partners should not receive raw `work_order_items` rows.

If item visibility is needed later, use a partner-safe item view or API response with only:

- item_id
- item_type
- description
- quantity or qty_planned
- qty_done if operationally needed
- uom
- tech_note if intended for partner

Do not expose:

- unit_price
- line_total
- taxable
- pricing_status
- pending_pricing
- catalog pricing

## Photos rule

Partner should not automatically see all provider photos.

Future model should distinguish:

- provider internal photos
- partner-visible photos
- partner-uploaded photos
- customer-facing photos

For v1, do not open direct RLS on `work_order_photos`.

Use API or a partner-safe photo model later.

## Check-ins rule

Partner check-ins should be designed separately.

Do not immediately open `work_order_check_ins` to partner companies.

Possible future approach:

- partner_work_order_check_ins table
- or server-side API that validates assignment before insert

## Reports rule

Partner should not automatically see full `work_order_reports`.

Reason:

Reports may contain customer-facing summary, internal provider notes, photos, recommendations, and completion statements.

Future option:

Create a partner-safe report view or partner execution report.

## Proposed partner-safe read view

A future view may be named:

- partner_visible_work_orders

Conceptual shape:

- partner_assignment_id
- work_order_id
- provider_company_id
- partner_company_id
- work_order_number
- job_type
- description
- service_address
- scheduled_for
- priority
- work_order_status
- assignment_status
- scope_summary
- partner_instructions
- assigned_at
- accepted_at
- started_at
- completed_at
- cancelled_at

The view must not include:

- invoice_id
- invoiced_at
- customer_email
- customer_phone
- unit_price
- line_total
- invoice totals
- payroll
- internal provider-only fields

## Access rule for partner-visible read model

A user may read partner-visible Work Orders only when:

1. The user is a member of the partner company.
2. The Work Order has a partner assignment to that partner company.
3. The assignment is not cancelled, unless history access is intentionally allowed.

Provider company members may also read the same rows because they own the assignment.

## Recommended v1 status visibility

Partners may see assignments with these statuses:

- pending
- accepted
- in_progress
- completed

Cancelled visibility should be decided later.

Recommended default:

- Provider sees all assignment statuses.
- Partner sees pending, accepted, in_progress, completed.
- Cancelled can be hidden from partner in normal active views but kept in history later.

## Recommended next technical step

Create a draft SQL file for a partner-safe read view.

Do not run it yet.

The draft should only create:

- partner_visible_work_orders view
- select policy or security design if using RLS-compatible view strategy

Before running it, verify:

- the view does not expose pricing
- the view does not expose invoices
- the view does not expose customer contact details
- partner access is limited through assignment membership

## Open questions

1. Should partner see customer phone when the job requires site coordination?
2. Should partner see customer name, or only service address?
3. Should cancelled assignments remain visible to partners?
4. Should partner read access be done through a database view or server-side API first?
5. Should provider be able to mark specific photos as partner-visible?
6. Should partner execution data go into existing tables or partner-specific tables?

## Decision for now

For v1:

- partner can see assignment metadata
- partner can eventually see a safe Work Order operational summary
- partner cannot see prices
- partner cannot see invoices
- partner cannot see customer contact data by default
- partner cannot write into core Work Order operational tables yet

The next SQL should be a draft only.
