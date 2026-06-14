# Partner Assignment Internal Technician Assignment v1

## Purpose

This module allows a partner company to assign received partner work to one of its own internal technicians.

Example:

Empresa3 owns the Work Order and assigns operational work to Cytelsat.

Cytelsat accepts the partner assignment and then assigns that received work internally to one of its own technicians.

The technician executes the work without seeing Empresa3 pricing, invoices, margins, billing, or commercial information.

## Core idea

A partner assignment is not converted into a normal Work Order owned by the partner company.

The original Work Order remains owned by the provider company.

The partner company receives a controlled operational assignment and can assign that assignment to an internal technician.

## Roles

### Provider company

Example:

Empresa3

Responsibilities:

- Owns the Work Order.
- Assigns operational scope to a partner company.
- Reviews partner updates and evidence.
- Approves completed partner work.
- Keeps commercial control.

### Partner company

Example:

Cytelsat

Responsibilities:

- Receives assigned partner work.
- Accepts or declines the partner assignment.
- Assigns the partner assignment to an internal technician.
- Reviews technician execution if needed.
- Completes partner work back to the provider.

### Partner technician

Example:

Carlos from Cytelsat

Responsibilities:

- Sees assigned partner work in My Day.
- Starts work.
- Adds operational updates.
- Adds future evidence/photos.
- Marks work completed.
- Does not see provider commercial information.

## Product separation

Normal Work Orders and Partner Assigned Work must remain separate internally.

### Normal Work Order

Used when Cytelsat owns the customer and the Work Order.

Flow:

Cytelsat → Customer → Work Order → Cytelsat Technician → Invoice

### Partner Assigned Work

Used when Cytelsat receives work from another company.

Flow:

Empresa3 → Work Order → Partner Assignment to Cytelsat → Cytelsat Technician → Updates/Evidence → Empresa3 Approval

## Technician experience

The technician should not need to understand the business architecture.

The technician should use My Day as the main work screen.

My Day should eventually show two sources:

1. Own Work Orders assigned to the technician.
2. Partner Assigned Work assigned internally to the technician.

Each item should have a clear badge:

- Own Work Order
- Partner Work

## Technician visibility

The technician can see operational information only:

- External Work Order number.
- Provider company name.
- Job type.
- Operational description.
- Service address.
- Priority.
- Scheduled date.
- Partner scope.
- Partner instructions.
- Assignment status.
- Updates.
- Future evidence/photos.

The technician must not see:

- Provider prices.
- Provider invoices.
- Provider invoice items.
- Provider margins.
- Provider payments.
- Provider payroll.
- Provider customer billing data.
- Provider internal billing notes.

## Data model direction

The partner assignment should receive an internal assigned technician field.

Recommended initial model:

Add nullable column to work_order_partner_assignments:

- assigned_technician_id uuid null

This should reference a profile/user that belongs to the partner company.

The assignment remains owned by:

- provider company through company_id
- partner company through partner_company_id

The technician assignment belongs to the partner company context only.

## Security rule

Only members/admins of the partner company should be able to assign a partner assignment to one of their own technicians.

The provider company should be able to see that the partner assigned the work internally, but should not manage the partner technician directly in v1.

## UI direction

### Partner company view

In Partner Assigned Work detail:

- Show Assigned technician.
- If partner admin/owner, allow selecting technician.
- Technician list must come from the partner company team.

### Technician My Day

In a future step:

- Show partner assignments assigned to the current technician.
- Badge as Partner Work.
- Allow technician to open detail.
- Allow technician to start, update, add evidence, and complete.

## Important decision

Do not duplicate the provider Work Order into the partner company's Work Orders table.

Do not create a separate Work Order owned by the partner for the same work.

The correct structure is:

Provider Work Order
→ Partner Assignment
→ Partner Internal Technician Assignment

## Future improvements

Future versions may include:

- Partner supervisor review before sending completion to provider.
- Technician photo evidence.
- Technician route/day planning.
- Internal partner notes not visible to provider.
- Provider-visible partner technician name setting.
- Notifications when a partner technician is assigned.
