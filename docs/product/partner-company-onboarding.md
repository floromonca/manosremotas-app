# Partner Company Onboarding

Status: Product direction — not implemented yet

## Objective

Provide ManosRemotas companies with a controlled way to establish relationships with external partner or subcontractor companies.

Example:

- Empresa3 = contracting/provider company
- Cytelsat = subcontractor/partner company
- Oldoak = Empresa3's customer

The purpose is to allow Empresa3 to connect Cytelsat once and later assign Child Work Orders to Cytelsat without creating companies or commercial relationships from inside individual Work Orders.

---

## Core product rule

Partner/subcontractor companies must be created or connected from one central location.

Proposed location:

Settings → Partners

A Work Order must NOT create a new partner company.

The Work Order workflow only consumes partner relationships that already exist and are active.

Example:

Empresa3
→ Settings
→ Partners
→ Cytelsat becomes an active connected company
→ Work Order
→ Create Child Work Order
→ Select Cytelsat

---

## Company independence

Every company in ManosRemotas remains an independent organization.

Empresa3 must never become an owner, admin, or member of Cytelsat simply because Empresa3 invited or works with Cytelsat.

Expected ownership model:

Empresa3
- Own company
- Own company_members
- Own customers
- Own estimates
- Own Work Orders
- Own invoices

Cytelsat
- Own company
- Own company_members
- Own operational workspace
- Own technicians
- Own pricing/cost information

The relationship between the organizations is represented through `company_relationships`, not through shared company membership.

Example:

company_id = Empresa3
related_company_id = Cytelsat
relationship_type = subcontractor
status = active

---

## Add Partner flow

Settings → Partners should contain one action:

Add Partner

The flow supports two cases.

### Case A — Company already uses ManosRemotas

Empresa3 identifies an existing ManosRemotas company.

Empresa3 sends a connection request.

Relationship starts as:

pending

Cytelsat accepts the request.

Relationship becomes:

active

No new company is created and no company memberships are changed.

---

### Case B — Company does not use ManosRemotas

Empresa3 enters basic information such as:

- Company name
- Primary contact name
- Contact email
- Optional phone
- Relationship type

ManosRemotas sends a company invitation.

The invitation must NOT use the normal Team invitation flow because Team invitations add users to the inviting company's `company_members`.

The invited person creates or accesses their account and claims/creates the Cytelsat company.

That user becomes the owner of Cytelsat.

After activation:

Empresa3 → Cytelsat relationship becomes active.

Only then can Cytelsat receive Child Work Orders.

---

## Work Order behavior

The Work Order is not responsible for partner onboarding.

The existing Child Work Order selector should continue to show only active connected companies with relationship type:

- partner
- subcontractor

If no eligible company exists, the Work Order should guide the user toward:

Settings → Partners

but should not create the company there.

---

## Child Work Order model

The current Child Work Order architecture remains valid.

Parent Work Order:
- belongs to Empresa3
- represents Empresa3's commercial relationship with its customer
- contains Empresa3's customer-facing prices

Child Work Order:
- belongs to Cytelsat
- represents operational work delegated to Cytelsat
- copies scope, quantities, UOM, customer/service information as appropriate
- does NOT copy Empresa3's commercial pricing
- creates independent Work Order items
- starts partner pricing independently

Current child items intentionally start with:

unit_price = 0
pending_pricing = true
pricing_status = pending_pricing

This separation protects Empresa3's commercial information.

---

## Example commercial flow

Oldoak
→ Customer Request to Empresa3
→ Empresa3 Estimate
→ Oldoak approves Estimate
→ Empresa3 creates Parent Work Order
→ Empresa3 selects active subcontractor Cytelsat
→ Child Work Order is created inside Cytelsat
→ Cytelsat manages its own execution and pricing
→ Cytelsat completes the work
→ Empresa3 reviews/approves subcontracted work
→ Empresa3 closes its Parent Work Order when all required work is complete
→ Empresa3 invoices Oldoak using Empresa3's commercial values

Empresa3's selling price and Cytelsat's subcontractor cost are separate financial domains.

---

## Partner Access / future subscription model

A newly invited subcontractor such as Cytelsat should not necessarily be required to purchase a full ManosRemotas subscription before receiving work.

Future product direction:

Cytelsat may receive limited Partner Access because a paying ManosRemotas company has connected it.

Partner Access should be treated as an entitlement, not as ownership of Cytelsat's subscription by Empresa3.

Empresa3 pays for its own ManosRemotas plan and that plan may include access to a defined number of external partners/subcontractors or partner activity.

Cytelsat remains independent.

Potential Partner Access capabilities:

- Receive partner/Child Work Orders
- Manage partner work
- Manage technicians required for received work
- My Day / execution
- Photos
- Technical Reports
- Complete assigned work

Partner Access should not automatically provide the complete commercial product.

Potential features requiring Cytelsat's own paid ManosRemotas plan:

- Own Customer Requests
- Own Estimates
- Own customer-facing Work Orders
- Own Invoices
- Own commercial customer management
- Assign work to its own subcontractors
- Other paid business modules

If Cytelsat later purchases its own ManosRemotas plan, it keeps all existing company data and partner relationships while gaining its own commercial capabilities.

---

## Multi-provider principle

Cytelsat may eventually receive work from multiple ManosRemotas companies.

Example:

Empresa3 → Cytelsat
ABC Electric → Cytelsat
XYZ Telecom → Cytelsat

Therefore no provider company owns Cytelsat's account.

Each provider pays for its own plan/partner capability.

Cytelsat may operate under Partner Access until it chooses to purchase its own plan.

---

## Important architectural issue to resolve before implementation

ManosRemotas currently contains both:

1. Child Work Orders
2. Partner Assignments

Before extending partner onboarding, define the final relationship between these two mechanisms so they do not become competing execution engines.

Potential direction:

- Partner Assignment = relationship/delegation and approval lifecycle between companies.
- Child Work Order = actual operational Work Order owned and executed by the subcontractor company.

This is a product direction only and must be validated against the existing implementation before changing the schema or workflow.

---

## Security requirements

Partner functionality must maintain strict company isolation.

Empresa3 must not automatically gain access to:

- Cytelsat's unrelated customers
- Cytelsat's unrelated Work Orders
- Cytelsat's other provider relationships
- Cytelsat's internal financial information
- Cytelsat's company membership administration

Cytelsat must not gain access to:

- Empresa3's customer Estimate
- Empresa3's customer Invoice
- Empresa3's selling prices
- Empresa3's margins
- Empresa3's unrelated Work Orders
- Empresa3's internal company information

Access restrictions must be enforced in backend authorization/RLS/RPC logic, not only by hiding UI controls.

---

## Implementation sequencing

Do not implement all partner capabilities at once.

Recommended future sequence:

1. Build Settings → Partners.
2. Implement connection/invitation lifecycle.
3. Activate `company_relationships` safely.
4. Connect active Partners to the existing Child Work Order selector.
5. Define and consolidate Child Work Order vs Partner Assignment responsibilities.
6. Validate end-to-end authorization and company isolation.
7. Add Partner Access entitlements.
8. Add plan limits and billing rules.
9. Add upgrade path for partner companies that want their own full ManosRemotas subscription.

