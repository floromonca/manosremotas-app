# Partner Assignment Final Workflow v1

## Purpose

The Partner Assignment workflow allows one company to assign operational work from a Work Order to another company without exposing commercial information such as prices, invoices, margins, payroll, or customer billing details.

This supports subcontractor and partner execution models such as:

- Provider company assigns work to a subcontractor.
- Partner company accepts, executes, updates, and completes the assigned work.
- Provider company reviews and approves the partner execution.

## Core roles

### Provider company

The provider company owns the Work Order.

Responsibilities:

- Creates the Work Order.
- Owns the customer relationship.
- Controls pricing, invoices, margins, and billing.
- Assigns operational scope to a partner company.
- Reviews partner updates.
- Approves completed partner work.

### Partner company

The partner company receives assigned operational work.

Responsibilities:

- Views assigned operational work only.
- Accepts or declines the assignment.
- Starts execution.
- Marks assigned work as completed.
- Adds operational updates or completion notes.
- Does not see pricing, invoices, margins, payroll, or customer billing information.

## Visibility rule

Partner access is operational only.

The partner can see:

- Work Order number.
- Job type.
- Operational description.
- Service address.
- Priority.
- Scheduled date.
- Partner scope.
- Partner instructions.
- Assignment status.
- Execution timestamps.
- Partner updates.

The partner must not see:

- Prices.
- Invoices.
- Margins.
- Internal billing notes.
- Payroll.
- Provider commercial configuration.
- Customer billing information.

## Assignment lifecycle

The partner assignment status follows this lifecycle:

pending → accepted → in_progress → completed → approved

Alternative path:

pending → cancelled

## Status meaning

### pending

The provider assigned work to a partner company, but the partner has not accepted or declined yet.

### accepted

The partner accepted the assignment.

### in_progress

The partner started the assigned work.

### completed

The partner marked the assigned work as completed.

This does not automatically close or resolve the main Work Order.

### approved

The provider reviewed and approved the partner completion.

This confirms the provider accepted the partner execution.

### cancelled

The partner declined or the assignment was cancelled before execution.

## Updates and notes

Partner updates are stored separately from the assignment record.

Current supported update types:

- note
- completion_note
- issue
- delay
- clarification
- material_note

Partner updates are visible to both:

- Partner company
- Provider company

Current rule:

- Partner creates updates.
- Provider reads updates.
- Provider does not create partner updates in this version.

## Tested example

Provider company:

Empresa3

Partner company:

Cytelsat

Test Work Order:

WO-0004
Partner flow test

Test assignment:

Empresa3 assigned WO-0004 to Cytelsat.
Cytelsat accepted the assignment.
Cytelsat started the work.
Cytelsat completed the work.
Cytelsat added a completion note.
Empresa3 reviewed the update.
Empresa3 approved the partner work.

Completion note tested:

Trabajo revisado en sitio. Se confirma ejecución sin novedad.

## Current implementation

Implemented:

- Multi-company relationship table.
- Partner assignment table.
- Partner assignment updates table.
- Provider assignment UI.
- Partner assigned Work Orders list.
- Partner assignment detail page.
- Partner accept / decline.
- Partner start / complete.
- Provider approve.
- Partner operational updates.
- Provider can see partner updates.
- Approved assignments remain visible to the partner.
- Partner detail page hides commercial information.
- Work Order number visibility improved in the Work Orders list.

## Product decision

A partner assignment does not transfer ownership of the Work Order.

The Work Order remains owned by the provider company.

Partner execution is attached to the Work Order as a controlled operational layer.

## Commercial decision

Limited Partner Access is not the same as a full company plan.

Limited Partner Access:

- Receives assigned work.
- Executes assigned work.
- Updates assigned work.
- Does not manage own customers, invoices, teams, services, or pricing.

Full Company Plan:

- Creates own Work Orders.
- Manages own customers.
- Manages own team and technicians.
- Manages pricing and services.
- Creates own invoices.
- Assigns work to other partners.

## Future improvements

Future versions may include:

- Partner photo evidence.
- Partner attachments.
- Provider rejection / request changes.
- Partner invoice to provider.
- Assignment-level cost tracking visible only to provider.
- Multiple partner assignments per Work Order with clearer grouping.
- Notifications when partner accepts, starts, completes, or adds updates.
- Audit log for partner assignment changes.
