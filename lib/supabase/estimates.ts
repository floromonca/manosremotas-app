// lib/supabase/estimates.ts
import { supabase } from "../supabaseClient";

export type EstimateStatus =
  | "draft"
  | "sent"
  | "changes_requested"
  | "approved"
  | "rejected"
  | "converted_to_work_order"
  | "cancelled";

export type EstimatePriority = "low" | "medium" | "high" | "urgent";

export const safeEstimateStatus = (
  status: string | null | undefined,
): EstimateStatus =>
  status === "draft" ||
  status === "sent" ||
  status === "changes_requested" ||
  status === "approved" ||
  status === "rejected" ||
  status === "converted_to_work_order" ||
  status === "cancelled"
    ? status
    : "draft";

export const safeEstimatePriority = (
  priority: string | null | undefined,
): EstimatePriority =>
  priority === "low" ||
  priority === "medium" ||
  priority === "high" ||
  priority === "urgent"
    ? priority
    : "medium";

export type EstimateCustomerResponseRow = {
  estimate_customer_response_id: string;
  estimate_id: string;
  estimate_revision_id: string;
  estimate_review_token_id: string;
  company_id: string;
  revision_number: number;

  action:
    | "approved"
    | "changes_requested"
    | "declined";

  responder_name: string;
  responder_email: string;
  comment: string | null;

  previous_status: string;
  resulting_status: string;
  source: string;

  user_agent: string | null;
  responded_at: string;
};

export type EstimateItemRow = {
  estimate_item_id: string;
  estimate_id: string;

  item_order: number;

  description: string;
  quantity: number;
  unit: string;

  unit_price: number;
  tax_rate: number;

  subtotal_amount: number;
  tax_amount: number;
  total_amount: number;

  notes: string | null;

  created_at: string;
  updated_at: string;
};

export type EstimateRow = {
  estimate_id: string;

  company_id: string;
  customer_id: string | null;
  location_id: string | null;

  source_customer_request_id: string | null;
  converted_work_order_id: string | null;

  estimate_number: string | null;

  title: string;
  description: string | null;

  status: EstimateStatus;
  priority: EstimatePriority;

  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;

  site_label: string | null;
  service_address: string | null;

  requested_for: string | null;
  valid_until: string | null;

  subtotal_amount: number;
  tax_amount: number;
  total_amount: number;

  notes: string | null;
  internal_notes: string | null;
  rejection_reason: string | null;

  created_by: string | null;
  sent_by: string | null;
  sent_at: string | null;

  approved_by: string | null;
  approved_at: string | null;

  rejected_by: string | null;
  rejected_at: string | null;

  converted_at: string | null;

  created_at: string;
  updated_at: string;

  customers?: {
    name: string | null;
    email: string | null;
    phone: string | null;
  } | null;

  locations?: {
    label: string | null;
    address: string | null;
  } | null;

  estimate_items?: EstimateItemRow[];
};

export type InsertEstimatePayload = {
  company_id: string;
  customer_id?: string | null;
  location_id?: string | null;

  source_customer_request_id?: string | null;

  estimate_number?: string | null;

  title: string;
  description?: string | null;

  priority?: EstimatePriority;

  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;

  site_label?: string | null;
  service_address?: string | null;

  requested_for?: string | null;
  valid_until?: string | null;

  notes?: string | null;
  internal_notes?: string | null;
};

export type InsertEstimateItemPayload = {
  estimate_id: string;

  item_order?: number;

  description: string;
  quantity?: number;
  unit?: string;

  unit_price?: number;
  tax_rate?: number;

  notes?: string | null;
};

const ESTIMATE_ITEM_SELECT = `
  estimate_item_id,
  estimate_id,
  item_order,
  description,
  quantity,
  unit,
  unit_price,
  tax_rate,
  subtotal_amount,
  tax_amount,
  total_amount,
  notes,
  created_at,
  updated_at
`;

const ESTIMATE_SELECT = `
  estimate_id,
  company_id,
  customer_id,
  location_id,
  source_customer_request_id,
  converted_work_order_id,
  estimate_number,
  title,
  description,
  status,
  priority,
  customer_name,
  customer_email,
  customer_phone,
  site_label,
  service_address,
  requested_for,
  valid_until,
  subtotal_amount,
  tax_amount,
  total_amount,
  notes,
  internal_notes,
  rejection_reason,
  created_by,
  sent_by,
  sent_at,
  approved_by,
  approved_at,
  rejected_by,
  rejected_at,
  converted_at,
  created_at,
  updated_at,
  customers (
    name,
    email,
    phone
  ),
  locations (
    label,
    address
  ),
  estimate_items (
    ${ESTIMATE_ITEM_SELECT}
  )
`;

