# Partner Assignment Updates Model v1

## Purpose

Define how ManosRemotas will store operational notes and evidence updates for partner-assigned Work Orders.

This model keeps partner execution history separate from the provider-owned Work Order and separate from commercial data such as invoices, prices, margins, and billing notes.

## Core concept

The partner assignment is the operational agreement between the provider company and the partner company.

Partner assignment updates are the activity log, notes, and future evidence related to that assignment.

## Main table

Proposed table:

work_order_partner_assignment_updates

## Initial use cases

The first version supports text-based operational updates only.

Examples:

- general partner note
- completion note
- issue reported
- delay reason
- clarification request
- field observation
- materials note

Photos, attachments, and signed documents should be added later through a separate attachments table.

## Recommended columns

- update_id
- partner_assignment_id
- company_id
- partner_company_id
- created_by
- update_type
- body
- created_at
- updated_at

## Ownership rule

The provider owns the original Work Order and the partner assignment.

The partner can create operational updates only for assignments assigned to that partner company.

## Visibility rule

The partner can read updates for assignments where:

- work_order_partner_assignments.partner_company_id = active partner company

The provider can read updates for assignments where:

- work_order_partner_assignments.company_id = active provider company

## Security rule

Partner updates must not expose or store:

- provider prices
- provider invoice data
- provider margins
- customer billing notes
- payroll data
- provider commercial terms

## Update types

Initial allowed update types:

- note
- completion_note
- issue
- delay
- clarification
- material_note

## Product behavior

Partner detail page should allow the partner to add operational updates.

Provider Work Order detail should show partner updates under the Partner Assignment card.

## Future extension

A future table can support files and photos:

work_order_partner_assignment_attachments

Possible attachment fields:

- attachment_id
- update_id
- partner_assignment_id
- storage_path
- file_name
- file_type
- uploaded_by
- created_at

## Important rule

Do not store partner evidence as loose columns on work_order_partner_assignments.

Use a child table so each assignment can have a timeline of updates and future evidence.
