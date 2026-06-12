# Supabase Database Inventory Plan — ManosRemotas

## Purpose

This document defines the database inventory step required before implementing the multi-company workflow in ManosRemotas.

The goal is to inspect the real Supabase database schema before creating new tables, policies, functions, or migrations.

## Why this is needed

Some important database objects may have been created directly in Supabase SQL Editor and may not be fully documented in the local repository under `supabase/sql`.

Because of this, the local SQL files may not represent the complete production database state.

Before implementing:

- company_relationships
- work_order_partner_assignments
- partner operational access
- private billing relationships

we must first inspect the real Supabase schema.

## Main risk

If we design new tables using only local files, we may:

- duplicate existing concepts
- miss current RLS policies
- break existing permissions
- create inconsistent company access rules
- misunderstand current invoice relationships
- create migrations that do not match the real database

## Inventory scope

The inventory should inspect at least:

- companies
- company_members
- work_orders
- work_order_items
- work_order_photos
- work_order_check_ins
- invoices
- invoice_items
- invoice_work_orders
- work_order_reports
- shifts
- profiles

It should also inspect:

- table columns
- primary keys
- foreign keys
- indexes
- RLS enabled/disabled status
- RLS policies
- helper functions
- triggers
- existing enum-like status values when possible

## Key questions to answer

### Companies

- What fields exist in `companies`?
- Is `plan_key` stored there?
- Are company settings separated into another table?
- Is there any existing relationship model between companies?

### Company members

- What fields exist in `company_members`?
- What roles are currently used?
- Is there an `active` field?
- Can one user belong to multiple companies?
- How is active company selected in the app?

### Work orders

- What fields exist in `work_orders`?
- How is `company_id` used?
- Is there only one owning company?
- Is `assigned_to` only a user id?
- Is there any existing customer/provider/partner concept?
- Is there any existing sharing model?

### Work order items

- How are items scoped by company and work order?
- How are prices stored?
- How are pending pricing items handled?
- Can technician-created extras be separated from admin-priced items?

### Invoices

- Is invoice ownership based on `company_id`?
- How does `invoice_id` connect to `work_orders`?
- Does `invoice_work_orders` already support multiple work orders per invoice?
- Does the current model support one invoice per relationship or only one company-owned invoice?

### RLS policies

- Which tables have RLS enabled?
- Which tables allow company members to select data?
- Which tables restrict invoice access to owner/admin/office_staff/accountant?
- Are technicians prevented from seeing pricing?
- Are there helper functions already available for access checks?

### Functions

- What helper functions exist?
- Are there functions like:
  - app_is_company_member
  - app_is_company_role
  - generate invoice functions
  - allocate work order number functions

## Inventory output

The inventory should produce a clear schema snapshot that can be saved locally.

Recommended future file:

- docs/product/supabase-database-inventory-results.md

This result file should summarize:

- current table structure
- current RLS model
- current invoice model
- current work order model
- gaps for multi-company workflow
- recommended first migration

## Required SQL inventory query

The next step is to run a diagnostic SQL query inside Supabase SQL Editor.

The query should inspect:

- information_schema.columns
- pg_constraint
- pg_indexes
- pg_policies
- pg_proc
- pg_trigger

The query output should be copied back into the project conversation and summarized into:

- docs/product/supabase-database-inventory-results.md

## Implementation rule

Do not create `company_relationships` or `work_order_partner_assignments` before this inventory is reviewed.

Do not modify Work Order permissions before understanding the current RLS model.

Do not redesign invoices before understanding the current invoice tables and functions.

## Product alignment

This inventory supports the multi-company baseline:

- Old Oak hires Lemus
- Lemus may assign work to Reno Quality
- Reno Quality uses its own technicians
- Operational data may be shared
- Pricing and commercial data must remain private

## Next step

Prepare a Supabase SQL inventory query.

Run it in Supabase SQL Editor.

Copy the results back for review.

Then document the findings before designing the first migration.
