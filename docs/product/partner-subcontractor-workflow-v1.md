# Partner / Subcontractor Workflow v1 — ManosRemotas

## Purpose

This document defines the first version of the partner and subcontractor workflow for ManosRemotas.

The goal is to support service companies that deliver work through their own technicians and through external subcontractors or partner companies.

This workflow must allow operational collaboration while keeping pricing and commercial information private.

## Product principle

The operation can be shared.

Pricing must remain private.

ManosRemotas should allow multiple companies to collaborate on the same Work Order without exposing each company's commercial relationship.

## Example scenarios

### Canada example

Old Oak hires Lemus to perform maintenance work.

Lemus may complete the work using its own technicians or may subcontract part of the work to Reno Quality.

Relationship:

- Customer: Old Oak
- Provider: Lemus
- Partner / Subcontractor: Reno Quality
- Technician: technician from Lemus or Reno Quality

### Colombia example

ETB hires Elíptica for technical services.

Elíptica may complete the work using its own engineers or may subcontract part of the work to Mayse.

Relationship:

- Customer: ETB
- Provider: Elíptica
- Partner / Subcontractor: Mayse
- Technician: engineer from Elíptica or Mayse

## Core entities

### Customer

The final client receiving the service.

Examples:

- Old Oak
- ETB

### Provider

The main contractor responsible for the customer relationship.

Examples:

- Lemus
- Elíptica

### Partner / Subcontractor

The external company performing part or all of the operational work.

Examples:

- Reno Quality
- Mayse

### Technician

The person performing the work in the field.

The technician may belong to the provider or to a partner company.

## Critical rule

A Work Order may be operationally shared between companies.

But each company must only see the pricing that belongs to its own commercial relationship.

## Shared operational data

The following data may be shared between provider and partner:

- Work Order description
- Service address
- Scheduled date
- Assigned technician
- Status
- Technical items
- Quantities
- Materials used
- Photos
- Technical notes
- Check-ins
- Work performed
- Technical reports
- Customer signature / received by
- Pending items

## Private commercial data

The following data must remain private:

- Final customer price
- Subcontractor cost
- Provider margin
- Internal invoice notes
- Internal commercial notes
- Private payment terms
- Private invoice amounts

## Billing example

Lemus invoices Old Oak for 100.

Reno Quality invoices Lemus for 80.

Reno Quality must not see that Lemus charges Old Oak 100.

Old Oak must not see that Reno Quality charges Lemus 80.

Only operational information should be shared.

## Invoice principle

One Work Order may generate multiple invoices.

Each invoice belongs to a private relationship between two companies.

Examples:

- Reno Quality → Lemus
- Lemus → Old Oak
- Mayse → Elíptica
- Elíptica → ETB

## Current ManosRemotas limitation

The current Work Order has one main `invoice_id`.

That is enough for the simple current workflow.

But it is not enough for subcontractor workflows.

Future partner billing should be added as a separate layer instead of replacing the existing invoice connection immediately.

## Recommended future structure

Recommended future modules or tables:

- partner_companies
- company_relationships
- work_order_partner_assignments
- work_order_shared_access
- private_billing_relationships
- partner_invoices

## Access model

### Provider company

Can see:

- Full Work Order operational data
- Customer relationship
- Partner assignment
- Provider pricing to customer
- Partner cost if partner invoice is submitted to provider

Cannot see:

- Partner internal costs or margins

### Partner company

Can see:

- Assigned Work Order operational data
- Technical scope
- Photos
- Notes
- Materials
- Quantities
- Report fields needed to complete the work
- Its own invoice to provider

Cannot see:

- Provider price to final customer
- Provider margin
- Final customer commercial agreement

### Customer future access

Can see only approved customer-facing information.

May see:

- Work status
- Report
- Photos if approved
- Signature / received confirmation
- Final invoice from provider

Must not see:

- Subcontractor cost
- Internal provider margin
- Partner invoice

## Work Order ownership principle

The provider company should remain responsible for the main Work Order.

The partner company receives controlled access to the assigned operational scope.

In v1, avoid giving partner companies full ownership of the provider Work Order.

## Recommended v1 behavior

In the first version, keep the workflow simple:

- Provider creates Work Order
- Provider assigns Work Order or selected scope to partner
- Partner technician completes work
- Partner adds notes, quantities, photos, materials, and report data
- Provider reviews operational completion
- Partner may generate invoice to provider
- Provider may generate invoice to final customer

## Technical Service Report relationship

A partner technician may help complete the Technical Service Report if assigned.

The Technical Service Report should not expose prices.

Provider should review before sending to customer.

## Product decision

Partner / Subcontractor Workflow v1 should be an optional advanced module.

It should not affect small companies that only use internal technicians.

It should extend the current Work Order model through separate relationship and access-control layers.

Do not solve subcontractors by adding more roles inside `company_members`.

Company roles and company-to-company relationships are different concepts.