function calculateEstimateItemAmounts(payload: InsertEstimateItemPayload) {
  const quantity =
    typeof payload.quantity === "number" && Number.isFinite(payload.quantity)
      ? payload.quantity
      : 1;

  const unitPrice =
    typeof payload.unit_price === "number" && Number.isFinite(payload.unit_price)
      ? payload.unit_price
      : 0;

  const rawTaxRate =
    typeof payload.tax_rate === "number" && Number.isFinite(payload.tax_rate)
      ? payload.tax_rate
      : 0;

  const taxRate = Math.min(Math.max(rawTaxRate, 0), 100);

  const subtotalAmount = Number((quantity * unitPrice).toFixed(2));
  const taxAmount = Number((subtotalAmount * (taxRate / 100)).toFixed(2));
  const totalAmount = Number((subtotalAmount + taxAmount).toFixed(2));

  return {
    quantity,
    unitPrice,
    taxRate,
    subtotalAmount,
    taxAmount,
    totalAmount,
  };
}

export async function fetchEstimates(companyId: string) {
  return await supabase
    .from("estimates")
    .select(ESTIMATE_SELECT)
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(100);
}

export async function fetchEstimateById(estimateId: string) {
  return await supabase
    .from("estimates")
    .select(ESTIMATE_SELECT)
    .eq("estimate_id", estimateId)
    .single();
}

export async function fetchLatestEstimateCustomerResponse(
  estimateId: string,
) {
  return await supabase
    .from("estimate_customer_responses")
    .select(`
      estimate_customer_response_id,
      estimate_id,
      estimate_revision_id,
      estimate_review_token_id,
      company_id,
      revision_number,
      action,
      responder_name,
      responder_email,
      comment,
      previous_status,
      resulting_status,
      source,
      user_agent,
      responded_at
    `)
    .eq("estimate_id", estimateId)
    .order("responded_at", { ascending: false })
    .limit(1)
    .maybeSingle();
}

export async function insertEstimate(payload: InsertEstimatePayload) {
  const companyId =
    typeof payload?.company_id === "string" && payload.company_id.trim()
      ? payload.company_id.trim()
      : null;

  if (!companyId) {
    throw new Error("company_id is required to create an estimate");
  }

  const title =
    typeof payload?.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : null;

  if (!title) {
    throw new Error("title is required to create an estimate");
  }

  return await supabase
    .from("estimates")
    .insert([
      {
        company_id: companyId,
        customer_id: payload.customer_id || null,
        location_id: payload.location_id || null,
        source_customer_request_id: payload.source_customer_request_id || null,
        estimate_number: payload.estimate_number?.trim() || null,
        title,
        description: payload.description?.trim() || null,
        status: "draft",
        priority: payload.priority || "medium",
        customer_name: payload.customer_name?.trim() || null,
        customer_email: payload.customer_email?.trim() || null,
        customer_phone: payload.customer_phone?.trim() || null,
        site_label: payload.site_label?.trim() || null,
        service_address: payload.service_address?.trim() || null,
        requested_for: payload.requested_for || null,
        valid_until: payload.valid_until || null,
        notes: payload.notes?.trim() || null,
        internal_notes: payload.internal_notes?.trim() || null,
      },
    ])
    .select(ESTIMATE_SELECT)
    .single();
}

export type UpdateEstimateItemPayload = {
  description: string;
  quantity: number;
  unit: string;
  unit_price: number;
  tax_rate: number;
  notes?: string | null;
};

export async function insertEstimateItem(payload: InsertEstimateItemPayload) {
  const estimateId =
    typeof payload?.estimate_id === "string" && payload.estimate_id.trim()
      ? payload.estimate_id.trim()
      : null;

  if (!estimateId) {
    throw new Error("estimate_id is required to create an estimate item");
  }

  const description =
    typeof payload?.description === "string" && payload.description.trim()
      ? payload.description.trim()
      : null;

  if (!description) {
    throw new Error("description is required to create an estimate item");
  }

  const amounts = calculateEstimateItemAmounts(payload);

  return await supabase
    .from("estimate_items")
    .insert([
      {
        estimate_id: estimateId,
        item_order: payload.item_order || 0,
        description,
        quantity: amounts.quantity,
        unit: payload.unit?.trim() || "each",
        unit_price: amounts.unitPrice,
        tax_rate: amounts.taxRate,
        subtotal_amount: amounts.subtotalAmount,
        tax_amount: amounts.taxAmount,
        total_amount: amounts.totalAmount,
        notes: payload.notes?.trim() || null,
      },
    ])
    .select(ESTIMATE_ITEM_SELECT)
    .single();
}

