# Partner Assignment Visibility Review v1

## Purpose

This review confirms that the Partner Assignment workflow exposes only operational information to partner companies and does not expose commercial or internal provider data.

## Reviewed areas

Reviewed partner-facing areas:

- app/(app)/work-orders/partner-assigned
- app/(app)/work-orders/partner-assigned/[partnerAssignmentId]
- lib/supabase/partnerWorkOrders.ts
- supabase/sql/2026-06-12_get_partner_visible_work_orders.sql
- supabase/sql/2026-06-12_update_partner_visible_work_orders_for_approved.sql

## Search terms reviewed

The following terms were searched in partner-facing code and partner RPCs:

- invoice
- price
- pricing
- amount
- total
- payment
- payroll
- margin
- cost
- rate

## Findings

No commercial data fields were found in the partner-facing data helpers or partner visible RPC output.

Search matches in partner-facing UI were either:

- CSS style terms such as margin, marginBottom, and marginTop.
- Informational copy explaining that partner users do not see prices, invoices, margins, or billing information.

Search matches in SQL files were comments documenting that partner RPCs must not expose:

- prices
- invoices
- margins
- payroll
- billing data

## Confirmed visibility rule

Partner companies can see operational assignment information only:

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

Partner companies must not see:

- Prices.
- Invoices.
- Invoice items.
- Margins.
- Payments.
- Payroll.
- Provider commercial configuration.
- Customer billing data.
- Internal provider billing notes.

## Conclusion

Partner Assignment visibility is aligned with the intended commercial privacy model.

The current implementation keeps provider-owned commercial information separate from partner operational execution.
