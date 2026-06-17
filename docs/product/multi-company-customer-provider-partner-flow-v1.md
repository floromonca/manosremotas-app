# Multi-company Customer → Provider → Partner Flow v1

## Date

2026-06-17

## Purpose

This document defines the multi-company workflow for ManosRemotas when one company requests work from another company, and that provider company may either execute the work with its own technicians or delegate it to a partner/subcontractor.

The reference scenario is:

Oldoak → Empresa3 → Cytelsat → Camilo

## Companies in the scenario

### Oldoak

Oldoak is a property owner or property management company.

Oldoak owns or manages buildings and needs repairs, maintenance, and technical work performed at its properties.

Example:

- Building: 595 Proudfoot Lane
- Unit: Apartment 1002
- Requested work: Change door lock

Oldoak may use ManosRemotas as a control tool to create, track, and review work requests assigned to its service provider.

### Empresa3

Empresa3 is a service provider company.

Empresa3 has a contract with Oldoak to manage or execute repairs and maintenance work.

Empresa3 is responsible to Oldoak for the work, regardless of whether Empresa3 executes the work directly or delegates it to a subcontractor.

Empresa3 can execute work in two ways:

1. With its own technicians.
2. With a partner/subcontractor company.

### Cytelsat

Cytelsat is an independent company.

Cytelsat can work as a subcontractor/partner for Empresa3, but Cytelsat can also have its own direct customers.

This means Cytelsat can operate in two roles:

1. Partner/subcontractor for Empresa3.
2. Direct service provider for its own customers.

### Camilo

Camilo is a technician working for Cytelsat.

When Cytelsat receives a partner assignment from Empresa3, Cytelsat may assign Camilo as the internal technician responsible for execution.

## Core relationship model

The complete chain is:

Oldoak → Empresa3 → Cytelsat → Camilo

But each relationship must remain separate.

### Oldoak → Empresa3

This is the customer/provider relationship.

Oldoak requests work from Empresa3.

Empresa3 is responsible for:

- Receiving the request.
- Deciding how the work will be executed.
- Managing the Work Order.
- Billing Oldoak.
- Closing the work with Oldoak.

### Empresa3 → Cytelsat

This is the provider/partner relationship.

Empresa3 assigns a specific operational scope to Cytelsat.

Cytelsat is responsible for:

- Accepting or declining the assigned work.
- Assigning an internal technician.
- Executing the work.
- Completing the partner technical report.
- Uploading partner evidence photos.
- Marking the partner work completed.

### Cytelsat → Camilo

This is the partner/internal technician relationship.

Cytelsat controls its own technicians.

Empresa3 should not directly manage Camilo as if Camilo were an Empresa3 technician.

## Main decision flow

### Step 1 — Work request is created

A work request may be created by Oldoak or directly by Empresa3.

Example request:

Change door lock in apartment 1002 at 595 Proudfoot Lane.

### Step 2 — Empresa3 reviews the work

Empresa3 decides how to execute the work.

Decision:

Will Empresa3 execute the work with its own technicians?

### If yes — normal Work Order flow

The flow is:

Oldoak → Empresa3 → Empresa3 technician

Empresa3 uses the normal ManosRemotas Work Order workflow:

- Assign internal technician.
- Start work.
- Add normal Work Order photo evidence.
- Add normal site report or professional work report if needed.
- Complete or resolve the Work Order.
- Add Work Order Items for billing.
- Invoice Oldoak.

In this path, the normal Work Order execution model is the source of truth.

### If no — partner/subcontractor flow

The flow is:

Oldoak → Empresa3 → Cytelsat → Camilo

Empresa3 creates a Partner Assignment for Cytelsat.

The Partner Assignment contains operational information only:

- Scope summary.
- Work location.
- Partner instructions.
- Priority or schedule if applicable.
- Evidence requirements.

Example:

Scope summary:
Change door lock in apartment 1002, 595 Proudfoot Lane.

Partner instructions:
Inspect the damaged lock, replace it if required, test open/close operation, upload before and after photos, and complete the technical service report.

Empresa3 must not share with Cytelsat:

- Price charged to Oldoak.
- Invoice to Oldoak.
- Empresa3 margin.
- Internal billing notes.
- Customer payment information.

## Partner Assignment flow

### 1. Empresa3 assigns work to Cytelsat

The Partner Assignment is created from the provider Work Order.

Status:

pending

### 2. Cytelsat accepts or declines

If Cytelsat declines:

- Partner Assignment is cancelled or rejected.
- Empresa3 decides whether to assign another partner, use internal technicians, or cancel the work.

If Cytelsat accepts:

- Partner Assignment status becomes accepted.

### 3. Cytelsat assigns internal technician

