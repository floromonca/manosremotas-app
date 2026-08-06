# Multi-Company Workflow Baseline — ManosRemotas

## Purpose

This document is the baseline for designing and implementing the multi-company workflow in ManosRemotas.

Its purpose is to keep the project focused and avoid changing unrelated parts of the app without a clear reason.

The main goal is to allow ManosRemotas to support real service relationships between final customers, main contractors, subcontractors, and field technicians.

## Main business scenario

ManosRemotas must support this workflow:

- Final Customer hires Provider / Main Contractor
- Provider may assign work to Partner / Subcontractor
- Partner may assign its own Technician / Field Executor

## Example 1 — Canada

Old Oak hires Lemus.

Lemus may complete the work with its own technicians or may assign the work to Reno Quality.

Actors:

- Final Customer: Old Oak
- Provider / Main Contractor: Lemus
- Partner / Subcontractor: Reno Quality
- Technician: Lemus technician or Reno Quality technician

## Example 2 — Colombia

ETB hires Elíptica.

Elíptica may complete the work with its own engineers or may assign the work to Mayse.

Actors:

- Final Customer: ETB
- Provider / Main Contractor: Elíptica
- Partner / Subcontractor: Mayse
- Technician: Elíptica engineer or Mayse technician

## Current ManosRemotas model

The current app mainly supports one company operating its own work.

Current model:

- Company
- Company members
- Internal roles:
  - owner
  - admin
  - office_staff
  - accountant
  - tech
  - viewer

This works for small companies and internal teams.

However, it is not enough for multi-company service delivery.

## Important design decision

Do not solve subcontractors by adding more roles inside `company_members`.

A subcontractor is not simply another technician inside the provider company.

A subcontractor is another company with its own users, technicians, pricing, invoices, and internal information.

Company roles and company-to-company relationships are different concepts.

## Core product rule

Operational data may be shared.

Commercial and pricing data must remain private.

## Shared operational data

The following data may be shared between provider and partner when a Work Order is assigned:

- Work Order description
- Service address
- Scheduled date
- Job status
- Technical scope
- Items performed
- Quantities
- Materials used
- Photos
- Technical notes
- Check-ins
- Site report
- Technical Service Report
- Customer signature / received by
- Pending items

## Private commercial data

The following data must remain private:

- Final customer price
- Provider price to customer
- Subcontractor cost
- Provider margin
- Partner internal margin
- Internal invoice notes
- Internal commercial notes
- Private payment terms
- Private invoice amounts

## Billing example

Lemus invoices Old Oak for 100.

Reno Quality invoices Lemus for 80.

Reno Quality must not see that Lemus charges Old Oak 100.

Old Oak must not see that Reno Quality charges Lemus 80.

Only operational information should be shared between the parties that need it.

## Current limitation

The current Work Order has one main `invoice_id`.

This is acceptable for the current simple workflow.

But multi-company workflows require multiple private billing relationships connected to the same Work Order.

Future example:

- Reno Quality invoices Lemus
- Lemus invoices Old Oak

Each relationship may generate its own invoice.

## Baseline implementation direction

The first implementation should not start with invoices.

The first implementation should establish the relationship and access model.

Recommended order:

1. Company relationships
2. Work Order partner assignment
3. Partner operational access
4. Partner technician execution
5. Private billing relationship
6. Multi-party invoice flow

## Phase 1 — Company relationships

Goal:

Allow ManosRemotas to represent that one company works for another company, or that one company subcontracts another company.

Possible table:

- company_relationships

Possible relationship types:

- provider_for_customer
- subcontractor_for_provider
- partner_for_provider

Example records:

- Lemus works for Old Oak
- Reno Quality works for Lemus
- Elíptica works for ETB
- Mayse works for Elíptica

## Phase 2 — Work Order partner assignment

Goal:

Allow a provider company to assign a Work Order, or part of a Work Order, to a partner/subcontractor company.

Possible table:

- work_order_partner_assignments

