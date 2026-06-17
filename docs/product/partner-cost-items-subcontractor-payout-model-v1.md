# Partner Cost Items / Subcontractor Payout Model v1

## Purpose

This document defines the future financial model for subcontracted partner work in ManosRemotas.

The current Partner Assignment MVP focuses only on operational execution:

- Provider assigns a Work Order to a Partner.
- Partner accepts the assignment.
- Partner assigns its own internal technician.
- Partner technician completes the technical work.
- Partner submits a technical report and evidence photos.
- Provider reviews and approves the Partner Package.

This document does not introduce implementation changes yet. It only documents the future model for partner costs and subcontractor payout.

## Business Example

Reference flow:

Oldoak → Empresa3 → Cytelsat → Camilo

Roles:

- Oldoak: final customer.
- Empresa3: provider / main contractor.
- Cytelsat: partner / subcontractor.
- Camilo: internal technician working for Cytelsat.

Oldoak may request work from Empresa3.

Empresa3 may execute the Work Order using its own technicians, or may subcontract the execution to Cytelsat.

Cytelsat performs the work using its own internal team and may later charge Empresa3 for that subcontracted work.

## Current Model

Today, the existing Work Order Items represent what the provider charges to the final customer.

In the example:

Work Order Items = what Empresa3 charges Oldoak

These items belong to the customer-facing billing side of the Work Order.

They should not be used to represent what Cytelsat charges Empresa3.

## Future Model

Partner Cost Items will represent the internal cost or subcontractor charge associated with partner execution.

In the example:

Partner Cost Items = what Cytelsat charges Empresa3

These items belong to the provider-facing cost side of the Work Order.

They are separate from customer billing.

## Separation Rules

The following concepts must remain separate:

### 1. Customer Billing

Customer billing is between:

Empresa3 → Oldoak

This may use existing Work Order Items and invoices.

### 2. Partner Cost / Subcontractor Payout

Partner cost is between:

Cytelsat → Empresa3

This should use future Partner Cost Items or a future subcontractor payout module.

### 3. Partner Package

The Partner Package is technical evidence.

It may include:

- Partner Technical Service Report.
- Partner evidence photos.
- Completion details.
- Technician notes.
- Approval timestamp.

The Partner Package is not an invoice.

### 4. Normal Work Order Photos

Normal Work Order photos belong to the provider's own execution workflow.

Partner photos belong to the Partner Package.

These photo sets should not be mixed.

## Future Partner Cost Item Fields

A future Partner Cost Item may include:

- Work Order ID.
- Partner Assignment ID.
- Partner company ID.
- Description.
- Quantity.
- Unit price.
- Total amount.
- Currency.
- Tax status.
- Approval status.
- Approved by.
- Approved at.
- Notes.
- Attachment or invoice reference.

## Possible Statuses

Future Partner Cost Items may use statuses such as:

- draft
- submitted_by_partner
- under_provider_review
- approved_by_provider
- rejected_by_provider
- paid
- cancelled

These statuses should be independent from the technical Work Order status.

A Partner Package can be technically approved even before the subcontractor cost is paid.

## Approval Logic

Technical approval and financial approval should remain separate.

Example:

Partner Package approved = Cytelsat completed the work and Empresa3 accepted the technical evidence.

Partner Cost approved = Empresa3 accepted the amount Cytelsat is charging.

Partner Cost paid = Empresa3 paid Cytelsat.

This avoids mixing operational completion with accounting/payment workflow.

## Future UI Direction

Provider Work Order detail may later show separate sections:

### 1. Customer Billing

- Work Order Items.
- Customer invoice.
- Customer payment status.

### 2. Partner Package

- Partner report.
- Partner photos.
- Technical approval.

### 3. Partner Cost

- Subcontractor charges.
- Partner invoice/reference.
- Approval/payment status.

The UI must clearly show that these are different layers.

## Not Included in Current MVP

This model is not implemented in the current Partner Assignment MVP.

The current MVP does not include:

- Partner Cost Items.
- Subcontractor payout approval.
- Partner invoices.
- Provider margin calculation.
- Customer request intake.
- Automatic profitability reporting.

These items are future modules.

## Product Decision

For now, the Partner Assignment MVP remains focused on the technical execution workflow.

Partner Cost Items should be designed later as a separate financial layer.

This protects the current model from mixing:

- technical evidence
- customer billing
- subcontractor cost
- provider margin
- partner payment
