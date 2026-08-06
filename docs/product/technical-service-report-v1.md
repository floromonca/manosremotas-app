# Technical Service Report v1 — ManosRemotas

## Purpose

This document defines the first version of the Technical Service Report module for ManosRemotas.

The goal is to support companies that need structured technical documentation for preventive maintenance, corrective maintenance, technical assistance, and emergency service.

This module is designed for corporate or advanced customers, but it must not make the basic Work Order workflow harder for small businesses.

## Product principle

The Technical Service Report is optional.

A simple Work Order should remain simple.

Companies should only use Technical Service Reports when their operation, customer, plan, or job type requires it.

## Relationship with Work Order

The Technical Service Report belongs to a Work Order.

One Work Order may have zero or one Technical Service Report in v1.

The Work Order remains the operational base record.

The Technical Service Report stores structured technical details.

## Important separation

The current `site_report` field is only a quick technician note.

The Professional Work Report is a customer-facing completion report with photos, summary, recommendations, and PDF.

The Technical Service Report is different.

It is a structured technical document for corporate service operations.

## Service types

The Technical Service Report should support:

- Preventive maintenance
- Corrective maintenance
- Technical assistance
- Emergency service

## Core fields

The Technical Service Report v1 may include:

- Customer
- Site
- City
- Contact
- Internal location or room
- System intervened
- Service date
- External customer ticket number
- Service type
- Description of the system to intervene
- Initial conditions
- Alarm, failure, or reported event
- Work performed
- Diagnosis / cause
- Final conditions
- Corrective activities and solution
- Requested activity
- Technical assistance activities performed
- Materials used
- Photo evidence
- Observations / recommendations
- Start time
- End time
- Performed by
- Received by
- Pending items: yes / no
- Provider coordinator signature
- Customer supervisor signature

## Recommended v1 behavior

The report should be created only when needed.

Possible triggers:

- Company has Technical Service Report enabled
- Work Order job type requires it
- Admin manually creates it
- Customer contract requires it

## User permissions

### Owner / Admin

Can:

- Create Technical Service Report
- Edit administrative fields
- Review report
- Close report
- Download PDF
- Reopen draft if allowed

### Office staff

Can:

- Create or prepare report
- Fill customer and ticket fields
- Review report
- Download PDF

### Assigned technician

Can:

- Fill technical fields
- Add diagnosis
- Add work performed
- Add materials used
- Add observations
- Upload photos
- Capture received by
- Capture signatures when allowed

### Viewer

Can:

- View report if allowed
- Cannot edit technical or commercial information

## Report status

Recommended statuses:

- draft
- in_progress
- submitted
- reviewed
- closed
- cancelled

## Signature principle

Signatures should confirm technical receipt of the work.

Signatures must not expose pricing.

The customer supervisor signature confirms that the service report was received, not necessarily that an invoice amount was accepted.

## Pricing principle

The Technical Service Report must not show internal pricing by default.

It may show:

- Items performed
- Materials used
- Quantities
- Notes
- Photos
- Technical result

It should not show:

- Provider margin
- Subcontractor cost
- Internal commercial notes
- Private invoice amounts

## Future PDF

The Technical Service Report should eventually support:

- HTML preview
- PDF download
- Company logo
- Customer/site information
- Technical sections
- Photo evidence
- Signatures
- Report number

## Recommended data model

Do not add all Technical Service Report fields directly into `work_orders`.

Use a separate table or module.

Recommended future tables:

- technical_service_reports
- technical_service_report_materials
- technical_service_report_photos
- technical_service_report_signatures

## Product decision

Technical Service Report v1 is an optional structured layer connected to Work Order.

It should be available for advanced plans or companies that need corporate documentation.

It must not make the default Work Order experience heavier.
