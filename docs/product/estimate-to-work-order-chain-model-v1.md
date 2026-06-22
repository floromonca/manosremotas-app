# Estimate to Work Order Chain Model v1

## Purpose

This document defines the scalable multi-company workflow for ManosRemotas using the existing normal Work Order flow as the operational foundation.

The key idea is:

Estimate / Quote
↓
Approved Estimate
↓
Normal Work Order
↓
Optional Child Work Order for another company
↓
Normal execution flow
↓
Normal invoice flow

The goal is to avoid creating disconnected operational flows and instead keep each company working inside its own normal ManosRemotas workflow.

## Core product decision

ManosRemotas should support companies that work in chains.

Example:

Oldoak → Lemus → Cytelsat → Camilo

But each company should keep its own operational and financial world.

Oldoak has its own Work Orders.

Lemus has its own Work Orders.

Cytelsat has its own Work Orders.

When work moves from one company to another, the system should create a connected Work Order relationship, not merge all companies into the same Work Order.

## Main objects

### Estimate / Quote

An Estimate is a commercial proposal before execution.

It may include:

- customer
- location
- title
- description
- scope items
- quantities
- units
- unit prices
- subtotal
- tax
- total
- notes
- approval status

An Estimate is not yet an executable Work Order.

An Estimate is not an Invoice.

### Work Order

A Work Order represents approved work that is ready to execute.

Once an Estimate is approved, it can generate a normal Work Order.

That Work Order then follows the existing ManosRemotas flow:

- assign technician
- start work
- add photos
- complete report
- complete work
- invoice if applicable
- record payment if applicable

### Child Work Order

A Child Work Order is a normal Work Order created for another company based on an existing Work Order.

A Child Work Order should inherit operational scope, not commercial pricing.

Child Work Orders allow the system to support subcontracting chains without mixing company data.

## Scenario 1: Oldoak executes internally

Oldoak creates a normal Work Order.

Example:

Work Order:
Repairs in apartment 1002 - 595 Proudfoot Lane

Scope:

1. Repair bathtub
2. Replace damaged faucet
3. Repair window

Oldoak assigns the Work Order to an Oldoak technician.

The technician executes the work in the normal ManosRemotas flow:

- Start work
- Add photos
- Complete report
- Complete work

Oldoak reviews and closes the Work Order.

No external company is involved.

## Scenario 2: Oldoak uses Lemus as external vendor, but Lemus does not use ManosRemotas

If Lemus is not a paying ManosRemotas company and does not have a connected company workspace, Lemus should be treated as an External Vendor.

In this case, Oldoak keeps control of the Work Order.

Flow:

1. Oldoak creates a normal Work Order.
2. Oldoak marks the Work Order as assigned to external vendor Lemus.
3. Lemus reviews the site outside ManosRemotas.
4. Lemus sends an estimate by PDF, email, WhatsApp, phone, or another external channel.
5. Oldoak records the estimate inside its own Work Order or estimate record.
6. Oldoak approves or rejects the estimate.
7. If approved, Lemus executes outside the app.
8. Oldoak controls the Work Order status, evidence, report, and closeout.
9. Oldoak may attach or record the invoice received from Lemus if needed.

In this scenario:

- Lemus does not receive a Work Order inside its own company workspace.
- Lemus does not create a Child Work Order.
- Lemus does not subcontract to Cytelsat inside ManosRemotas.
- Oldoak controls the full Work Order lifecycle.

This model is useful for vendors who are not ManosRemotas users.

## Scenario 3: Lemus is a connected ManosRemotas company

If Lemus is a connected company using ManosRemotas, Oldoak can request an estimate from Lemus inside the platform.

Flow:

1. Oldoak creates an Estimate Request for Lemus.
2. Lemus receives the request in ManosRemotas.
3. Lemus reviews the site.
4. Lemus creates an Estimate with scope items, quantities, units, and prices.
5. Oldoak reviews the Estimate.
6. Oldoak approves, rejects, or requests changes.
7. If approved, the Estimate creates a normal Work Order for Lemus.
8. Lemus executes the Work Order internally or creates a Child Work Order for another company.

Example Estimate from Lemus to Oldoak:

- Bathtub replacement — Qty 1 — 450.00
- Damaged faucet repair — Qty 1 — 120.00
- Window repair — Qty 1 — 180.00
- Bathroom floor tile replacement — Qty 5 m² — 650.00
- Baseboard installation — Qty 5 linear meters — 220.00

Total Estimate Lemus to Oldoak: 1,620.00

This Estimate belongs to the commercial relationship:

Lemus → Oldoak

Cytelsat must not see these prices.

## Scenario 4: Lemus creates a Child Work Order for Cytelsat

After Oldoak approves the Estimate, Lemus receives or creates its normal Work Order.

Lemus may execute internally or subcontract to Cytelsat.

If Lemus subcontracts to Cytelsat, Lemus creates a Child Work Order for Cytelsat.

The Child Work Order should copy operational scope only.

It may copy:

