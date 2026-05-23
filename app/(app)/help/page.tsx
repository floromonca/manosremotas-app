"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

type HelpCategory =
    | "Getting started"
    | "Team"
    | "Operations"
    | "Photo evidence"
    | "Billing";

type QuickLink = {
    label: string;
    href: string;
};

type HelpSection = {
    title: string;
    body: string[];
};

type HelpGuide = {
    id: string;
    title: string;
    category: HelpCategory;
    description: string;
    quickLinks: QuickLink[];
    keywords: string[];
    sections: HelpSection[];
};

const guides: HelpGuide[] = [
    {
        id: "company-profile",
        title: "Set up your company profile",
        category: "Getting started",
        description:
            "Add your company details, address, logo, currency, timezone, and default payment terms before creating invoices and work orders.",
        quickLinks: [{ label: "Open Company Settings", href: "/settings/company" }],
        keywords: [
            "company",
            "profile",
            "logo",
            "address",
            "currency",
            "timezone",
            "payment terms",
            "settings",
            "business information",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "Your company profile controls the basic business information used across ManosRemotas.",
                    "This information may appear on invoices, reports, customer-facing documents, work orders, and company settings. Before creating invoices or sending documents to customers, review your company profile and make sure the information is accurate.",
                ],
            },
            {
                title: "Steps",
                body: [
                    "1. Go to Settings.",
                    "2. Open Company.",
                    "3. Review your current plan under Plan & Subscription.",
                    "4. In Company Information, upload or replace your company logo if needed.",
                    "5. Enter or update your company name.",
                    "6. Enter your business email and phone number.",
                    "7. Add your website if available.",
                    "8. Add your tax registration number if your business uses one.",
                    "9. In Address, enter your business address, city, state or province, postal code, and country.",
                    "10. In Regional Settings, confirm your currency.",
                    "11. Select the correct timezone.",
                    "12. Set your default payment terms in days.",
                    "13. Click Save Changes to apply your company settings.",
                ],
            },
            {
                title: "Tips and notes",
                body: [
                    "Tip: Review your company profile before sending your first invoice. This helps make sure your logo, address, tax information, and payment terms appear correctly.",
                    "Note: Only owners and admins can access and update company profile settings.",
                    "Default payment terms are used to calculate invoice due dates. For example, if payment terms are set to 30 days, invoices will normally be due 30 days after the invoice date.",
                ],
            },
        ],
    },
    {
        id: "billing-tax-settings",
        title: "Configure billing and tax settings",
        category: "Getting started",
        description:
            "Set up your invoice defaults, payment terms, notes, footer message, and tax configuration before sending invoices to customers.",
        quickLinks: [
            { label: "Open Billing Settings", href: "/settings/billing" },
            { label: "Open Tax Settings", href: "/settings/taxes" },
        ],
        keywords: [
            "billing",
            "tax",
            "taxes",
            "hst",
            "gst",
            "sales tax",
            "invoice notes",
            "footer",
            "payment terms",
            "due date",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "Billing and tax settings help ManosRemotas create invoices with the correct payment information, tax rules, notes, and customer-facing details.",
                    "Before sending your first invoice, review these settings to make sure your invoices are accurate and professional.",
                ],
            },
            {
                title: "Steps",
                body: [
                    "1. Go to Settings.",
                    "2. Open Billing.",
                    "3. Review your default payment terms.",
                    "4. Add or update invoice notes if you want a standard message to appear on invoices.",
                    "5. Add or update the invoice footer if needed.",
                    "6. Save your billing settings.",
                    "7. Go to Settings.",
                    "8. Open Taxes.",
                    "9. Review your default tax configuration.",
                    "10. Confirm the tax name, tax rate, and whether tax should apply to invoice items by default.",
                    "11. Save your tax settings.",
                ],
            },
            {
                title: "Tips and notes",
                body: [
                    "Tip: Review your billing and tax settings before sending your first invoice, especially if your company charges HST, GST, sales tax, or another local tax.",
                    "Note: Only owners and admins should update billing and tax settings.",
                    "Tax rules may vary depending on your country, province, state, or business type. If you are not sure which tax rate to use, confirm it with your accountant or tax advisor.",
                    "Payment terms are used to calculate invoice due dates. For example, if your payment terms are set to 30 days, invoices will normally be due 30 days after the invoice date.",
                ],
            },
        ],
    },
    {
        id: "service-items",
        title: "Create or import your service items",
        category: "Getting started",
        description:
            "Create reusable service items or import them from a CSV file so work orders can be created faster and pricing stays consistent.",
        quickLinks: [{ label: "Open Services", href: "/settings/services" }],
        keywords: [
            "services",
            "price book",
            "items",
            "csv",
            "import",
            "unit",
            "price",
            "taxable",
            "catalog",
            "service items",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "Service items help your company save common work, materials, labor, or service lines that can be reused when creating Work Orders.",
                    "Instead of typing the same services again and again, you can create them once in the Services / Price Book and then select them later from a Work Order.",
                    "You can add service items in two ways: create one service manually or import multiple services from a CSV file.",
                ],
            },
            {
                title: "Create a service manually",
                body: [
                    "1. Go to Settings.",
                    "2. Open Services.",
                    "3. Click + Add Service.",
                    "4. Enter the service name.",
                    "5. Enter the unit, such as each, hour, ft, sqft, or unit.",
                    "6. Enter the price if available.",
                    "7. Select whether the service is taxable.",
                    "8. Add an optional description for internal reference.",
                    "9. Click Create Service.",
                ],
            },
            {
                title: "Import services from CSV",
                body: [
                    "1. Go to Settings.",
                    "2. Open Services.",
                    "3. Click Import CSV.",
                    "4. Download the template if needed.",
                    "5. Prepare your file using the required columns: service_name, unit, unit_price, taxable, description.",
                    "6. Make sure service_name and unit are filled in.",
                    "7. Use yes or no in the taxable column.",
                    "8. Leave unit_price blank if the price is not available yet.",
                    "9. Continue to upload the file.",
                    "10. Review the import preview.",
                    "11. Fix any errors if needed.",
                    "12. Complete the import.",
                ],
            },
            {
                title: "Tips and notes",
                body: [
                    "Tip: Use short and clear service names. This makes it easier to find services when creating Work Order items.",
                    "Note: Only owners and admins should create, edit, deactivate, or import service items.",
                    "Technicians should not control service pricing. Prices are managed by authorized office or admin users.",
                    "If a service price is not known yet, you can leave the price blank and complete it later before invoicing.",
                    "Required CSV columns: service_name, unit, unit_price, taxable, description.",
                ],
            },
        ],
    },
    {
        id: "invite-technician",
        title: "Invite a technician",
        category: "Team",
        description:
            "Invite technicians or admins to your company so they can access ManosRemotas with the correct role.",
        quickLinks: [{ label: "Open Team Settings", href: "/settings/team" }],
        keywords: [
            "team",
            "technician",
            "invite",
            "pending invites",
            "role",
            "admin",
            "owner",
            "tech",
            "reset password",
            "access",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "Team settings allow owners and admins to invite members to the company and manage their access.",
                    "Each invited member must use the same email address from the invitation when creating or accessing their account. This helps ManosRemotas link the user to the correct company and role.",
                ],
            },
            {
                title: "Create a new invite",
                body: [
                    "1. Go to Settings.",
                    "2. Open Team.",
                    "3. Click + Invite member.",
                    "4. Enter the member’s email address.",
                    "5. Select the correct role.",
                    "6. Choose tech for technicians who work in the field.",
                    "7. Choose admin only for users who should help manage the company.",
                    "8. Click Create invite.",
                    "After the invite is created, the member is not fully active until they register or log in using the same email address.",
                ],
            },
            {
                title: "Pending Invites",
                body: [
                    "Pending Invites shows invitations that have been created but have not been accepted yet.",
                    "Use this section to confirm whether an invitation was created successfully and to review which users are still pending.",
                    "A pending invite usually means the invited person has not completed access yet, or has not registered or logged in using the invited email address.",
                    "Review the invited email, role, status, and created date.",
                    "If the person has not joined yet, confirm that they are using the same email address from the invitation.",
                    "If the user already has an account or cannot access the app, send access instructions or use password reset if available.",
                ],
            },
            {
                title: "Role explanation",
                body: [
                    "Owner: Full access to company settings, team, billing, work orders, invoices, and administration.",
                    "Admin: Administrative access to help manage operations, customers, work orders, invoices, settings, and team members.",
                    "Tech: Field access for technicians. Technicians use My Day and Work Orders to manage assigned work, shifts, status updates, notes, and photo evidence.",
                ],
            },
            {
                title: "Tips and notes",
                body: [
                    "Tip: Double-check the email address before creating the invite. The invited member must use that same email to connect correctly to your company.",
                    "Note: Only owners and admins should invite new members or change team access.",
                    "Technicians should usually be invited with the tech role. This gives them access to the field workflow without giving them administrative permissions.",
                    "Important: The invited member must use the same email address shown in Pending Invites. If they use a different email, ManosRemotas may not link them to the correct company.",
                ],
            },
        ],
    },
    {
        id: "first-customer",
        title: "Create your first customer",
        category: "Operations",
        description:
            "Add your customer information and location so work orders, invoices, payments, and job history stay connected.",
        quickLinks: [{ label: "Open Customers", href: "/customers" }],
        keywords: [
            "customer",
            "customers",
            "location",
            "address",
            "service address",
            "billing address",
            "phone",
            "email",
            "notes",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "Customers are the foundation of your workflow in ManosRemotas.",
                    "Before creating a Work Order or sending an invoice, create the customer profile so the job history, contact information, locations, invoices, and payments stay organized in one place.",
                ],
            },
            {
                title: "Steps",
                body: [
                    "1. Go to Customers.",
                    "2. Click Add Customer.",
                    "3. Enter the customer name.",
                    "4. Add the customer email if available.",
                    "5. Add the customer phone number if available.",
                    "6. Add the customer location or service address.",
                    "7. Add the billing address if it is different from the service location.",
                    "8. Add any useful notes for your team.",
                    "9. Save the customer.",
                ],
            },
            {
                title: "Tips and notes",
                body: [
                    "Tip: Add a clear customer location before creating the first Work Order. This helps your team know where the work needs to be done.",
                    "Note: Owners and admins can create and manage customers.",
                    "A customer should be created before creating a Work Order or invoice whenever possible. This keeps the customer history organized.",
                    "If a customer already exists, open the existing customer profile instead of creating a duplicate.",
                    "If the same customer has multiple service locations, make sure the correct location is selected when creating the Work Order.",
                ],
            },
        ],
    },
    {
        id: "first-work-order",
        title: "Create your first Work Order",
        category: "Operations",
        description:
            "Create a new job request and connect it to the right customer, location, priority, and scheduled date.",
        quickLinks: [{ label: "Open Work Orders", href: "/work-orders" }],
        keywords: [
            "work order",
            "work orders",
            "new job",
            "job type",
            "description",
            "priority",
            "scheduled",
            "customer",
            "location",
            "create",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "Work Orders are the main operational workflow in ManosRemotas.",
                    "A Work Order helps your company organize what needs to be done, where the work will happen, when it is scheduled, and which customer it belongs to.",
                    "Before creating a Work Order, make sure the customer and location already exist. This helps keep the job connected to the correct customer history, invoices, payments, and service address.",
                ],
            },
            {
                title: "Create a new Work Order",
                body: [
                    "1. Go to Work Orders.",
                    "2. Click New Work Order.",
                    "3. Enter the job type.",
                    "4. Add a clear description of the work that needs to be done.",
                    "5. Select the priority.",
                    "6. Choose the scheduled date if the job already has a planned date.",
                    "7. Select the customer.",
                    "8. Select the correct customer location.",
                    "9. Click Create Work Order.",
                ],
            },
            {
                title: "Field explanation",
                body: [
                    "Job type: A short name for the work being requested, such as Electrical troubleshooting, Gate repair, Cleaning service, or Installation.",
                    "Description: More details about what needs to be done, including customer requests, symptoms, scope, or special instructions.",
                    "Priority: Helps the team understand how urgent the job is.",
                    "Scheduled for: The planned date for the work.",
                    "Customer: The person, company, or organization requesting the work.",
                    "Location: The service address where the work will be performed.",
                ],
            },
            {
                title: "Tips and notes",
                body: [
                    "Tip: Use a clear job type and description. This helps the technician understand the work before going on site.",
                    "Note: A Work Order should be connected to the correct customer and location before work begins.",
                    "If the customer does not exist yet, use the + Create option beside the Customer field or create the customer from the Customers section first.",
                    "If the customer has multiple locations, make sure you select the correct service location for the job.",
                    "Technicians may see assigned Work Orders, but owners and admins are responsible for creating and assigning Work Orders.",
                ],
            },
        ],
    },
    {
        id: "manage-work-order",
        title: "Manage and complete a Work Order",
        category: "Operations",
        description:
            "Use the Work Order detail page to manage the job from assignment to completion, including technician assignment, items, status, notes, photo evidence, and invoicing preparation.",
        quickLinks: [{ label: "Open Work Orders", href: "/work-orders" }],
        keywords: [
            "manage",
            "complete",
            "work order",
            "assign",
            "technician",
            "items",
            "status",
            "notes",
            "site report",
            "resolved",
            "closed",
            "invoice",
            "pricing",
        ],
        sections: [
            {
                title: "Open and review the Work Order",
                body: [
                    "1. Go to Work Orders.",
                    "2. Find the Work Order in the list.",
                    "3. Click Open.",
                    "4. Review the customer, location, job type, description, priority, and scheduled date.",
                    "5. Confirm that the Work Order is connected to the correct customer and service location.",
                    "Tip: Review the Work Order before assigning it to a technician. This helps avoid sending incomplete or incorrect job information to the field.",
                ],
            },
            {
                title: "Assign a technician",
                body: [
                    "1. Open the Work Order.",
                    "2. Find the assigned technician section.",
                    "3. Select the technician responsible for the job.",
                    "4. Save or confirm the assignment.",
                    "Once assigned, the technician can access the Work Order based on their role and permissions.",
                    "Important: Only owners and admins should assign or reassign technicians.",
                ],
            },
            {
                title: "Add work items or services",
                body: [
                    "1. Open the Work Order.",
                    "2. Go to the Items section.",
                    "3. Click + Add item.",
                    "4. Select a service from the catalog or enter a custom item.",
                    "5. Add the planned quantity.",
                    "6. Confirm the unit, price, and taxable setting if you have permission to manage pricing.",
                    "7. Save the item.",
                    "Work items help define what will be performed, billed, or reviewed before invoicing.",
                    "Important: Technicians should not control pricing. Prices and taxable settings should be managed by owners, admins, or authorized office users.",
                ],
            },
            {
                title: "Update the Work Order status",
                body: [
                    "1. Open the Work Order.",
                    "2. Review the current status.",
                    "3. Update the status as the job progresses.",
                    "4. Use In Progress when the job is being worked on.",
                    "5. Use Resolved when the work is completed and ready for review or invoicing.",
                    "6. Use Closed when the job is fully completed.",
                    "New: The Work Order has been created but work has not started yet.",
                    "In Progress: The job is currently being worked on.",
                    "Resolved: The work has been completed and is ready for review or invoicing.",
                    "Closed: The job is fully completed.",
                    "Cancelled: The job will not be completed.",
                ],
            },
            {
                title: "Add notes or site report",
                body: [
                    "Use notes or site report information to document what happened during the job.",
                    "You can record important details such as work completed, issues found on site, customer comments, special instructions, recommendations, and follow-up work needed.",
                    "Tip: Clear notes help the office understand what happened on site and can support invoicing or customer communication.",
                ],
            },
            {
                title: "Review photo evidence",
                body: [
                    "Photo evidence helps document the condition of the job before, during, and after the work.",
                    "When reviewing a Work Order, check whether photos have been added in the correct categories: Before, During, and After.",
                    "Photos can help reduce confusion, support invoices, and provide a better record of completed work.",
                    "For best results, add at least one Before photo and one After photo when the job allows it.",
                ],
            },
            {
                title: "Prepare the Work Order for invoicing",
                body: [
                    "Before creating an invoice, review the Work Order carefully.",
                    "Check customer and location, work items, quantities, pricing, taxable settings, notes, photo evidence if required, and Work Order status.",
                    "When everything is correct, the Work Order can be used to create or update an invoice.",
                    "Tip: Review pricing and quantities before invoicing. This helps prevent billing errors and customer confusion.",
                ],
            },
            {
                title: "Role notes",
                body: [
                    "Owners and admins can manage assignment, pricing, items, invoicing, and administrative details.",
                    "Technicians can use Work Orders to view assigned work, update job progress, add notes, and upload photo evidence based on their permissions.",
                    "Some billing information may become read-only after an invoice is sent or paid. This helps protect billing accuracy and prevents changes that could affect invoices already shared with the customer.",
                ],
            },
        ],
    },
    {
        id: "photo-evidence",
        title: "Add photo evidence to a Work Order",
        category: "Photo evidence",
        description:
            "Upload Before, During, and After photos to document the job and keep a clear visual record of the work performed.",
        quickLinks: [{ label: "Open Work Orders", href: "/work-orders" }],
        keywords: [
            "photo",
            "photos",
            "evidence",
            "before",
            "during",
            "after",
            "upload",
            "mobile",
            "camera",
            "technician",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "Photo evidence helps your team document what happened on site.",
                    "Photos can show the condition of the job before work starts, progress during the work, and the final result after the job is completed.",
                    "This helps reduce confusion, supports invoices, improves communication with the customer, and creates a better job history inside the Work Order.",
                ],
            },
            {
                title: "Add a photo",
                body: [
                    "1. Go to Work Orders.",
                    "2. Open the Work Order you want to update.",
                    "3. Review the customer, location, and job description to make sure you are adding photos to the correct job.",
                    "4. Find the Photo Evidence section.",
                    "5. Choose the correct photo category.",
                    "6. Upload a photo from your device or take a new photo if you are using a mobile phone.",
                    "7. Add a short note if needed.",
                    "8. Save the photo.",
                ],
            },
            {
                title: "Choose the right photo category",
                body: [
                    "Before: Use this category to show the condition before work starts.",
                    "During: Use this category to show progress, issues found, or work in progress.",
                    "After: Use this category to show the completed work or final condition.",
                    "For most jobs, try to add at least one Before photo and one After photo.",
                ],
            },
            {
                title: "Photo notes and mobile uploads",
                body: [
                    "Photo notes can help explain what the photo shows, such as damage found, customer concern, area completed, part replaced, safety issue, or follow-up needed.",
                    "Technicians can add photo evidence directly from a mobile phone while working on site.",
                    "A stable internet connection is recommended when uploading photos. If the connection is weak, the technician may need to take the photo with the phone camera first and upload it later.",
                ],
            },
            {
                title: "Important notes",
                body: [
                    "Owners, admins, and technicians may add photo evidence based on their permissions.",
                    "Photo limits may depend on your company plan.",
                    "Photos should be related to the job and should not include unnecessary personal or sensitive information.",
                    "Photo evidence helps support job records, invoices, work reports, and customer communication.",
                ],
            },
        ],
    },
    {
        id: "invoice-from-work-order",
        title: "Create an invoice from a Work Order",
        category: "Billing",
        description:
            "Create an invoice from a single Work Order after the job details, items, quantities, and pricing have been reviewed.",
        quickLinks: [
            { label: "Open Work Orders", href: "/work-orders" },
            { label: "Open Invoices", href: "/invoices" },
        ],
        keywords: [
            "invoice",
            "invoices",
            "work order",
            "billing",
            "line items",
            "html",
            "pdf",
            "send",
            "resend",
            "draft",
            "sent",
            "paid",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "In ManosRemotas, an invoice can be created from a Work Order when the job is ready to bill.",
                    "Before creating the invoice, review the Work Order carefully. Make sure the customer, location, work items, quantities, prices, taxes, notes, and status are correct.",
                    "This helps prevent billing mistakes and keeps the invoice connected to the original Work Order.",
                ],
            },
            {
                title: "Review the Work Order before invoicing",
                body: [
                    "1. Go to Work Orders.",
                    "2. Open the Work Order you want to invoice.",
                    "3. Review the customer and location.",
                    "4. Review the Work Order status.",
                    "5. Review the items and services.",
                    "6. Confirm quantities, prices, taxable settings, and totals.",
                    "7. Review notes and photo evidence if needed.",
                    "Tip: Always review the Work Order before creating the invoice. Once an invoice is sent or paid, some billing information may become read-only.",
                ],
            },
            {
                title: "Create or open the invoice",
                body: [
                    "1. Open the Work Order.",
                    "2. Click Open Invoice or create the invoice from the Work Order when available.",
                    "3. ManosRemotas will create or open the invoice connected to that Work Order.",
                    "4. Review the invoice detail page.",
                    "Each standard invoice created from a Work Order is connected to that specific Work Order.",
                ],
            },
            {
                title: "Review, preview, and send",
                body: [
                    "On the invoice detail page, review the invoice number, customer, invoice date, due date, status, billing email, total, paid amount, balance, and financial breakdown.",
                    "Review invoice line items, including description, quantity, unit price, taxable setting, tax amount, line total, and invoice total.",
                    "Use View HTML to preview the invoice in the browser.",
                    "Use Download PDF to download a PDF copy of the invoice.",
                    "Click Send Invoice when the invoice is ready to email to the customer.",
                    "After an invoice is sent, use Resend Invoice if you need to send it again.",
                ],
            },
            {
                title: "Invoice statuses",
                body: [
                    "Draft: The invoice has been created but not sent yet.",
                    "Sent: The invoice has been sent to the customer.",
                    "Paid: The invoice has been fully paid.",
                    "Partially paid: A payment has been recorded, but there is still a remaining balance.",
                    "Only owners, admins, or authorized office users should create, review, and send invoices.",
                    "Technicians should not control invoice pricing or customer billing.",
                ],
            },
        ],
    },
    {
        id: "period-billing",
        title: "Create a consolidated invoice by period",
        category: "Billing",
        description:
            "Create one invoice for a customer by combining multiple completed Work Orders within a selected billing period.",
        quickLinks: [{ label: "Open Customers", href: "/customers" }],
        keywords: [
            "period billing",
            "consolidated invoice",
            "customer",
            "billing period",
            "preview work orders",
            "multiple work orders",
            "monthly invoice",
            "weekly invoice",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "Period billing allows you to create a consolidated invoice for one customer by selecting a date range and combining multiple completed Work Orders into a single invoice.",
                    "This is useful when a customer has several jobs during the same week, month, or billing cycle and prefers to receive one invoice instead of separate invoices for each Work Order.",
                ],
            },
            {
                title: "Start period billing",
                body: [
                    "1. Go to Customers.",
                    "2. Search for the customer you want to bill.",
                    "3. Open the customer profile.",
                    "4. Review the customer information and billing details.",
                    "5. Find the Period Billing section.",
                    "6. Select the start date.",
                    "7. Select the end date.",
                    "8. Click Preview Work Orders.",
                    "The selected date range controls which Work Orders can be included in the consolidated invoice.",
                ],
            },
            {
                title: "Review eligible Work Orders",
                body: [
                    "After clicking Preview Work Orders, review the Work Orders found for that customer and date range.",
                    "Check Work Order number, job title or description, service location, completion status, items and totals, and whether the Work Order should be included in the invoice.",
                    "Review the list carefully before generating the invoice. A consolidated invoice may include several jobs, so it is important to confirm the correct Work Orders are selected.",
                ],
            },
            {
                title: "Generate and review the consolidated invoice",
                body: [
                    "1. Select the Work Orders that should be included.",
                    "2. Confirm the billing period.",
                    "3. Review the expected invoice total.",
                    "4. Click Generate Invoice or Create Consolidated Invoice.",
                    "5. ManosRemotas creates one invoice connected to the selected Work Orders.",
                    "After the invoice is created, review customer, billing period, invoice date, due date, billing email, included Work Orders, invoice line items, subtotal, tax, total, and balance.",
                ],
            },
            {
                title: "Important notes",
                body: [
                    "Only owners, admins, or authorized office users should create and send consolidated invoices.",
                    "Technicians should not control customer billing or invoice generation.",
                    "Consolidated invoices should only include Work Orders that belong to the same customer.",
                    "Review all selected Work Orders before generating the invoice to avoid billing the wrong jobs.",
                    "If a Work Order was already invoiced separately, review it carefully before including it in a consolidated invoice.",
                ],
            },
        ],
    },
    {
        id: "record-payment",
        title: "Record a payment",
        category: "Billing",
        description:
            "Record customer payments so invoice balances, payment history, and invoice status stay accurate.",
        quickLinks: [{ label: "Open Invoices", href: "/invoices" }],
        keywords: [
            "payment",
            "payments",
            "record payment",
            "paid",
            "partially paid",
            "balance",
            "payment history",
            "invoice",
            "cash",
            "etransfer",
            "cheque",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "When a customer pays an invoice, you should record the payment in ManosRemotas.",
                    "Recording payments helps your company track how much has been paid, how much is still outstanding, and whether the invoice is fully paid or partially paid.",
                    "Payments are connected to the invoice and help keep customer billing history organized.",
                ],
            },
            {
                title: "Record the payment",
                body: [
                    "1. Go to Invoices.",
                    "2. Find the invoice you want to update.",
                    "3. Open the invoice detail page.",
                    "4. Review the customer, invoice number, total, paid amount, and balance.",
                    "5. Click Record Payment.",
                    "6. Enter the payment amount.",
                    "7. Select the payment date.",
                    "8. Choose the payment method if available.",
                    "9. Add a reference number or notes if needed.",
                    "10. Click Save or Record Payment.",
                ],
            },
            {
                title: "Review after payment",
                body: [
                    "After the payment is recorded, review the invoice again.",
                    "Check paid amount, remaining balance, payment history, and invoice status.",
                    "Paid means the full invoice amount has been paid.",
                    "Partially paid means a payment was recorded, but there is still a remaining balance.",
                    "Sent means the invoice was sent, but no full payment has been recorded yet.",
                    "Draft means the invoice has been created but has not been sent yet.",
                ],
            },
            {
                title: "Important notes",
                body: [
                    "Only owners, admins, or authorized office users should record customer payments.",
                    "Technicians should not record payments unless your company specifically gives them that responsibility.",
                    "Always verify the payment amount before saving. Incorrect payment records may affect invoice balances and customer history.",
                    "If a customer makes multiple partial payments, record each payment separately so the payment history stays clear.",
                    "Record payments as soon as they are received so your invoice list stays accurate.",
                ],
            },
        ],
    },
    {
        id: "technician-my-day",
        title: "How technicians use My Day",
        category: "Operations",
        description:
            "My Day gives technicians a simple daily workspace to start their shift, view assigned work, open Work Orders, add updates, and complete the day.",
        quickLinks: [{ label: "Open My Day", href: "/my-day" }],
        keywords: [
            "my day",
            "technician",
            "tech",
            "shift",
            "start shift",
            "end shift",
            "assigned work",
            "current work",
            "mobile",
            "status",
            "photo evidence",
        ],
        sections: [
            {
                title: "Overview",
                body: [
                    "My Day is the technician’s daily workspace in ManosRemotas.",
                    "From My Day, technicians can start their shift, see assigned Work Orders, open the current job, review recent work, and access the field workflow from a mobile-friendly screen.",
                    "This helps technicians stay focused on what they need to do today without navigating through administrative areas of the system.",
                ],
            },
            {
                title: "Start the day",
                body: [
                    "1. Log in to ManosRemotas.",
                    "2. Go to My Day.",
                    "3. Review the greeting and daily overview.",
                    "4. Check assigned Work Orders for the day.",
                    "5. Click Start Shift when you begin working.",
                    "Tip: Technicians should start their shift before beginning work. This helps the company track worked time more accurately.",
                ],
            },
            {
                title: "Review assigned work and open a Work Order",
                body: [
                    "My Day shows the technician’s assigned work and recent activity.",
                    "Technicians should review Current Work, Assigned Work Orders, Today’s overview, and Recent Work Orders.",
                    "From My Day, find the assigned Work Order and click Open or View Work Order.",
                    "Review the job description, customer, location, priority, and scheduled date.",
                    "If no Work Orders appear, the technician may not have assigned work yet. An owner or admin can assign Work Orders from the Work Order detail page.",
                ],
            },
            {
                title: "Update job progress",
                body: [
                    "Technicians can update the Work Order as the job moves forward, based on their permissions.",
                    "Common updates may include changing status to In Progress, adding notes, reporting issues found on site, confirming completed work, and marking the job as Resolved when the work is done.",
                    "Some actions may require an active shift. If the system asks the technician to start a shift, they should go to My Day and start the shift before continuing.",
                ],
            },
            {
                title: "Add photo evidence and finish the day",
                body: [
                    "Technicians can add photo evidence from the Work Order while working on site.",
                    "Use Before, During, and After categories to keep evidence organized.",
                    "When the work is complete, review notes and photo evidence, confirm the Work Order status is updated, and mark the job as Resolved if the work is complete and ready for office review.",
                    "At the end of the workday, technicians should return to My Day and click End Shift.",
                    "Ending the shift helps keep worked time accurate and gives the company a better view of daily activity.",
                ],
            },
            {
                title: "Role notes",
                body: [
                    "Technicians use My Day and Work Orders for daily field work.",
                    "They should not manage company settings, service pricing, billing configuration, payroll settings, or administrative permissions.",
                    "Owners and admins manage assignments, pricing, invoices, company settings, and team access.",
                ],
            },
        ],
    },
];

