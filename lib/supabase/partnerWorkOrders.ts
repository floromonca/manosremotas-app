// lib/supabase/partnerWorkOrders.ts
import { supabase } from "../supabaseClient";

export type PartnerWorkOrderAssignmentStatus =
  | "pending"
  | "accepted"
  | "in_progress"
  | "completed"
  | "approved"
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
  approved_at?: string | null;
  assigned_technician_id?: string | null;
  assigned_technician_at?: string | null;
  assigned_technician_by?: string | null;
  assigned_technician_name?: string | null;
  work_order_created_at: string;
  assignment_created_at: string;
  assignment_updated_at: string;
};

export async function fetchPartnerVisibleWorkOrders(partnerCompanyId: string) {
  return await supabase.rpc("get_partner_visible_work_orders", {
    p_partner_company_id: partnerCompanyId,
  });
}

export async function fetchPartnerVisibleWorkOrderByAssignment(
  partnerCompanyId: string,
  partnerAssignmentId: string
) {
  const { data, error } = await fetchPartnerVisibleWorkOrders(partnerCompanyId);

  if (error) {
    return { data: null, error };
  }

  const rows = (data ?? []) as PartnerVisibleWorkOrderRow[];
  const row =
    rows.find(
      (item) => item.partner_assignment_id === partnerAssignmentId
    ) ?? null;

  return { data: row, error: null };
}

export const __debug_exports = {
  fetchPartnerVisibleWorkOrders,
  fetchPartnerVisibleWorkOrderByAssignment,
};

export type ProviderPartnerCompanyRow = {
  relationship_id: string;
  partner_company_id: string;
  partner_company_name: string;
  relationship_type: string;
  display_name: string | null;
};

export type WorkOrderPartnerAssignmentRow = {
  partner_assignment_id: string;
  company_id: string;
  work_order_id: string;
  relationship_id: string | null;
  partner_company_id: string;
  partner_company_name: string;
  assignment_status: PartnerWorkOrderAssignmentStatus;
  scope_summary: string | null;
  partner_instructions: string | null;
  assigned_at: string;
  accepted_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  assigned_technician_id: string | null;
  assigned_technician_at: string | null;
  assigned_technician_by: string | null;
  assigned_technician_name?: string | null;
  created_at: string;
  updated_at: string;
};

export async function fetchProviderPartnerCompanies(providerCompanyId: string) {
  const { data: relationships, error } = await supabase
    .from("company_relationships")
    .select(
      "relationship_id, related_company_id, relationship_type, status, display_name"
    )
    .eq("company_id", providerCompanyId)
    .eq("status", "active")
    .in("relationship_type", ["partner", "subcontractor"])
    .order("created_at", { ascending: true });

  if (error) {
    return { data: null, error };
  }

  const partnerIds = Array.from(
    new Set(
      (relationships ?? [])
        .map((row: any) => row.related_company_id)
        .filter(Boolean)
    )
  );

  if (partnerIds.length === 0) {
    return { data: [] as ProviderPartnerCompanyRow[], error: null };
  }

  const { data: companies, error: companiesError } = await supabase
    .from("companies")
    .select("company_id, company_name")
    .in("company_id", partnerIds);

  if (companiesError) {
    return { data: null, error: companiesError };
  }

  const companyNameById = new Map(
    (companies ?? []).map((company: any) => [
      company.company_id,
      company.company_name,
    ])
  );

  const rows: ProviderPartnerCompanyRow[] = (relationships ?? []).map(
    (relationship: any) => ({
      relationship_id: relationship.relationship_id,
      partner_company_id: relationship.related_company_id,
      partner_company_name:
        relationship.display_name ||
        companyNameById.get(relationship.related_company_id) ||
        "Partner company",
      relationship_type: relationship.relationship_type,
      display_name: relationship.display_name,
    })
  );

  return { data: rows, error: null };
}

