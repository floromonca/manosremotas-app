# Customer Request to Partner Assignment Flow v1

## Purpose

This document defines the integrated operational flow from a customer intake request to a provider Work Order and, optionally, to a partner/subcontractor assignment.

The purpose is to keep the three operational layers clearly separated:

1. Customer Request
2. Work Order
3. Partner Assignment

This separation prevents customer intake, provider operations, subcontractor execution, evidence, reports, pricing, and billing from being mixed incorrectly.

## Example scenario

Example business flow:

Oldoak reports a service issue to Empresa3.

Empresa3 reviews the request and decides whether the issue should become operational work.

If accepted, Empresa3 converts the Customer Request into a normal Work Order.

Then Empresa3 may either execute the Work Order internally or assign it to a partner/subcontractor such as Cytelsat.

If assigned to Cytelsat, Cytelsat manages its own execution workflow and technician evidence inside the Partner Assignment package.

## Actors

### Final Customer

Example: Oldoak

The final customer reports a service need, issue, or request to the provider.

The final customer does not manage provider subcontractors.

The final customer does not see partner/subcontractor internal execution details unless the provider chooses to share a final report externally.

### Provider / Main Contractor

Example: Empresa3

The provider receives and reviews Customer Requests.

The provider decides whether a Customer Request becomes a Work Order.

The provider owns the Work Order.

The provider decides whether to execute the Work Order internally or assign it to a partner/subcontractor.

The provider reviews partner-submitted work before considering the partner work approved.

### Partner / Subcontractor

Example: Cytelsat

The partner receives a Partner Assignment from the provider.

The partner does not receive the original Customer Request as its own customer intake record.

The partner executes the assigned operational scope.

The partner submits its own technical report, timeline, and photo evidence inside the Partner Assignment package.

### Partner Technician / Field Executor

Example: Camilo

The technician executes field work under the partner company.

The technician submits evidence to the partner workflow, not directly to the provider's normal Work Order evidence model.

## Layer 1: Customer Request

A Customer Request represents intake from a final customer before a Work Order exists.

Example:

Oldoak reports that the lobby door is not closing properly at Proudfoot Lane.

A Customer Request may contain:

- customer
- location
- service address
- request title
- request description
- priority
- requested date/time
- customer contact information
- provider notes
- review status
- conversion link to a Work Order if accepted and converted

A Customer Request is not a Work Order.

A Customer Request is not a Partner Assignment.

A Customer Request does not contain partner evidence.

A Customer Request does not contain partner pricing or partner payout data.

## Customer Request statuses

Recommended statuses:

- submitted
- under_review
- needs_more_info
- accepted
- rejected
- converted_to_work_order
- cancelled

The Customer Request should only be converted to a Work Order after it has been accepted by the provider.

## Layer 2: Work Order

A Work Order represents accepted operational work owned by the provider.

When a Customer Request is converted, the system creates a normal Work Order for the provider company.

Example:

Empresa3 converts Oldoak's lobby door request into Work Order WO-0008.

The Work Order should inherit the appropriate customer request information:

- provider company
- customer
- location
- service address
- title / job type
- description
- priority
- scheduled date if available

The Work Order remains the provider's operational record.

A Work Order can be executed internally by the provider.

A Work Order can also be assigned to a partner/subcontractor.

The Work Order should not automatically become a Partner Assignment.

## Layer 3: Partner Assignment

A Partner Assignment represents the provider assigning a Work Order to an external partner/subcontractor.

Example:

Empresa3 assigns Work Order WO-0008 to Cytelsat.

The Partner Assignment should contain only the operational scope that the partner needs to execute.

It may include:

- partner company
- scope summary
- partner instructions
- assignment status
- partner acceptance
- partner execution timeline
- partner technical report
- partner photo evidence
- provider approval status

The Partner Assignment should not expose provider financial information.

The Partner Assignment should not expose provider invoices, margins, or customer billing data.

The Partner Assignment should not be treated as a Customer Request.

## Evidence separation

Evidence must remain separated by operational layer.

### Normal Work Order evidence

Used when the provider executes the Work Order internally.

This evidence belongs to the provider Work Order.

### Partner evidence

Used when a partner/subcontractor executes the assigned work.

This evidence belongs inside the Partner Assignment package.

Partner-submitted photos should not be mixed into the provider's normal Work Order photo evidence model.

Partner-submitted technical reports should not be mixed into the provider's normal Work Order report model.

The provider may later generate a customer-facing report using approved information, but the raw partner evidence remains part of the Partner Assignment package.

## Financial separation

Customer Request is not financial.

Work Order items represent what the provider may charge the final customer.

Partner cost items represent what the partner/subcontractor may charge the provider.

These must remain separate.

Do not mix:

- Customer Request data with invoice data
- Work Order Items with Partner Cost Items
- Provider invoice to customer with partner payout
- Partner report evidence with customer invoice line items

## Approved integrated flow

The approved flow is:

1. Oldoak submits or communicates a service request to Empresa3.
2. Empresa3 creates a Customer Request in ManosRemotas.
3. Empresa3 reviews the Customer Request.
4. Empresa3 marks the request as accepted.
5. Empresa3 converts the Customer Request into a normal Work Order.
6. Empresa3 decides how the Work Order will be executed.
7. If Empresa3 executes internally, the normal Work Order flow is used.
8. If Empresa3 assigns externally, Empresa3 creates a Partner Assignment for Cytelsat.
9. Cytelsat accepts the assignment.
10. Cytelsat assigns or coordinates its technician.
11. The technician completes the work and uploads partner evidence.
12. Cytelsat submits the partner work package.
13. Empresa3 reviews and approves or rejects the partner work.
14. Empresa3 keeps ownership of the customer-facing Work Order and any customer-facing invoice or report.

## Current MVP implementation

The current implementation supports:

- Customer Request list
- Customer Request creation
- Customer Request detail page
- Provider review actions
- Customer Request to Work Order conversion
- Converted Work Order number display
- Opening the converted Work Order
- Partner Assignment from the Work Order
- Partner package review by provider

## Not included yet

The current MVP does not yet include:

- Public customer portal
- Customer login
- Customer-uploaded photos
- Customer messaging thread
- Customer-facing request dashboard
- Automatic customer invoice from Customer Request
- Partner cost item payout workflow
- Automatic customer-facing final report from partner evidence

These may be added later, but they should remain separated by operational layer.

## Product rule

Customer Request, Work Order, and Partner Assignment are connected but not the same object.

The system must preserve this separation in the data model, UI, permissions, evidence, reports, and financial workflow.