const categories: Array<"All" | HelpCategory> = [
    "All",
    "Getting started",
    "Team",
    "Operations",
    "Photo evidence",
    "Billing",
];

export default function HelpCenterPage() {
    const [searchTerm, setSearchTerm] = useState("");
    const [activeCategory, setActiveCategory] = useState<"All" | HelpCategory>(
        "All"
    );
    const [openGuideId, setOpenGuideId] = useState<string | null>(
        "company-profile"
    );

    const filteredGuides = useMemo(() => {
        const normalizedSearch = searchTerm.trim().toLowerCase();

        return guides.filter((guide) => {
            const matchesCategory =
                activeCategory === "All" || guide.category === activeCategory;

            if (!matchesCategory) return false;

            if (!normalizedSearch) return true;

            const searchableContent = [
                guide.title,
                guide.description,
                guide.category,
                ...guide.keywords,
                ...guide.sections.flatMap((section) => [
                    section.title,
                    ...section.body,
                ]),
            ]
                .join(" ")
                .toLowerCase();

            return searchableContent.includes(normalizedSearch);
        });
    }, [activeCategory, searchTerm]);

    return (
        <main style={pageStyle}>
            <section style={heroStyle}>
                <div>
                    <div style={eyebrowStyle}>Help Center</div>
                    <h1 style={titleStyle}>Learn ManosRemotas step by step</h1>
                    <p style={subtitleStyle}>
                        Simple guides to help your team set up the company, manage
                        work orders, support technicians, send invoices, and record
                        payments.
                    </p>
                </div>

                <div style={heroCardStyle}>
                    <div style={heroCardNumberStyle}>{guides.length}</div>
                    <div style={heroCardLabelStyle}>approved guides</div>
                </div>
            </section>

            <section style={searchPanelStyle}>
                <label style={searchLabelStyle} htmlFor="help-search">
                    Search guides
                </label>
                <input
                    id="help-search"
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Search setup, invoices, work orders, technicians, photos, payments..."
                    style={searchInputStyle}
                />

                <div style={categoryRowStyle}>
                    {categories.map((category) => {
                        const isActive = activeCategory === category;

                        return (
                            <button
                                key={category}
                                type="button"
                                onClick={() => setActiveCategory(category)}
                                style={{
                                    ...categoryButtonStyle,
                                    ...(isActive ? categoryButtonActiveStyle : null),
                                }}
                            >
                                {category}
                            </button>
                        );
                    })}
                </div>
            </section>

            <section style={resultsHeaderStyle}>
                <div style={resultsTitleStyle}>
                    {filteredGuides.length} guide
                    {filteredGuides.length === 1 ? "" : "s"} found
                </div>

                {(searchTerm || activeCategory !== "All") ? (
                    <button
                        type="button"
                        onClick={() => {
                            setSearchTerm("");
                            setActiveCategory("All");
                        }}
                        style={clearButtonStyle}
                    >
                        Clear filters
                    </button>
                ) : null}
            </section>

            <section style={guideGridStyle}>
                {filteredGuides.map((guide) => {
                    const isOpen = openGuideId === guide.id;

                    return (
                        <article key={guide.id} style={guideCardStyle}>
                            <div style={guideTopRowStyle}>
                                <div>
                                    <div style={categoryPillStyle}>
                                        {guide.category}
                                    </div>
                                    <h2 style={guideTitleStyle}>{guide.title}</h2>
                                </div>

                                <button
                                    type="button"
                                    onClick={() =>
                                        setOpenGuideId(isOpen ? null : guide.id)
                                    }
                                    style={toggleButtonStyle}
                                >
                                    {isOpen ? "Hide" : "View guide"}
                                </button>
                            </div>

                            <p style={guideDescriptionStyle}>{guide.description}</p>

                            <div style={quickLinksStyle}>
                                {guide.quickLinks.map((link) => (
                                    <Link
                                        key={`${guide.id}-${link.href}-${link.label}`}
                                        href={link.href}
                                        style={quickLinkStyle}
                                    >
                                        {link.label} →
                                    </Link>
                                ))}
                            </div>

                            {isOpen ? (
                                <div style={sectionsWrapperStyle}>
                                    {guide.sections.map((section) => (
                                        <section
                                            key={`${guide.id}-${section.title}`}
                                            style={sectionStyle}
                                        >
                                            <h3 style={sectionTitleStyle}>
                                                {section.title}
                                            </h3>

                                            <div style={sectionBodyStyle}>
                                                {section.body.map((paragraph) => (
                                                    <p
                                                        key={`${section.title}-${paragraph}`}
                                                        style={paragraphStyle}
                                                    >
                                                        {paragraph}
                                                    </p>
                                                ))}
                                            </div>
                                        </section>
                                    ))}
                                </div>
                            ) : null}
                        </article>
                    );
                })}
            </section>

            {filteredGuides.length === 0 ? (
                <section style={emptyStateStyle}>
                    <h2 style={emptyTitleStyle}>No guides found</h2>
                    <p style={emptyTextStyle}>
                        Try searching for work order, invoice, customer, photo,
                        technician, payment, billing, or settings.
                    </p>
                </section>
            ) : null}
        </main>
    );
}

