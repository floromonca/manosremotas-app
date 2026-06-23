// lib/supabase/workOrderChildLinks.ts
import { supabase } from "../supabaseClient";
import { insertWorkOrder } from "./workOrders";

export type WorkOrderChildLinkStatus = "active" | "cancelled";

export type ConnectedChildCompanyRow = {
  relationship_id: string;
  child_company_id: string;
  child_company_name: string;
  relationship_type: string;
  display_name: string | null;
};

export type WorkOrderChildLinkRow = {
  link_id: string;
  parent_work_order_id: string;
  child_work_order_id: string;
  parent_company_id: string;
  child_company_id: string;
  child_company_name: string;
  relationship_id: string | null;
  status: WorkOrderChildLinkStatus;
  created_by: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ParentWorkOrderForChild = {
  work_order_id: string;
  company_id: string | null;
  customer_id?: string | null;
  location_id?: string | null;
  job_type: string;
  description: string;
  priority: string;
  scheduled_for: string | null;
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  service_address?: string | null;
};

export type ParentWorkOrderItemForChild = {
  description: string | null;
  quantity: number | null;
  qty_planned: number | null;
  uom: string | null;
};

export async function fetchConnectedChildCompanies(parentCompanyId: string) {
  const { data: relationships, error } = await supabase
    .from("company_relationships")
    .select(
      "relationship_id, related_company_id, relationship_type, status, display_name"
    )
    .eq("company_id", parentCompanyId)
    .eq("status", "active")
    .in("relationship_type", ["partner", "subcontractor"])
    .order("created_at", { ascending: true });

  if (error) {
    return { data: null, error };
  }

  const childCompanyIds = Array.from(
    new Set(
      (relationships ?? [])
        .map((row: any) => row.related_company_id)
        .filter(Boolean)
    )
  );

  if (childCompanyIds.length === 0) {
    return { data: [] as ConnectedChildCompanyRow[], error: null };
  }

  const { data: companies, error: companiesError } = await supabase
    .from("companies")
    .select("company_id, company_name")
    .in("company_id", childCompanyIds);

  if (companiesError) {
    return { data: null, error: companiesError };
  }

  const companyNameById = new Map(
    (companies ?? []).map((company: any) => [
      company.company_id,
      company.company_name,
    ])
  );

  const rows: ConnectedChildCompanyRow[] = (relationships ?? []).map(
    (relationship: any) => ({
      relationship_id: relationship.relationship_id,
      child_company_id: relationship.related_company_id,
      child_company_name:
        relationship.display_name ||
        companyNameById.get(relationship.related_company_id) ||
        "Connected company",
      relationship_type: relationship.relationship_type,
      display_name: relationship.display_name,
    })
  );

  return { data: rows, error: null };
}

export async function fetchChildWorkOrderLinks(parentWorkOrderId: string) {
  const { data: links, error } = await supabase
    .from("work_order_child_links")
    .select(
      "link_id, parent_work_order_id, child_work_order_id, parent_company_id, child_company_id, relationship_id, status, created_by, cancelled_by, cancelled_at, created_at, updated_at"
    )
    .eq("parent_work_order_id", parentWorkOrderId)
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, error };
  }

  const childCompanyIds = Array.from(
    new Set(
      (links ?? [])
        .map((row: any) => row.child_company_id)
        .filter(Boolean)
    )
  );

  let companyNameById = new Map<string, string>();

  if (childCompanyIds.length > 0) {
    const { data: companies, error: companiesError } = await supabase
      .from("companies")
      .select("company_id, company_name")
      .in("company_id", childCompanyIds);

    if (companiesError) {
      return { data: null, error: companiesError };
    }

    companyNameById = new Map(
      (companies ?? []).map((company: any) => [
        company.company_id,
        company.company_name,
      ])
    );
  }

  const rows: WorkOrderChildLinkRow[] = (links ?? []).map((link: any) => ({
    ...link,
    child_company_name:
      companyNameById.get(link.child_company_id) || "Connected company",
  }));

  return { data: rows, error: null };
}

export async function createChildWorkOrderFromParent(payload: {
  parentWorkOrder: ParentWorkOrderForChild;
  parentItems: ParentWorkOrderItemForChild[];
  parentCompanyId: string;
  childCompanyId: string;
  relationshipId: string;
  createdBy: string | null;
}) {
  const scopeLines = payload.parentItems
    .filter((item) => String(item.description ?? "").trim())
    .map((item) => {
      const quantity = Number(item.qty_planned ?? item.quantity ?? 1);
      const unit = String(item.uom ?? "").trim();
      return `- ${item.description} — Qty ${quantity}${unit ? ` ${unit}` : ""}`;
    });

  const childDescription = [
    payload.parentWorkOrder.description?.trim() || null,
    "",
    "Scope copied from parent Work Order:",
    scopeLines.length > 0 ? scopeLines.join("\n") : "- No itemized scope available.",
    "",
    "Commercial note: pricing, margins, invoice values, and internal customer billing details were not copied from the parent Work Order.",
  ]
    .filter((part) => part !== null)
    .join("\n");

  const { data: childWorkOrder, error: childWorkOrderError } = await insertWorkOrder({
    company_id: payload.childCompanyId,
    customer_id: null,
    location_id: null,
    customer_name: payload.parentWorkOrder.customer_name ?? null,
    customer_email: payload.parentWorkOrder.customer_email ?? null,
    customer_phone: payload.parentWorkOrder.customer_phone ?? null,
    service_address: payload.parentWorkOrder.service_address ?? null,
    job_type: payload.parentWorkOrder.job_type,
    description: childDescription,
    priority: payload.parentWorkOrder.priority,
    scheduled_for: payload.parentWorkOrder.scheduled_for,
    status: "new",
  });

  if (childWorkOrderError) {
    throw childWorkOrderError;
  }

  if (!childWorkOrder?.work_order_id) {
    throw new Error("Child Work Order was not created.");
  }

  const childWorkOrderId = childWorkOrder.work_order_id;

  const { data: link, error: linkError } = await supabase
    .from("work_order_child_links")
    .insert({
      parent_work_order_id: payload.parentWorkOrder.work_order_id,
      child_work_order_id: childWorkOrderId,
      parent_company_id: payload.parentCompanyId,
      child_company_id: payload.childCompanyId,
      relationship_id: payload.relationshipId,
      created_by: payload.createdBy,
      status: "active",
    })
    .select(
      "link_id, parent_work_order_id, child_work_order_id, parent_company_id, child_company_id, relationship_id, status, created_by, cancelled_by, cancelled_at, created_at, updated_at"
    )
    .single();

  if (linkError) {
    throw linkError;
  }

  return {
    childWorkOrder,
    link,
  };
}