- title
- description
- location
- service address
- priority
- visible instructions
- scope item names
- quantities
- units
- shared photos if explicitly shared
- visible execution notes

It must not copy:

- Lemus unit prices
- Lemus subtotals
- Lemus total to Oldoak
- Lemus invoice to Oldoak
- Lemus margin
- Lemus internal commercial notes
- Oldoak payment status
- private financial data

Example:

Lemus Estimate to Oldoak:

- Bathtub replacement — Qty 1 — 450.00
- Damaged faucet repair — Qty 1 — 120.00
- Window repair — Qty 1 — 180.00
- Bathroom floor tile replacement — Qty 5 m² — 650.00
- Baseboard installation — Qty 5 linear meters — 220.00

When Lemus creates a Child Work Order for Cytelsat, Cytelsat receives:

- Bathtub replacement — Qty 1
- Damaged faucet repair — Qty 1
- Window repair — Qty 1
- Bathroom floor tile replacement — Qty 5 m²
- Baseboard installation — Qty 5 linear meters

Cytelsat does not receive Lemus prices.

Cytelsat may define its own pricing to Lemus later using its own estimate or invoice flow.

## Scenario 5: Cytelsat executes as a normal company

Cytelsat receives a normal Work Order in its own company workspace.

Cytelsat can then use the existing ManosRemotas flow:

- assign to Camilo
- start work
- add photos
- complete report
- complete work

Cytelsat completes its Work Order toward Lemus.

Lemus reviews and approves Cytelsat's work.

Then Lemus completes its own Work Order toward Oldoak.

Oldoak reviews and approves the final result.

## Pricing rule

Prices belong to the direct commercial relationship between two companies.

Examples:

Lemus → Oldoak has Lemus prices.

Cytelsat → Lemus has Cytelsat prices.

Empresa3 → Oldoak has Empresa3 prices.

Prices do not automatically flow down the Work Order chain.

Operational scope can flow down.

Commercial pricing does not flow down.

## Invoice rule

The existing ManosRemotas invoice module should continue to work for every company.

Each company invoices its direct customer from its own company workspace.

Examples:

Lemus invoices Oldoak.

Cytelsat invoices Lemus.

Empresa3 invoices Oldoak.

A company should not invoice a customer that did not directly hire it.

Example:

Cytelsat should not invoice Oldoak if Cytelsat was hired by Lemus.

## Privacy rule

Oldoak should not automatically see:

- Cytelsat price to Lemus
- Cytelsat invoice to Lemus
- Lemus margin
- Lemus internal commercial notes

Lemus should not automatically see:

- Oldoak internal costs
- Oldoak internal notes
- Oldoak private financial records

Cytelsat should not see:

- Lemus estimate to Oldoak
- Lemus invoice to Oldoak
- Lemus markup
- Lemus margin
- Oldoak payment status

Each company should control what information is shared upward or downward.

## External Vendor vs Connected Company

ManosRemotas must distinguish between two types of external execution.

### External Vendor

A vendor that does not have a company workspace in ManosRemotas.

Example:

Lemus does not use ManosRemotas.

In this case:

- Oldoak controls the Work Order.
- Lemus may provide estimates or invoices outside the app.
- Oldoak records those documents or values inside its own Work Order.
- No Child Work Order is created for Lemus.
- Lemus cannot subcontract to Cytelsat inside ManosRemotas.

### Connected Company

A vendor or subcontractor that has its own company workspace in ManosRemotas.

Example:

Lemus uses ManosRemotas.

In this case:

- Oldoak can request an Estimate from Lemus.
- Lemus can create an Estimate inside the app.
- Oldoak can approve the Estimate.
- A normal Work Order can be created for Lemus.
- Lemus can execute internally or create a Child Work Order for Cytelsat.
- Each company keeps its own Work Orders, prices, invoices, reports, and permissions.

## Approved full flow

The approved scalable flow is:

1. Oldoak identifies work.
2. If Oldoak knows the scope, Oldoak creates a normal Work Order.
3. If Oldoak needs a price/scope proposal, Oldoak requests an Estimate from Lemus.
4. If Lemus is an External Vendor, Oldoak records Lemus estimate and controls the Work Order.
5. If Lemus is a Connected Company, Lemus creates the Estimate inside ManosRemotas.
6. Oldoak approves the Estimate.
7. Approved Estimate creates a normal Work Order for Lemus.
8. Lemus executes internally or creates a Child Work Order for Cytelsat.
9. Child Work Order copies scope, quantities, and units, but not Lemus pricing.
10. Cytelsat executes its Work Order normally with Camilo.
11. Cytelsat completes toward Lemus.
12. Lemus reviews and completes toward Oldoak.
13. Oldoak reviews and approves the final result.
14. Each company invoices its direct customer using the normal invoice module.

## Product conclusion

The scalable ManosRemotas model is:

Estimate / Quote
↓
Approved Estimate
↓
Normal Work Order
↓
Optional Child Work Order
↓
Normal execution
↓
Normal invoice

This keeps the current Work Order flow intact while adding the ability to support real multi-company contractor and subcontractor chains.