export async function fetchWorkOrderPartnerAssignments(
  providerCompanyId: string,
  workOrderId: string
) {
  const { data: assignments, error } = await supabase
    .from("work_order_partner_assignments")
    .select(
      "partner_assignment_id, company_id, work_order_id, relationship_id, partner_company_id, assignment_status, scope_summary, partner_instructions, assigned_at, accepted_at, started_at, completed_at, cancelled_at, assigned_technician_id, assigned_technician_at, assigned_technician_by, created_at, updated_at"
    )
    .eq("company_id", providerCompanyId)
    .eq("work_order_id", workOrderId)
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, error };
  }

  const partnerIds = Array.from(
    new Set(
      (assignments ?? [])
        .map((row: any) => row.partner_company_id)
        .filter(Boolean)
    )
  );

  let companyNameById = new Map<string, string>();

  if (partnerIds.length > 0) {
    const { data: companies, error: companiesError } = await supabase
      .from("companies")
      .select("company_id, company_name")
      .in("company_id", partnerIds);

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

  const rows: WorkOrderPartnerAssignmentRow[] = (assignments ?? []).map(
    (assignment: any) => ({
      ...assignment,
      partner_company_name:
        companyNameById.get(assignment.partner_company_id) || "Partner company",
    })
  );

  return { data: rows, error: null };
}

export async function createWorkOrderPartnerAssignment(payload: {
  providerCompanyId: string;
  workOrderId: string;
  relationshipId: string;
  partnerCompanyId: string;
  scopeSummary: string;
  partnerInstructions: string;
}) {
  return await supabase.from("work_order_partner_assignments").insert({
    company_id: payload.providerCompanyId,
    work_order_id: payload.workOrderId,
    relationship_id: payload.relationshipId,
    partner_company_id: payload.partnerCompanyId,
    scope_summary: payload.scopeSummary.trim() || null,
    partner_instructions: payload.partnerInstructions.trim() || null,
  });
}

export async function respondToWorkOrderPartnerAssignment(payload: {
  partnerAssignmentId: string;
  response: "accepted" | "cancelled";
}) {
  return await supabase.rpc("respond_to_work_order_partner_assignment", {
    p_partner_assignment_id: payload.partnerAssignmentId,
    p_response: payload.response,
  });
}

export async function advanceWorkOrderPartnerAssignment(payload: {
  partnerAssignmentId: string;
  nextStatus: "in_progress" | "completed";
}) {
  return await supabase.rpc("advance_work_order_partner_assignment", {
    p_partner_assignment_id: payload.partnerAssignmentId,
    p_next_status: payload.nextStatus,
  });
}

export async function approveWorkOrderPartnerAssignment(payload: {
  partnerAssignmentId: string;
}) {
  return await supabase.rpc("approve_work_order_partner_assignment", {
    p_partner_assignment_id: payload.partnerAssignmentId,
  });
}

export type PartnerAssignmentUpdateType =
  | "note"
  | "completion_note"
  | "issue"
  | "delay"
  | "clarification"
  | "material_note";

export type PartnerAssignmentUpdateRow = {
  update_id: string;
  partner_assignment_id: string;
  company_id: string;
  partner_company_id: string;
  created_by: string | null;
  update_type: PartnerAssignmentUpdateType;
  body: string;
  created_at: string;
  updated_at: string;
};

export async function createPartnerAssignmentUpdate(payload: {
  partnerAssignmentId: string;
  updateType: PartnerAssignmentUpdateType;
  body: string;
}) {
  return await supabase.rpc("create_partner_assignment_update", {
    p_partner_assignment_id: payload.partnerAssignmentId,
    p_update_type: payload.updateType,
    p_body: payload.body,
  });
}

export async function fetchPartnerAssignmentUpdates(partnerAssignmentId: string) {
  return await supabase.rpc("get_partner_assignment_updates", {
    p_partner_assignment_id: partnerAssignmentId,
  });
}

export type PartnerTechnicianRow = {
  user_id: string;
  full_name: string | null;
  role: string;
};

export async function fetchPartnerCompanyTechnicians(partnerCompanyId: string) {
  return await supabase
    .from("company_members")
    .select("user_id, full_name, role")
    .eq("company_id", partnerCompanyId)
    .in("role", ["tech", "admin", "owner"])
    .order("full_name", { ascending: true });
}

export async function assignPartnerAssignmentTechnician(payload: {
  partnerAssignmentId: string;
  assignedTechnicianId: string;
}) {
  return await supabase.rpc("assign_partner_assignment_technician", {
    p_partner_assignment_id: payload.partnerAssignmentId,
    p_assigned_technician_id: payload.assignedTechnicianId,
  });
}

export async function clearPartnerAssignmentTechnician(payload: {
  partnerAssignmentId: string;
}) {
  return await supabase.rpc("clear_partner_assignment_technician", {
    p_partner_assignment_id: payload.partnerAssignmentId,
  });
}

