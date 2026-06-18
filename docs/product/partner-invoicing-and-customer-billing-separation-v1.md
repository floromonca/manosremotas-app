# Partner Invoicing and Customer Billing Separation v1

## Purpose

This document defines the financial separation between:

1. Partner/Subcontractor billing to the provider
2. Provider billing to the final customer

These two financial flows must remain separated in ManosRemotas.

## Example scenario

Operational flow:

Oldoak requests work from Empresa3.

Empresa3 converts the Customer Request into a Work Order.

Empresa3 assigns the Work Order to Cytelsat.

Cytelsat completes the work through Camilo.

Empresa3 reviews and approves the partner work package.

After operational approval, two separate financial flows may happen:

1. Cytelsat charges Empresa3 for subcontracted work.
2. Empresa3 charges Oldoak as the final customer.

## Financial relationship 1: Cytelsat to Empresa3

This is the partner/subcontractor cost side.

Cytelsat is not billing Oldoak.

Cytelsat is charging Empresa3 for the work assigned by Empresa3.

This should be modeled as one of the following future features:

- Partner Cost Items
- Subcontractor Payout
- Partner Invoice to Provider
- Partner Cost Claim

Recommended MVP name:

Partner Cost Items / Subcontractor Payout

Example:

Partner: Cytelsat  
Related Work Order: WO-0009  
Related Partner Assignment: Cytelsat assignment for WO-0009  
Service: Kitchen sink leak repair  
Partner labor: 150.00  
Partner materials: 30.00  
Subtotal: 180.00  
Tax: optional depending on configuration  
Total: 180.00 or tax-inclusive total  
Status: pending / approved / paid  

This financial record belongs to the provider-partner relationship.

## Financial relationship 2: Empresa3 to Oldoak

This is the customer billing side.

Empresa3 owns the customer relationship.

Empresa3 bills Oldoak.

Even if Cytelsat performed the work, Oldoak receives the invoice from Empresa3, not from Cytelsat.

Example:

Customer: Oldoak  
Related Work Order: WO-0009  
Service: Kitchen sink leak repair  
Labor and materials charged to customer: 280.00  
Tax: HST if applicable  
Total: customer-facing total  

This invoice belongs to the provider-customer relationship.

## Current implementation status

Implemented today:

- Customer Request
- Customer Request to Work Order conversion
- Work Order owned by Empresa3
- Partner Assignment from Empresa3 to Cytelsat
- Partner acceptance
- Partner technical report
- Partner photo evidence
- Provider review and approval of partner work
- Normal invoice module exists for provider-to-customer billing

Not implemented yet:

- Cytelsat invoice to Empresa3
- Partner cost items
- Subcontractor payout tracking
- Partner payment status
- Margin calculation between customer revenue and partner cost
- Automatic invoice generation from partner-approved work

## Product rule

Do not mix:

- Cytelsat cost with Oldoak invoice
- Partner Cost Items with Work Order Items
- Partner invoice with customer invoice
- Provider margin with partner-visible information
- Partner evidence with customer billing line items

## Privacy rule

Cytelsat must not see:

- Empresa3 customer invoice to Oldoak
- Empresa3 markup
- Empresa3 margin
- Oldoak payment status
- Empresa3 internal billing notes

Empresa3 may see:

- Customer invoice amount
- Partner cost amount
- Gross margin
- Partner payout status
- Customer payment status

Oldoak may see:

- Customer-facing invoice
- Customer-facing report if Empresa3 chooses to share it
- Work completed summary

Oldoak should not see Cytelsat internal payout information.

## Recommended future implementation

The recommended next feature is not a full partner invoicing system first.

The recommended MVP is:

Partner Cost Items / Subcontractor Payout

This should allow Empresa3 to record or approve what Cytelsat will be paid for an approved Partner Assignment.

Suggested statuses:

- draft
- submitted
- pending_review
- approved
- rejected
- paid
- cancelled

Suggested fields:

- partner_cost_id
- company_id
- partner_company_id
- work_order_id
- partner_assignment_id
- description
- quantity
- unit_price
- subtotal
- tax_amount
- total
- status
- submitted_by
- submitted_at
- approved_by
- approved_at
- paid_at
- notes

## Future margin view

Only the provider should see margin.

Example:

Customer revenue from Oldoak: 280.00  
Partner cost to Cytelsat: 180.00  
Gross margin: 100.00  

This view belongs to Empresa3 only.

It should never be visible to Cytelsat or Oldoak.

## Approved financial flow

The approved full flow is:

1. Oldoak requests service.
2. Empresa3 creates Customer Request.
3. Empresa3 converts Customer Request to Work Order.
4. Empresa3 assigns Work Order to Cytelsat if needed.
5. Cytelsat completes work and submits partner package.
6. Empresa3 approves partner work.
7. Cytelsat submits partner cost or Empresa3 records partner cost.
8. Empresa3 approves partner cost.
9. Empresa3 invoices Oldoak separately.
10. Oldoak pays Empresa3.
11. Empresa3 pays Cytelsat.
12. Empresa3 can review revenue, cost, and margin internally.
