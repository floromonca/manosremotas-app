// lib/supabase/customerRequests.ts
import { supabase } from "../supabaseClient";

export type CustomerRequestStatus =
  | "submitted"
  | "under_review"
  | "needs_more_info"
  | "accepted"
  | "rejected"
  | "converted_to_work_order"
  | "cancelled";

export type CustomerRequestPriority = "low" | "medium" | "high" | "urgent";

export const safeCustomerRequestStatus = (
  status: string | null | undefined,
): CustomerRequestStatus =>
  status === "submitted" ||
  status === "under_review" ||
  status === "needs_more_info" ||
  status === "accepted" ||
  status === "rejected" ||
  status === "converted_to_work_order" ||
  status === "cancelled"
    ? status
    : "submitted";

export const safeCustomerRequestPriority = (
  priority: string | null | undefined,
): CustomerRequestPriority =>
  priority === "low" ||
  priority === "medium" ||
  priority === "high" ||
  priority === "urgent"
    ? priority
    : "medium";

export type CustomerRequestRow = {
  customer_request_id: string;
  company_id: string;
  customer_id: string | null;
  location_id: string | null;

  request_title: string;
  request_description: string | null;

  priority: CustomerRequestPriority;
  status: CustomerRequestStatus;

  customer_contact_name: string | null;
  customer_contact_email: string | null;
  customer_contact_phone: string | null;

  site_label: string | null;
  service_address: string | null;

  requested_for: string | null;

  submitted_by: string | null;
  submitted_at: string;

  reviewed_by: string | null;
  reviewed_at: string | null;

  converted_work_order_id: string | null;
  converted_at: string | null;

  provider_notes: string | null;
  rejection_reason: string | null;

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
};

export type InsertCustomerRequestPayload = {
  company_id: string;
  customer_id?: string | null;
  location_id?: string | null;

  request_title: string;
  request_description?: string | null;

  priority?: CustomerRequestPriority;

  customer_contact_name?: string | null;
  customer_contact_email?: string | null;
  customer_contact_phone?: string | null;

  site_label?: string | null;
  service_address?: string | null;

  requested_for?: string | null;

  provider_notes?: string | null;
};

const CUSTOMER_REQUEST_SELECT = `
  customer_request_id,
  company_id,
  customer_id,
  location_id,
  request_title,
  request_description,
  priority,
  status,
  customer_contact_name,
  customer_contact_email,
  customer_contact_phone,
  site_label,
  service_address,
  requested_for,
  submitted_by,
  submitted_at,
  reviewed_by,
  reviewed_at,
  converted_work_order_id,
  converted_at,
  provider_notes,
  rejection_reason,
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
  )
`;

export async function fetchCustomerRequests(companyId: string) {
  return await supabase
    .from("customer_requests")
    .select(CUSTOMER_REQUEST_SELECT)
    .eq("company_id", companyId)
    .order("submitted_at", { ascending: false })
    .limit(100);
}

export async function fetchCustomerRequestById(customerRequestId: string) {
  return await supabase
    .from("customer_requests")
    .select(CUSTOMER_REQUEST_SELECT)
    .eq("customer_request_id", customerRequestId)
    .single();
}

export async function insertCustomerRequest(
  payload: InsertCustomerRequestPayload,
) {
  const companyId =
    typeof payload?.company_id === "string" && payload.company_id.trim()
      ? payload.company_id.trim()
      : null;

  if (!companyId) {
    throw new Error("company_id is required to create a customer request");
  }

  const title =
    typeof payload?.request_title === "string" && payload.request_title.trim()
      ? payload.request_title.trim()
      : null;

  if (!title) {
    throw new Error("request_title is required to create a customer request");
  }

  return await supabase
    .from("customer_requests")
    .insert([
      {
        ...payload,
        company_id: companyId,
        request_title: title,
        request_description: payload.request_description?.trim() || null,
        priority: payload.priority || "medium",
        status: "submitted",
        customer_id: payload.customer_id || null,
        location_id: payload.location_id || null,
        customer_contact_name: payload.customer_contact_name?.trim() || null,
        customer_contact_email: payload.customer_contact_email?.trim() || null,
        customer_contact_phone: payload.customer_contact_phone?.trim() || null,
        site_label: payload.site_label?.trim() || null,
        service_address: payload.service_address?.trim() || null,
        provider_notes: payload.provider_notes?.trim() || null,
      },
    ])
    .select(CUSTOMER_REQUEST_SELECT)
    .single();
}

export async function updateCustomerRequestStatus(
  customerRequestId: string,
  status: CustomerRequestStatus,
  extra?: {
    provider_notes?: string | null;
    rejection_reason?: string | null;
    reviewed_by?: string | null;
  },
) {
  const updatePayload: Record<string, any> = {
    status,
    reviewed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (extra?.reviewed_by) {
    updatePayload.reviewed_by = extra.reviewed_by;
  }

  if (typeof extra?.provider_notes !== "undefined") {
    updatePayload.provider_notes = extra.provider_notes;
  }

  if (typeof extra?.rejection_reason !== "undefined") {
    updatePayload.rejection_reason = extra.rejection_reason;
  }

  return await supabase
    .from("customer_requests")
    .update(updatePayload)
    .eq("customer_request_id", customerRequestId)
    .select(CUSTOMER_REQUEST_SELECT)
    .single();
}

export type CustomerRequestWorkOrderConversionResult = {
  ok: boolean;
  already_converted: boolean;
  customer_request_id: string;
  work_order_id: string;
  work_order_number: string | null;
  status: string;
  converted_at: string | null;
};

export async function convertCustomerRequestToWorkOrder(
  customerRequestId: string,
) {
  return await supabase.rpc("convert_customer_request_to_work_order", {
    p_customer_request_id: customerRequestId,
  });
}

export async function updateCustomerRequestWorkOrderLink(
  customerRequestId: string,
  workOrderId: string,
) {
  return await supabase
    .from("customer_requests")
    .update({
      status: "converted_to_work_order",
      converted_work_order_id: workOrderId,
      converted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("customer_request_id", customerRequestId)
    .select(CUSTOMER_REQUEST_SELECT)
    .single();
}

export const __debug_exports = {
  fetchCustomerRequests,
  fetchCustomerRequestById,
  insertCustomerRequest,
  updateCustomerRequestStatus,
  convertCustomerRequestToWorkOrder,
  updateCustomerRequestWorkOrderLink,
};