const pageStyle: CSSProperties = {
    maxWidth: 1180,
    margin: "0 auto",
    padding: "24px 16px 48px",
};

const heroStyle: CSSProperties = {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: 18,
    alignItems: "center",
    marginBottom: 22,
};

const eyebrowStyle: CSSProperties = {
    color: "#2563eb",
    fontSize: 13,
    fontWeight: 800,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    marginBottom: 8,
};

const titleStyle: CSSProperties = {
    margin: 0,
    color: "#0f172a",
    fontSize: "clamp(30px, 5vw, 46px)",
    fontWeight: 900,
    letterSpacing: "-0.04em",
    lineHeight: 1.05,
};

const subtitleStyle: CSSProperties = {
    margin: "12px 0 0",
    color: "#475569",
    fontSize: 16,
    lineHeight: 1.65,
    maxWidth: 760,
};

const heroCardStyle: CSSProperties = {
    width: "100%",
    maxWidth: 180,
    borderRadius: 20,
    border: "1px solid #dbeafe",
    background: "#eff6ff",
    padding: 18,
    textAlign: "center",
};

const heroCardNumberStyle: CSSProperties = {
    color: "#1d4ed8",
    fontSize: 34,
    fontWeight: 900,
    lineHeight: 1,
};

const heroCardLabelStyle: CSSProperties = {
    marginTop: 6,
    color: "#1e3a8a",
    fontSize: 13,
    fontWeight: 800,
};

