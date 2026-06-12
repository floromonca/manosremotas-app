// lib/supabase/partnerWorkOrders.ts
import { supabase } from "../supabaseClient";

export type PartnerWorkOrderAssignmentStatus =
  | "pending"
  | "accepted"
  | "in_progress"
  | "completed"
  | "cancelled";

export type PartnerVisibleWorkOrderRow = {
  partner_assignment_id: string;
  work_order_id: string;
  work_order_number: string | null;
  provider_company_id: string;
  partner_company_id: string;
  job_type: string | null;
  description: string | null;
  priority: string;
  scheduled_for: string | null;
  work_order_status: string;
  service_address: string | null;
  assignment_status: PartnerWorkOrderAssignmentStatus;
  scope_summary: string | null;
  partner_instructions: string | null;
  assigned_at: string;
  accepted_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  work_order_created_at: string;
  assignment_created_at: string;
  assignment_updated_at: string;
};

export async function fetchPartnerVisibleWorkOrders(partnerCompanyId: string) {
  return await supabase.rpc("get_partner_visible_work_orders", {
    p_partner_company_id: partnerCompanyId,
  });
}

export const __debug_exports = {
  fetchPartnerVisibleWorkOrders,
};
