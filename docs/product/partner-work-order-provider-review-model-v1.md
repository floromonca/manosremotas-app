# Partner Work Order Provider Review Model v1

## Date

2026-06-16

## Context

During the partner workflow validation, we confirmed that ManosRemotas must keep two operational workflows clearly separated:

1. Work Orders executed directly by the provider company.
2. Work Orders delegated to a partner/subcontractor company.

This decision prevents confusion between provider-owned execution evidence and partner-submitted execution evidence.

## Core product decision

When a Work Order is executed directly by the provider company, the Work Order uses the normal ManosRemotas workflow.

When a Work Order is assigned to a partner/subcontractor, the operational execution must live inside the Partner Assignment workflow.

The partner workflow must not be mixed with the normal Work Order execution model.

## Workflow A — Provider executes the Work Order

Used when the provider company performs the work with its own team.

This flow may include:

- Work Order status management
- Provider technician assignment
- Normal Work Order photo evidence
- Provider notes and updates
- Site report / professional work report
- Items, pricing, invoices, and payments
- Provider-controlled completion and closure

In this case, the normal Work Order model is the source of truth for execution.

## Workflow B — Partner executes the Work Order

Used when the provider company delegates the work to a partner/subcontractor.

This flow must live inside the Partner Assignment package.

The Partner Assignment package includes:

- Partner status:
  - pending
  - accepted
  - in_progress
  - completed
  - approved
- Partner execution timeline
- Partner internal technician assignment
- Partner Technical Service Report
- Partner photo evidence
  - before
  - during
  - after
  - issue
  - material
  - other
- Partner updates
- Provider review
- Provider approval

In this case, the partner assignment is the source of truth for the delegated execution.

## Important separation rule

Partner-submitted report evidence must not be mixed into the normal Work Order photo evidence model.

Normal Work Order Photo Evidence belongs to provider-executed work.

Partner Report Evidence belongs to partner-executed work.

This avoids confusion such as:

- Why is normal Photo Evidence empty if the partner already uploaded photos?
- Does the provider need to fill another Site Report?
- Should the provider technician also close the Work Order?
- Which report is the official execution record?

## Provider Work Order Detail behavior

When a Work Order has an active Partner Assignment, the provider Work Order detail page should make the Current Partner Assignments block the main operational review area.

The provider should see:

- Partner company name
- Partner assignment status
- Partner execution timeline
- Assigned partner technician
- Partner report availability
- Partner photo counts
- Button: View partner report
- Button: Approve partner work, when status is completed

The provider should review the partner package before approving the partner work.

## Normal Work Order execution blocks when partner-assigned

When a Work Order is assigned to a partner, normal provider-execution blocks should not be presented as if they are required for the partner work.

These blocks may be hidden, minimized, or clearly de-prioritized:

- Normal Photo Evidence
- Normal Site Report
- Normal Professional Work Report

The screen should clearly indicate:

“This work is being executed by a partner. Review the partner report and evidence in the Current Partner Assignments section.”

## Status model

There are two separate status concepts.

### Work Order status

Controlled by the provider company.

Examples:

- new
- scheduled
- in_progress
- completed
- resolved
- closed

### Partner Assignment status

Controlled by the partner workflow.

Examples:

- pending
- accepted
- in_progress
- completed
- approved
- cancelled

The partner should not directly close or resolve the provider Work Order.

## Recommended status behavior

When partner accepts:

- Partner status becomes accepted.
- Work Order may remain new or scheduled.

When partner starts work:

- Partner status becomes in_progress.
- Provider may optionally reflect Work Order as in_progress.

When partner marks completed:

- Partner status becomes completed.
- Work Order should not be automatically closed.
- Provider must review the partner package.

When provider approves partner work:

- Partner status becomes approved.
- Provider may then update the Work Order to resolved or closed.

## Technical Service Report protection rule

Long or business-critical forms must protect user input.

This applies to:

- Partner Technical Service Report
- Provider Work Reports
- Work Order notes
- Customer-facing reports
- Invoice notes
- Any long form with operational information

Minimum behavior:

- Save draft locally while the user types.
- Restore draft if the user navigates away and returns.
- Warn before closing or refreshing with unsaved changes when possible.
- Clear local draft only after successful save.
- Never silently discard user-entered text.

## Validated behavior so far

The following behavior was validated in the partner workflow:

- Provider created Work Order and assigned it to Cytelsat.
- Cytelsat accepted the assignment.
- Cytelsat assigned internal technician.
- Technician could not report work before Start work after the latest correction.
- Technician started work.
- Technical Service Report became available after Start work.
- Draft protection restored unsaved report content after navigation.
- Technician saved the report.
- Technician uploaded partner evidence photos.
- Technician marked the partner work completed.

## Latest relevant commits

- 4014243 Protect partner technical report draft from navigation loss
- 2e1d471 Require partner work start before technical reporting
- da00cad Collapse partner technical service report section
- e404820 Polish partner execution and technician sections
- 0bb0009 Polish partner assigned work detail header
- 8f6d37f Polish partner assigned work order cards

## Next implementation step

Improve the provider Work Order detail page:

File:

app/(app)/work-orders/[workOrderId]/page.tsx

Goals:

1. Current Partner Assignments must show the real partner assignment status.
2. Add View partner report.
3. Show partner report summary and photo counts.
4. Add Approve partner work when partner status is completed.
5. Hide or de-prioritize normal provider execution blocks when the Work Order is partner-assigned.
6. Keep provider Work Order status control separate from partner assignment status.