const searchPanelStyle: CSSProperties = {
    border: "1px solid #e2e8f0",
    borderRadius: 22,
    background: "#ffffff",
    padding: 16,
    boxShadow: "0 1px 3px rgba(15, 23, 42, 0.06)",
    marginBottom: 18,
};

const searchLabelStyle: CSSProperties = {
    display: "block",
    color: "#334155",
    fontSize: 13,
    fontWeight: 800,
    marginBottom: 8,
};

const searchInputStyle: CSSProperties = {
    width: "100%",
    minHeight: 46,
    border: "1px solid #cbd5e1",
    borderRadius: 14,
    padding: "0 14px",
    fontSize: 15,
    color: "#0f172a",
    outline: "none",
};

const categoryRowStyle: CSSProperties = {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
};

const categoryButtonStyle: CSSProperties = {
    border: "1px solid #cbd5e1",
    background: "#ffffff",
    color: "#334155",
    borderRadius: 999,
    padding: "8px 12px",
    fontSize: 13,
    fontWeight: 800,
    cursor: "pointer",
};

const categoryButtonActiveStyle: CSSProperties = {
    borderColor: "#2563eb",
    background: "#dbeafe",
    color: "#1d4ed8",
};

const resultsHeaderStyle: CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 14,
};

const resultsTitleStyle: CSSProperties = {
    color: "#334155",
    fontSize: 14,
    fontWeight: 800,
};

