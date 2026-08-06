# Partner Access Commercial Model v1

## Purpose

This document defines the first commercial/product rule for partner and subcontractor access in ManosRemotas.

The goal is to allow one company to assign operational work to another company without forcing every invited partner to immediately buy a full ManosRemotas plan.

## Core idea

ManosRemotas can support two levels of company participation:

1. Limited Partner Access
2. Full Company Plan

## 1. Limited Partner Access

Limited Partner Access is for companies that are invited by another company to execute assigned work.

Example:

- Old Oak uses ManosRemotas as the paying provider company.
- Old Oak creates a Work Order.
- Old Oak assigns that Work Order to Empresa3.
- Empresa3 logs in, accepts the assignment, executes the work, and provides operational updates.

In this case, Empresa3 does not need a full ManosRemotas plan if it only uses the system to execute work assigned by Old Oak.

### Limited Partner Access can include

- View assigned Work Orders
- Accept or decline assignments
- See operational scope
- See schedule/address/instructions when allowed
- Mark partner execution status
- Add operational notes
- Upload partner-safe evidence/photos
- Submit completion information

### Limited Partner Access must not include by default

- Creating independent Work Orders
- Managing its own customer database
- Managing its own invoices
- Managing its own pricing catalog
- Managing its own payroll
- Using full reporting/business tools
- Seeing provider pricing, invoices, margins, or billing notes

## 2. Full Company Plan

A Full Company Plan is required when the partner company wants to operate as a full independent company inside ManosRemotas.

Example:

- Empresa3 wants to create its own Work Orders.
- Empresa3 wants to manage its own customers.
- Empresa3 wants to assign work to its own technicians.
- Empresa3 wants to create invoices from ManosRemotas.
- Empresa3 wants to manage prices, catalog, reporting, payroll, or its own partners.

At that point, Empresa3 is no longer only an external executor. It becomes a full ManosRemotas customer.

## Billing rule

Executing assigned work from another company:

- allowed under Limited Partner Access

Creating, managing, pricing, or invoicing its own business operations:

- requires a Full Company Plan

## Invoice separation

Provider and partner invoices must remain separate.

Example:

- Old Oak may have its own invoice or internal billing process for the final customer/property.
- Empresa3 may invoice Old Oak only if Empresa3 has its own plan and invoice capability.

These invoices must not be mixed.

## Data separation rule

The provider owns the original Work Order.

The partner can execute assigned work, but does not own the provider's commercial data.

Provider private data includes:

- final customer price
- invoice_id
- invoice totals
- unit_price
- line_total
- provider margin
- customer billing information
- internal commercial notes
- payment terms

Partner private data includes:

- partner's own pricing
- partner's invoice to provider
- partner's costs
- partner's margin
- partner's internal notes

## Product growth strategy

This model supports network-based growth.

A paying company can invite partners to execute work with limited access.

Partners can experience ManosRemotas through real work.

If a partner wants to manage its own business inside ManosRemotas, it can upgrade to a full company plan.

## Product rule summary

Limited Partner Access:

- execute assigned work only
- no full business management
- no invoice creation
- no provider commercial visibility

Full Company Plan:

- own Work Orders
- own customers
- own technicians
- own pricing
- own invoices
- own operational and commercial management

## Current implementation status

Implemented in feature branch:

- provider can assign Work Orders to partner companies
- partner can see assigned Work Orders
- partner can accept or decline assignments
- provider can see partner assignment status
- partner-facing view does not expose pricing or invoice data

Not yet implemented:

- partner execution status after acceptance
- partner-safe detail page
- partner notes/evidence/photos
- partner check-ins
- partner completion submission
- partner invoice to provider
- plan enforcement for limited partner vs full company features
