# Partner Technical Service Report v1

## Purpose

Partner Technical Service Report v1 defines how a partner/subcontractor technician records structured field execution details for Partner Work.

This module is aligned with the existing Technical Service Report model, but it belongs to a Partner Assignment instead of directly belonging to the provider-owned Work Order.

## Core rule

Normal Technical Service Report:

- belongs to a Work Order
- is used when the company executes work for its own customer

Partner Technical Service Report:

- belongs to a Work Order Partner Assignment
- is used when a partner/subcontractor executes work assigned by another company

## Example flow

Empresa3 owns the Work Order.

Empresa3 assigns the work to Cytelsat.

Cytelsat accepts the Partner Work.

Cytelsat assigns the work internally to Camilo.

Camilo executes the work in the field.

Camilo records:

- start time
- completion time
- technical activities
- diagnosis
- solution
- materials
- photos/evidence
- observations
- pending items

Empresa3 reviews the partner report and approves the Partner Work.

## Relationship with existing model

Partner Work must not be duplicated into the partner company's normal Work Orders.

Partner Work lives in:

- work_order_partner_assignments

Partner Technical Service Report should be connected to:

- partner_assignment_id

The original provider Work Order remains owned by the provider company.

## Fields inspired by real technical service formats

The report should support:

- service type
  - preventive maintenance
  - corrective maintenance
  - technical assistance
  - emergency attention
- site / location
- city
- contact
- room / area / service location
- system being serviced
- external customer ticket number
- initial operating condition
- reported alarm, failure, or event
- work performed
- diagnosis / cause
- corrective activities / solution
- final operating condition
- materials, tools, and spare parts used
- photographic evidence
- observations and recommendations
- start time
- end time
- execution duration
- performed by
- received by
- pending items yes/no
- provider coordinator signature
- customer or supervisor signature

## Visibility

Partner technician may create and update the report for Partner Work assigned to them.

Partner company may view and manage reports for its assigned Partner Work.

Provider company may view partner-submitted technical report content for review and approval.

The report must not expose:

- provider pricing
- provider invoices
- provider margins
- provider payments
- partner internal payroll
- partner internal costs
- partner internal rates
- partner margins
- partner billing notes

## Evidence rule

Photos and files should belong to the Partner Technical Service Report, not as loose files directly attached to the Partner Assignment.

Future evidence table may include:

- partner_technical_service_report_photos
- partner_technical_service_report_attachments

## Completion rule

A Partner Work assignment can be marked completed only after the technician has at least started the work.

For stronger validation in a future version, completion may require:

- completion note
- final condition
- at least one activity description
- optional photos depending on company settings

## Approval rule

Partner completion means the partner says the assigned work is done.

Provider approval means the provider reviewed and accepted the partner execution.

These are separate states.

## Do not do in v1

Do not merge Partner Technical Service Reports into provider invoices.

Do not expose commercial fields.

Do not allow the provider to manage the partner's internal technician.

Do not duplicate Partner Work into normal Work Orders.

Do not force all small companies to use this report; it should remain optional.
