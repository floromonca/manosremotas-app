# Customer Estimate Response Portal MVP

## Status

Approved product decision for future implementation.

## Objective

Allow an end customer to review and respond to an Estimate from a secure public link without creating a ManosRemotas account.

This extends the commercial workflow from request intake through customer approval and Work Order creation.

## Business value

ManosRemotas customers will be able to:

- send a professional Estimate by email;
- let the end customer review it from a phone or computer;
- collect approval, requested changes, or rejection;
- preserve evidence of who responded, when, and to which version;
- create a Work Order from the approved commercial scope;
- reduce manual follow-up and work started without authorization.

## Target workflow

```text
Customer Request
→ Estimate Draft
→ Estimate Sent
→ Customer Review
→ Approved / Changes Requested / Declined
→ Work Order
→ Technical Report
→ Invoice
→ Payment
```

## Customer experience

The Estimate email will include:

- the Estimate PDF attachment;
- a secure **Review Estimate** button;
- provider name;
- Estimate reference;
- total amount;
- validity date when applicable.

The public review page will show:

- provider company name and logo;
- Estimate title or number;
- customer and service location;
- scope;
- items, quantities, prices, taxes, and total;
- validity date;
- public notes and terms;
- PDF download;
- response actions.

Internal notes must never be exposed.

## Customer actions

### Approve Estimate

Collect:

- approver name;
- approver email;
- optional comment;
- explicit confirmation.

Result:

- status becomes `approved`;
- approval date is recorded;
- responder identity is recorded;
- the company is notified;
- **Create Work Order** becomes available.

### Request Changes

Collect:

- responder name;
- responder email;
- required comment describing the requested changes.

Result:

- status becomes `changes_requested`;
- the request appears inside ManosRemotas;
- the company prepares and sends a revised Estimate.

A request for changes is not a rejection.

### Decline Estimate

Collect:

- responder name;
- responder email;
- optional reason and comment.

Result:

- status becomes `rejected`;
- response details remain recorded.

## Internal approval

The existing internal **Approve Estimate** action remains available for approvals received by phone, in person, or through another communication channel.

The system should distinguish:

- customer self-service approval;
- internal approval recorded by staff.

## Security model

The public Estimate must not be accessible only by its UUID.

Use a secure link such as:

```text
/estimate-review/<secure-token>
```

The token must be:

- cryptographically random;
- associated with one Estimate;
- difficult to guess;
- revocable;
- optionally expiring;
- validated by the server.

The public token must never provide access to internal notes, unrelated Estimates, administration, Work Orders, invoices, or employee information.

## Audit requirements

Record for every customer response:

- Estimate ID;
- Estimate revision;
- action;
- responder name and email;
- comment;
- response timestamp;
- previous and resulting status;
- response source;
- token reference;
- user agent when appropriate;
- IP address only when legally and operationally appropriate.

## Internal response section

The Estimate detail page should show:

```text
Customer response

Status: Approved
Responded by: John Smith
Email: john@example.com
Date: Aug 5, 2026
Comment: Approved as proposed
```

## Revision model

A sent Estimate must not be silently overwritten after customer review.

Future revision support should preserve:

```text
Revision 1 — Sent — $50
Revision 2 — Sent — $75
Revision 2 — Approved
```

The system must preserve what the customer received, what changes were requested, which revision was approved, and which revision created the Work Order.

## MVP scope

1. Secure public review token.
2. Public Estimate review page.
3. Public PDF download.
4. Approve action.
5. Request Changes action.
6. Decline action.
7. Responder name and email.
8. Customer comment.
9. Response timestamp and audit record.
10. Estimate status update.
11. Internal customer-response display.
12. Company notification.
13. Enable Work Order creation after approval.

## Deferred features

- full revision history and numbering;
- electronic signatures;
- deposits or payments;
- SMS delivery;
- email delivery tracking;
- customer accounts;
- expiration reminders;
- automatic follow-ups;
- multilingual portal;
- branded customer domains;
- jurisdiction-specific legal templates.

## Product decisions

- Customer self-service approval is the official commercial approval when completed through the secure portal.
- Internal approval remains available for approvals received through another channel.
- The approved Estimate is the commercial source for Work Order creation.
- Requested changes must not be treated as rejection.
- A sent Estimate must not be modified in a way that destroys the version reviewed by the customer.

## Feature name

**Customer Estimate Response Portal**

MVP milestone:

**Customer Estimate Response Portal MVP**