export type EstimateWorkOrderConversionResult = {
  ok: boolean;
  already_converted: boolean;
  estimate_id: string;
  work_order_id: string;
  work_order_number: string | null;
  items_copied: number;
  status: string;
  converted_at: string | null;
};

export async function convertEstimateToWorkOrder(
  estimateId: string,
) {
  return await supabase.rpc("convert_estimate_to_work_order", {
    p_estimate_id: estimateId,
  });
}

export async function updateEstimateStatus(
  estimateId: string,
  status: EstimateStatus,
  extra?: {
    rejection_reason?: string | null;
    sent_by?: string | null;
    approved_by?: string | null;
    rejected_by?: string | null;
    converted_work_order_id?: string | null;
  },
) {
  const now = new Date().toISOString();

  const updatePayload: Record<string, any> = {
    status,
    updated_at: now,
  };

  if (status === "sent") {
    updatePayload.sent_at = now;
    if (extra?.sent_by) updatePayload.sent_by = extra.sent_by;
  }

  if (status === "approved") {
    updatePayload.approved_at = now;
    if (extra?.approved_by) updatePayload.approved_by = extra.approved_by;
  }

  if (status === "rejected") {
    updatePayload.rejected_at = now;
    updatePayload.rejection_reason = extra?.rejection_reason?.trim() || null;
    if (extra?.rejected_by) updatePayload.rejected_by = extra.rejected_by;
  }

  if (status === "converted_to_work_order") {
    updatePayload.converted_at = now;
    updatePayload.converted_work_order_id = extra?.converted_work_order_id || null;
  }

  return await supabase
    .from("estimates")
    .update(updatePayload)
    .eq("estimate_id", estimateId)
    .select(ESTIMATE_SELECT)
    .single();
}

export async function updateEstimateItem(
  estimateItemId: string,
  payload: UpdateEstimateItemPayload,
) {
  const amounts = calculateEstimateItemAmounts({
    estimate_id: "",
    description: payload.description,
    quantity: payload.quantity,
    unit: payload.unit,
    unit_price: payload.unit_price,
    tax_rate: payload.tax_rate,
    notes: payload.notes,
  });

  return await supabase
    .from("estimate_items")
    .update({
      description: payload.description.trim(),
      quantity: amounts.quantity,
      unit: payload.unit.trim() || "each",
      unit_price: amounts.unitPrice,
      tax_rate: amounts.taxRate,
      subtotal_amount: amounts.subtotalAmount,
      tax_amount: amounts.taxAmount,
      total_amount: amounts.totalAmount,
      notes: payload.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("estimate_item_id", estimateItemId)
    .select(ESTIMATE_ITEM_SELECT)
    .single();
}

export async function deleteEstimateItem(
  estimateItemId: string,
) {
  return await supabase
    .from("estimate_items")
    .delete()
    .eq("estimate_item_id", estimateItemId);
}

export async function recalculateEstimateTotals(estimateId: string) {
  const { data: items, error: itemsError } = await supabase
    .from("estimate_items")
    .select("subtotal_amount, tax_amount, total_amount")
    .eq("estimate_id", estimateId);

  if (itemsError) {
    return { data: null, error: itemsError };
  }

  const subtotalAmount = Number(
    (items || []).reduce((sum, item) => sum + Number(item.subtotal_amount || 0), 0).toFixed(2),
  );
  const taxAmount = Number(
    (items || []).reduce((sum, item) => sum + Number(item.tax_amount || 0), 0).toFixed(2),
  );
  const totalAmount = Number(
    (items || []).reduce((sum, item) => sum + Number(item.total_amount || 0), 0).toFixed(2),
  );

  return await supabase
    .from("estimates")
    .update({
      subtotal_amount: subtotalAmount,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      updated_at: new Date().toISOString(),
    })
    .eq("estimate_id", estimateId)
    .select(ESTIMATE_SELECT)
    .single();
}

export const __debug_exports = {
  fetchEstimates,
  fetchEstimateById,
  insertEstimate,
  insertEstimateItem,
  updateEstimateStatus,
  recalculateEstimateTotals,
};