This table should define:

- provider company
- partner company
- work order
- assignment status
- assigned scope
- created by
- accepted/rejected status if needed

## Phase 3 — Partner operational access

Goal:

Allow the partner company to see and operate only the assigned Work Orders.

Partner can see:

- assigned Work Order
- service address
- technical scope
- items
- notes
- photos
- report fields
- check-ins if needed

Partner cannot see:

- provider invoice to final customer
- customer price
- provider margin
- internal provider notes
- private commercial information

## Phase 4 — Partner technicians

Goal:

Allow the partner company to use its own technicians to execute assigned work.

A Reno Quality technician should belong to Reno Quality, not to Lemus.

A Mayse technician should belong to Mayse, not to Elíptica.

## Phase 5 — Private billing

Goal:

Allow each relationship to generate its own private invoice.

Examples:

- Reno Quality invoices Lemus
- Lemus invoices Old Oak
- Mayse invoices Elíptica
- Elíptica invoices ETB

This should be added after operational access is working.

## What we will not do first

Do not start with:

- complicated invoice redesign
- customer portal
- full partner dashboard
- advanced reporting
- automatic revenue sharing
- replacing the current invoice system
- changing all Work Order screens at once

## First technical target

The first technical target is to design and implement the minimum data model for:

- company_relationships
- work_order_partner_assignments

This must be done without breaking the existing simple Work Order workflow.

## Existing documents related to this baseline

- docs/product/work-order-model-v2.md
- docs/product/technical-service-report-v1.md
- docs/product/partner-subcontractor-workflow-v1.md

## Current commit status

The architecture documentation was committed locally with:

- Document work order advanced workflow architecture

Push is intentionally pending.

## Next step

Before writing SQL or code, review the current existing model for:

- companies
- company_members
- work_orders
- invoices
- permissions
- RLS policies

Then design the first SQL migration for:

- company_relationships
- work_order_partner_assignments

## Product decision

ManosRemotas must continue to support simple companies first.

The multi-company workflow must be added as an optional advanced layer.

The app should not become harder for small contractors, technicians, and service companies that do not use subcontractors.

## Database source of truth warning

Some important database tables, functions, policies, and SQL changes may have been created directly in Supabase and may not be fully documented in the local `supabase/sql` folder.

Because of this, local SQL files are not the complete source of truth yet.

Before implementing the multi-company workflow, we must inspect the real Supabase database schema.

This includes at least:

- companies
- company_members
- work_orders
- work_order_items
- work_order_photos
- invoices
- invoice_items
- invoice_work_orders
- existing RLS policies
- existing helper functions

Do not design new relationship tables only from local files if the live Supabase schema is ahead of the repository.

The next technical step must be a database inventory from Supabase before writing the first migration for:

- company_relationships
- work_order_partner_assignments

## Clarification — provider internal technicians and partner technicians

The multi-company workflow does not replace the current internal technician workflow.

A provider company can execute work with its own internal technicians.

Example:

- Lemus can assign a Work Order to a Lemus technician.
- Elíptica can assign a Work Order to an Elíptica engineer.

The partner/subcontractor workflow is an additional optional layer.

Example:

- Lemus can assign a Work Order, or future scope of a Work Order, to Reno Quality.
- Reno Quality can execute that work with Reno technicians.
- Elíptica can assign a Work Order, or future scope of a Work Order, to Mayse.
- Mayse can execute that work with Mayse engineers.

Therefore, the system must support both models:

- internal execution by the provider company's own team
- external execution by a partner/subcontractor company

For version 1, partner assignment starts at full Work Order level.

In the future, the product may support mixed execution, where:

- part of the Work Order is done by the provider's internal technician
- part of the Work Order is assigned to a partner/subcontractor

That future model may require item-level or scope-level partner assignments.

The current `assigned_to` field remains valid for internal technician assignment.

The new `work_order_partner_assignments` table is an optional external assignment layer and should not replace `assigned_to`.
