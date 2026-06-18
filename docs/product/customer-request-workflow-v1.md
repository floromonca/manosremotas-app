# Customer Request Workflow v1

## Purpose

This document defines the future Customer Request workflow in ManosRemotas.

The goal is to support the relationship between a final customer and a provider company before a Work Order exists.

Reference example:

Oldoak → Empresa3

Oldoak is the final customer.

Empresa3 is the provider / main contractor responsible for reviewing the request and deciding whether it becomes a Work Order.

## Business Context

In the current Work Order model, provider companies can create and manage Work Orders directly.

However, in a real multi-company workflow, the final customer may need a simple way to request service from the provider.

Example:

- Oldoak manages buildings.
- Oldoak notices a maintenance issue.
- Oldoak sends a request to Empresa3.
- Empresa3 reviews the request.
- Empresa3 decides whether to create a Work Order.

This Customer Request should not immediately be treated as an active Work Order.

It is an intake step.

## Core Product Rule

A Customer Request is not a Work Order yet.

A Customer Request represents a service request submitted by the final customer.

A Work Order represents accepted operational work managed by the provider.

This separation protects the workflow from mixing customer intake with execution.

## Reference Flow

Customer creates request.

Provider reviews request.

Provider may choose one of the following actions:

- accept request
- reject request
- ask for more information
- convert request into Work Order

If the request is converted into a Work Order, the existing Work Order workflow begins.

The Work Order may then be executed internally or assigned to a partner.

## Example End-to-End Flow

Oldoak creates a Customer Request for a building issue.

Empresa3 receives the request.

Empresa3 reviews the request details.

Empresa3 accepts the request.

Empresa3 creates a Work Order.

Empresa3 may execute the Work Order with its own technician or assign it to Cytelsat as a partner.

If Cytelsat executes the work, the Partner Assignment workflow begins.

## Main Entities

### Customer Request

A Customer Request may include:

- request ID
- customer company ID
- provider company ID
- customer contact name
- customer contact email
- customer contact phone
- site / location
- building / unit / area
- issue title
- issue description
- priority
- requested date
- status
- submitted by
- submitted at
- reviewed by
- reviewed at
- converted Work Order ID
- notes

### Work Order

A Work Order should be created only after the provider accepts or converts the Customer Request.

The Work Order belongs to the provider operational workflow.

## Suggested Statuses

Customer Request statuses may include:

- submitted
- under_review
- needs_more_info
- accepted
- rejected
- converted_to_work_order
- cancelled

These statuses should remain separate from Work Order statuses.

## Separation Rules

### 1. Customer Request vs Work Order

Customer Request is intake.

Work Order is execution.

Do not mix both concepts in the same status model.

### 2. Customer Request vs Partner Assignment

Customer Request belongs to the customer-provider relationship.

Partner Assignment belongs to the provider-partner relationship.

Example:

Customer Request:

Oldoak → Empresa3

Partner Assignment:

Empresa3 → Cytelsat

These are different workflow layers.

### 3. Customer Request vs Invoice

A Customer Request is not an invoice.

Billing should happen later from the Work Order or invoice workflow.

### 4. Customer Request Attachments

Future customer request attachments may include customer-submitted photos or files.

These should not be mixed with:

- normal Work Order photos
- Partner Package evidence photos

## Future UI Direction

Possible provider-side screens:

### Customer Requests List

Provider can see incoming requests from customers.

Useful fields:

- request title
- customer
- site / location
- priority
- status
- submitted date
- converted Work Order reference

### Customer Request Detail

Provider can review:

- customer information
- issue description
- location
- photos or attachments
- internal notes
- request status
- action buttons

Possible actions:

- accept
- reject
- ask for more information
- convert to Work Order

### Customer Portal / Customer View

Final customer may later have a simple view to:

- submit a request
- see submitted requests
- check request status
- see related Work Order status if converted

## Not Included in Initial MVP

The first version does not need to include:

- public customer portal
- customer login
- customer request attachments
- customer messaging thread
- customer approval workflow
- automatic invoice creation
- customer self-service dashboard

These can be future extensions.

## MVP Recommendation

The first implementation should be provider-controlled.

That means Empresa3 can create a Customer Request on behalf of Oldoak, or receive it through a simple internal screen.

This allows ManosRemotas to model the workflow first without building a full external customer portal immediately.

Recommended first MVP:

- Customer Requests table
- Customer Requests list for provider
- Customer Request detail
- create Customer Request manually
- convert Customer Request to Work Order
- link Work Order back to Customer Request

## Product Decision

Customer Request should be implemented as a separate intake layer before Work Orders.

This keeps the full multi-company model clean:

Customer Request = Oldoak → Empresa3

Work Order = Empresa3 operational work

Partner Assignment = Empresa3 → Cytelsat

Partner Package = Cytelsat technical evidence

Partner Cost Items = future financial layer for Cytelsat → Empresa3
