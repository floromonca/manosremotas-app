# Partner Work in Work Orders UX Rule v1

## Decision

Partner Work may appear in the technician Work Orders screen, but it must remain technically separate from normal Work Orders.

## Core rule

UI can be unified.
Data ownership must stay separated.

## Normal Work Orders

Normal Work Orders live in:

- work_orders

They belong to the company that created them.

Example:

- Cytelsat creates a Work Order for its own customer.
- Cytelsat owns that Work Order.
- Cytelsat can assign it to Camilo.
- Cytelsat can invoice its customer.

## Partner Work

Partner Work lives in:

- work_order_partner_assignments

It references an original Work Order owned by another company.

Example:

- Empresa3 creates the original Work Order.
- Empresa3 assigns execution to Cytelsat.
- Cytelsat internally assigns the Partner Work to Camilo.
- Camilo executes the work through the Partner Work flow.

## What the technician sees

In the technician Work Orders screen, the technician may see:

- Normal Work Orders assigned to them.
- Partner Work assigned to them.

Partner Work should be clearly labeled as:

- Partner Work
- External Work
- Assigned by partner workflow

## Routing rule

Normal Work Order opens:

- /work-orders/[workOrderId]

Partner Work opens:

- /work-orders/partner-assigned/[partnerAssignmentId]

## What must not happen

Do not duplicate Partner Work into work_orders.

Do not change ownership of the original Work Order.

Do not expose provider pricing, invoices, margins, payroll, cost, rate, or billing data to the partner technician.

Do not allow the provider to manage the partner's internal technician assignment.

## Recommended v1 UX

In /work-orders for technicians:

- My Active Work
- My Assigned Work
- Partner Work Assigned to Me
- Recent Completed

This keeps the screen intuitive without merging data incorrectly.

## Future v2

A future unified visual list may combine normal Work Orders and Partner Work in one list with badges:

- Work Order
- Partner Work

The data model should remain separated.