Cytelsat selects one of its own technicians.

Example:

Camilo

Empresa3 sees that Cytelsat assigned a technician, but Camilo remains a Cytelsat resource.

### 4. Camilo starts work

When Camilo starts work:

- Partner Assignment status becomes in_progress.
- Partner technical reporting becomes available.
- Partner evidence photos can be added.
- Completion action becomes available after execution.

### 5. Camilo completes execution

Camilo completes:

- Technical service report.
- Partner photo evidence.
- Partner updates if needed.

Photo categories:

- Before
- During
- After
- Issue
- Material
- Other

When done, Camilo marks the partner work completed.

Status:

completed

### 6. Empresa3 reviews partner package

Empresa3 reviews the Partner Package inside the provider Work Order detail.

The Partner Package includes:

- Partner status.
- Timeline.
- Partner technical report.
- Partner photo evidence.
- Partner updates.
- Internal partner technician.
- Completion status.

Empresa3 can approve or request correction.

### 7. Empresa3 approves partner work

If approved:

- Partner Assignment status becomes approved.
- Approved timestamp is recorded.
- Partner package remains visible as execution evidence.

If not approved:

- Empresa3 requests correction or more information.
- Cytelsat adds missing information or evidence.

## Work Order status vs Partner Assignment status

These must remain separate.

### Work Order status

Controlled by Empresa3.

Examples:

- New
- In Progress
- Resolved
- Closed
- Cancelled

This status represents the provider's responsibility to Oldoak.

### Partner Assignment status

Controlled by the partner workflow.

Examples:

- pending
- accepted
- in_progress
- completed
- approved
- cancelled

This status represents Cytelsat's execution package for Empresa3.

The partner should not directly close the provider Work Order.

## Billing model

There are two different financial flows.

### 1. Empresa3 bills Oldoak

This is the customer invoice flow.

The existing Work Order Items belong to Empresa3 and are used to invoice Oldoak.

Example:

Empresa3 charges Oldoak:

- Door lock replacement service
- Materials
- Labor
- Coordination/admin fee

These items are provider/customer billing items.

### 2. Cytelsat charges Empresa3

This is the subcontractor cost flow.

This should not use the same Work Order Items.

Cytelsat may need its own future cost section, such as:

- Partner cost items
- Subcontractor payout
- Partner invoice to provider
- Internal job cost
- Margin calculation

Example:

Empresa3 charges Oldoak: 480
Cytelsat charges Empresa3: 270
Empresa3 gross margin: 210

## Important separation rule

Work Order Items and Partner Cost Items are not the same thing.

### Work Order Items

Used by Empresa3 to bill Oldoak.

Visible and controlled by Empresa3.

### Partner Cost Items

Future model used by Cytelsat to charge Empresa3 or for Empresa3 to register subcontractor cost.

Visible only in the provider/partner financial relationship.

Should not be visible to Oldoak.

Should not expose Empresa3 margin to Cytelsat unless explicitly intended.

## Evidence model

There are two evidence models.

### Normal Work Order evidence

Used when Empresa3 executes the work with its own technicians.

Includes:

- Normal Work Order photos.
- Site report.
- Professional Work Report.

### Partner Package evidence

Used when Cytelsat executes the work as partner.

Includes:

- Partner technical service report.
- Partner photo evidence.
- Partner updates.
- Partner completion status.

When a Work Order is executed by a partner, the Partner Package becomes the source of truth for technical execution.

The normal provider execution evidence should be hidden or de-prioritized to avoid confusion.

## Current implementation status

Already implemented and validated:

- Empresa3 can assign a Work Order to Cytelsat.
- Cytelsat can accept the assignment.
- Cytelsat can assign Camilo as internal technician.
- Camilo can start work.
- Camilo can complete the Partner Technical Service Report.
- Camilo can upload partner photo evidence.
- Camilo can mark partner work completed.
- Empresa3 can view the Partner Package.
- Empresa3 can view partner report details.
- Empresa3 can view partner photo thumbnails.
- Empresa3 can approve partner work.
- Provider execution blocks are de-prioritized when partner execution is active.

Not yet implemented:

- Oldoak creating a work request directly for Empresa3.
- Partner Cost Items.
- Subcontractor invoice or payout flow.
- Margin calculation.
- Full customer/provider/partner commercial chain.

## Product rule

If Empresa3 executes the work:

Use the normal Work Order flow.

If Cytelsat executes the work:

Use the Partner Assignment flow.

If Oldoak creates the request:

Use a future Customer Request flow that Empresa3 receives and converts or accepts into a Work Order.

If Cytelsat charges Empresa3:

Use a future Partner Cost / Subcontractor Payout flow, not normal Work Order Items.