const clearButtonStyle: CSSProperties = {
    border: "1px solid #cbd5e1",
    background: "#ffffff",
    color: "#334155",
    borderRadius: 10,
    padding: "8px 10px",
    fontSize: 13,
    fontWeight: 800,
    cursor: "pointer",
};

const guideGridStyle: CSSProperties = {
    display: "grid",
    gap: 14,
};

const guideCardStyle: CSSProperties = {
    border: "1px solid #e2e8f0",
    background: "#ffffff",
    borderRadius: 22,
    padding: 18,
    boxShadow: "0 1px 3px rgba(15, 23, 42, 0.06)",
};

const guideTopRowStyle: CSSProperties = {
    display: "flex",
    justifyContent: "space-between",
    gap: 16,
    alignItems: "flex-start",
};

const categoryPillStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    borderRadius: 999,
    background: "#f1f5f9",
    color: "#475569",
    padding: "5px 9px",
    fontSize: 12,
    fontWeight: 800,
    marginBottom: 10,
};

const guideTitleStyle: CSSProperties = {
    margin: 0,
    color: "#0f172a",
    fontSize: 22,
    fontWeight: 900,
    letterSpacing: "-0.02em",
    lineHeight: 1.15,
};

const toggleButtonStyle: CSSProperties = {
    minHeight: 38,
    border: "1px solid #2563eb",
    background: "#2563eb",
    color: "#ffffff",
    borderRadius: 12,
    padding: "8px 12px",
    fontSize: 13,
    fontWeight: 900,
    cursor: "pointer",
    whiteSpace: "nowrap",
};

