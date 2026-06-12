# Multi-company Access Decisions v1 — ManosRemotas

## Purpose

This document defines the first access decisions for the multi-company workflow before converting the draft SQL into a production migration.

The goal is to avoid opening partner/subcontractor access too broadly.

## Scenario

Main example:

- Old Oak is the final customer.
- Lemus is the main contractor/provider.
- Reno Quality is the subcontractor/partner.
- Reno technicians execute the work in the field.

Equivalent example:

- ETB is the final customer.
- Elíptica is the main provider.
- Mayse is the subcontractor/partner.
- Mayse engineers execute the work in the field.

## Core rule

Operational data may be shared.

Commercial data must remain private.

## Decision 1 — Do not add Reno technicians to Lemus

Reno users must not be added as internal members of Lemus.

Reason:

`company_members` means users inside a company.

A subcontractor is not an internal user role.

Reno Quality must remain its own company with its own members, technicians, prices, invoices, payroll, and internal information.

## Decision 2 — Partner assignment starts at Work Order level

Version 1 should assign the full Work Order to a partner company.

Reason:

Item-level assignment is more precise but more complex.

For the first implementation, the simpler model is:

- Lemus owns the Work Order.
- Lemus assigns the Work Order to Reno Quality.
- Reno Quality receives controlled operational visibility.

Item-level scope can be added later if needed.

## Decision 3 — Partner can see operational scope only

The partner company may eventually see:

- Work Order number
- service address
- scheduled date
- job type
- operational description
- scope summary
- partner instructions
- status
- photos related to execution
- partner-facing notes
- check-in/check-out operational information
- completion evidence

The partner company must not automatically see:

- provider pricing to final customer
- invoice totals
- margin
- customer billing terms
- internal commercial notes
- payroll
- provider-only reports
- private company settings

## Decision 4 — Customer contact visibility must be limited

Customer visibility for partners must be controlled.

For version 1, partner access should not automatically expose all customer contact data.

Recommended first approach:

- show service address
- show job description/scope
- show limited site contact only if explicitly allowed later

This avoids exposing customer relationship data too early.

## Decision 5 — Partner write access should not be opened directly through RLS first

The first migration should not immediately allow partner companies to write directly into:

- work_orders
- work_order_items
- work_order_photos
- work_order_check_ins
- work_order_reports

Reason:

Those tables are currently company-scoped and contain pricing, operational, and internal company information.

Opening RLS directly could accidentally expose or modify provider-owned data.

Recommended safer approach:

- create relationship and assignment tables first
- then add server-side APIs for partner actions
- later decide whether carefully scoped RLS policies or views are safe

## Decision 6 — Partner execution updates should be designed separately

Partner execution should be added in a later step.

Possible future approaches:

### Option A — Same operational tables with strict APIs

Partner actions write to existing tables through server-side routes.

Example:

- partner uploads photo
- server validates assignment
- server inserts into work_order_photos with correct company ownership rules

### Option B — Partner-specific operational tables

Create separate tables for partner execution evidence.

Example:

- partner_work_order_updates
- partner_work_order_photos
- partner_work_order_check_ins

This is safer but may create duplicated reporting logic.

### Option C — Partner-facing views

Create read-only views exposing only safe fields.

Example:

- partner_visible_work_orders

This can help prevent pricing/customer leakage.

## Decision 7 — Keep invoices untouched in v1

Do not modify:

- invoices
- invoice_items
- invoice_work_orders
- work_orders.invoice_id
- current invoice uniqueness constraints

Reason:

The live database confirms that the current invoice model is built around simple company-owned invoices.

Private multi-company billing must be designed later as a separate layer.

## Decision 8 — Current role mismatch must be resolved separately

The live database inventory showed a role constraint that clearly includes:

- owner
- admin
- tech
- viewer

But app code and policies also reference:

- office_staff
- accountant

Before expanding partner permissions, we must clarify the real role model and update the database documentation or constraints if needed.

## Version 1 access summary

### Lemus / Provider company may:

- create company relationships
- assign Work Orders to partner companies
- see and manage its own Work Orders
- keep customer pricing private
- keep invoices private
- control partner assignment status

### Reno Quality / Partner company may initially:

- see that a Work Order was assigned to them
- see limited assignment metadata
- see scope summary and partner instructions

### Reno technician may initially:

- not directly access the provider Work Order tables until partner execution APIs are designed

### Reno Quality must not see:

- Lemus invoice to Old Oak
- Lemus pricing to Old Oak
- Lemus margin
- Lemus payroll
- Lemus internal notes
- unrestricted customer billing/contact data

## Recommended next technical step

Convert the draft SQL into a real migration only for:

- company_relationships
- work_order_partner_assignments

Do not add partner write access to operational tables yet.

Do not modify invoice tables yet.

After the migration is reviewed, the next design step should be:

- partner operational read model
- partner execution update model
- partner-safe API routes or views
