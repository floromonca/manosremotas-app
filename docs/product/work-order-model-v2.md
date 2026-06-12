# Work Order Model v2 — ManosRemotas

## Purpose

This document defines how the Work Order should evolve without breaking the current simple workflow.

ManosRemotas must continue to work well for small technical businesses, while also allowing advanced workflows for corporate customers, technical service reports, subcontractors, and private billing relationships.

## Current Work Order role

Today, the Work Order is the operational center of ManosRemotas.

It currently supports:

- Basic job information
- Customer information
- Assigned technician
- Status and priority
- Scheduled date
- Items
- Photos
- Check-ins
- Simple site report
- Connection to invoice
- Professional Work Report

## Current principle

The Work Order should remain simple by default.

It should not become a large corporate form with too many required fields.

Small businesses should still be able to create and complete a Work Order quickly.

## Current model

The current Work Order includes fields such as:

- work_order_id
- work_order_number
- company_id
- job_type
- description
- status
- priority
- scheduled_for
- assigned_to
- created_by
- customer_id
- location_id
- customer_name
- customer_phone
- customer_email
- service_address
- invoice_id
- invoiced_at
- site_report

## Current related modules

The Work Order currently connects to:

- work_order_items
- work_order_photos
- work_order_check_ins
- invoices
- work reports
- company members
- plan entitlements

## Important separation

The current `site_report` is a simple field for quick technician notes.

It must not be converted into the corporate Technical Service Report.

The future Technical Service Report should be a separate optional module connected to the Work Order.

## Recommended future structure

Work Order should remain the base operational record.

Optional modules should connect to it:

- technical_service_reports
- professional_work_reports
- partner_assignments
- private_billing_relationships

## Work Order levels

### Level 1 — Simple Work Order

For small companies and technicians:

- Customer
- Job description
- Assigned technician
- Items
- Photos
- Notes
- Status
- Invoice

### Level 2 — Professional Work Report

For customer-facing documentation:

- Work completed summary
- Items completed
- Photo evidence
- Recommendations
- Completion statement
- PDF / HTML preview

### Level 3 — Technical Service Report

For corporate technical customers:

- External ticket number
- Service type
- System intervened
- Initial conditions
- Alarm / failure / event reported
- Diagnosis / cause
- Work performed
- Final conditions
- Materials used
- Pending items
- Received by
- Signatures

### Level 4 — Partner / Subcontractor Workflow

For multi-company service delivery:

- Customer / final client
- Provider / main contractor
- Partner / subcontractor
- Technician / field executor
- Shared operational data
- Private pricing by relationship

## Pricing principle

Operational data can be shared.

Pricing must remain private.

Shared operational data may include:

- Work description
- Quantities
- Technical items
- Photos
- Technical notes
- Materials
- Status
- Reports
- Hours
- Signatures

Private data includes:

- Final customer price
- Subcontractor cost
- Margin
- Internal invoices
- Commercial notes

## Invoice principle

The current `invoice_id` on Work Order should remain as the main invoice connection for the current company workflow.

Future subcontractor billing should not replace this immediately.

Instead, future billing should support multiple private billing relationships connected to the same Work Order.

Example:

- Reno Quality → Lemus
- Lemus → Old Oak

Each relationship may generate its own invoice while sharing the same operational Work Order data.

## Product decision

The Work Order must remain simple.

Advanced corporate reports and subcontractor workflows must be optional layers.

Do not overload `work_orders` with too many new fields.

Use separate tables/modules for structured advanced workflows.