const guideDescriptionStyle: CSSProperties = {
    color: "#475569",
    margin: "12px 0 0",
    fontSize: 15,
    lineHeight: 1.6,
};

const quickLinksStyle: CSSProperties = {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
};

const quickLinkStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    borderRadius: 999,
    background: "#eff6ff",
    color: "#1d4ed8",
    border: "1px solid #bfdbfe",
    padding: "8px 11px",
    textDecoration: "none",
    fontSize: 13,
    fontWeight: 900,
};

const sectionsWrapperStyle: CSSProperties = {
    display: "grid",
    gap: 12,
    marginTop: 18,
    paddingTop: 18,
    borderTop: "1px solid #e2e8f0",
};

const sectionStyle: CSSProperties = {
    border: "1px solid #e2e8f0",
    borderRadius: 16,
    background: "#f8fafc",
    padding: 14,
};

const sectionTitleStyle: CSSProperties = {
    margin: 0,
    color: "#0f172a",
    fontSize: 16,
    fontWeight: 900,
};

const sectionBodyStyle: CSSProperties = {
    display: "grid",
    gap: 8,
    marginTop: 10,
};

const paragraphStyle: CSSProperties = {
    margin: 0,
    color: "#475569",
    fontSize: 14,
    lineHeight: 1.6,
};

const emptyStateStyle: CSSProperties = {
    border: "1px dashed #cbd5e1",
    borderRadius: 22,
    padding: 28,
    textAlign: "center",
    background: "#ffffff",
};

const emptyTitleStyle: CSSProperties = {
    margin: 0,
    color: "#0f172a",
    fontSize: 22,
    fontWeight: 900,
};

const emptyTextStyle: CSSProperties = {
    margin: "8px auto 0",
    color: "#64748b",
    fontSize: 15,
    lineHeight: 1.6,
    maxWidth: 540,
};