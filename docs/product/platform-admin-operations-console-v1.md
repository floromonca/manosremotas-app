# Platform Admin Operations Console v1

## Status

Future product direction.

This document defines the intended direction for a more capable ManosRemotas platform administration console.

It is not part of the current implementation scope.

## Problem

The current platform superuser capability is sufficient for development, testing, and early customer support.

However, it will not scale well when ManosRemotas manages tens, hundreds, or thousands of companies.

Example support case:

A customer calls ManosRemotas because they forgot which email address they use to access their company.

Today, resolving this may require database queries or manual investigation.

A mature platform should allow an authorized ManosRemotas platform operator to locate the company and identify its owners/admins directly from a controlled administrative interface.

## Core principle

Platform administration and company membership are separate concepts.

A ManosRemotas platform administrator must not need to become a normal member of a customer's company in order to provide support.

Therefore:

- Platform administrators must not appear in the customer Team page.
- Platform administrators must not consume company seats.
- Platform administrators must not be represented as normal `company_members` solely for support access.
- Platform-level access must remain distinguishable from company-level owner/admin access.
- Platform actions must be auditable.

## Proposed navigation

Future platform workspace:

Platform
- Companies
- Users
- Support
- Audit Log
- Platform Settings

The first priority should be `Platform → Companies`.

## Companies directory

The platform should provide a searchable company directory.

Useful search fields may include:

- Company name
- Company ID
- Owner email
- Admin email
- Member email
- Company status
- Subscription status
- Plan
- Trial status

Example:

Platform → Companies → Empresa3

The operator should be able to find Empresa3 without knowing its internal UUID.

## Company detail

A company detail page should provide platform-safe administrative information such as:

### Company

- Company name
- Company ID
- Created date
- Active/inactive status
- Subscription status
- Plan
- Trial expiration
- Timezone
- Currency

### Access

- Owner(s)
- Admin(s)
- Member emails
- Member roles
- Active/inactive member state

This would support cases such as:

> "I forgot which email I use for ManosRemotas."

The platform operator could locate the company and identify the account associated with it.

## Company lifecycle controls

Future authorized platform actions may include:

- Activate company
- Deactivate company
- Suspend company
- Restore company
- Change subscription or plan where appropriate
- Extend trial when authorized

Sensitive actions should require confirmation.

Some actions should also require an administrative reason.

Example:

Reason:
Customer requested temporary account suspension.

## Company member support

The platform console may provide controlled support actions such as:

- View owners and admins
- Identify account email
- Reactivate a disabled member
- Review member status
- Assist with owner/admin access recovery
- Assign or replace a company administrator when properly authorized

These actions must respect security boundaries and should not silently change ownership or permissions.

High-impact membership changes should be logged.

## Enter company / support access

The existing ability for a platform superuser to enter a company workspace remains useful.

Future behavior should make this explicit as platform support access.

Example:

Platform → Companies → Empresa3 → Enter company

Important rules:

- The platform operator does not become a company member.
- The operator does not appear in Team.
- The operator does not consume a seat.
- The UI should make clear that the operator is currently using platform access.
- Entering a company should be auditable.

## Audit log

Platform administration should eventually include an audit trail.

Possible events:

- Platform operator entered company
- Company activated
- Company deactivated
- Trial extended
- Plan changed
- Member reactivated
- Admin changed
- Owner access support performed

Useful fields:

- Timestamp
- Platform operator
- Company
- Action
- Target
- Previous value
- New value
- Reason

## Security model

Platform administration should use a platform-level authorization model separate from normal company roles.

Company roles remain:

- owner
- admin
- tech
- viewer
- other supported company roles

Platform access must not be implemented by inserting the platform administrator into every company's `company_members` table.

The existing platform superuser architecture should remain the foundation for this separation.

## Support workflow example

Customer calls support:

> "I cannot remember which email address I used for my company."

Future workflow:

1. Platform operator opens `Platform → Companies`.
2. Searches for the company name.
3. Opens the company.
4. Reviews Owners / Admins.
5. Identifies the appropriate login email.
6. Provides account-access guidance without changing company membership unnecessarily.
7. Any sensitive administrative action is logged.

## Scalability goal

The console should remain usable when ManosRemotas has:

- 10 companies
- 100 companies
- 1,000+ companies

This means support operations should not depend on:

- manual SQL queries
- remembering company UUIDs
- manually inspecting Supabase
- adding platform users to customer Teams

## Possible later capabilities

Not required for the first version:

- Usage metrics
- Storage consumption
- Work Order counts
- Invoice counts
- Recent activity
- Feature flags
- Billing diagnostics
- Subscription history
- Failed email diagnostics
- Support notes
- Account health indicators
- Security events
- Company relationship administration
- Partner / connected company administration

## Relationship to Partner administration

The future Platform Admin console may also help inspect company-to-company relationships.

However, normal partner/connected-company management should ultimately belong to the participating companies where appropriate.

Platform administration should be reserved for support, diagnosis, governance, and exceptional intervention.

## Product decision

Do not expand the current superuser implementation opportunistically inside normal company screens.

When this capability is prioritized, build it deliberately as a dedicated Platform Admin Operations Console.

The platform layer must remain separate from customer company membership and normal Team management.
