import { supabase } from "../supabaseClient";

export type PartnerTechnicalServiceType =
  | "preventive_maintenance"
  | "corrective_maintenance"
  | "technical_assistance"
  | "emergency_attention";

export type PartnerTechnicalServiceReportStatus =
  | "draft"
  | "submitted"
  | "approved"
  | "rejected";

export type PartnerTechnicalServiceReportRow = {
  partner_technical_service_report_id: string;
  partner_assignment_id: string;
  company_id: string;
  partner_company_id: string;
  work_order_id: string;
  report_number: string | null;
  status: PartnerTechnicalServiceReportStatus;
  service_type: PartnerTechnicalServiceType | null;
  site_name: string | null;
  city: string | null;
  contact_name: string | null;
  service_area: string | null;
  system_serviced: string | null;
  external_ticket_number: string | null;
  initial_operating_condition: string | null;
  reported_alarm_failure_or_event: string | null;
  work_performed: string | null;
  diagnosis_cause: string | null;
  corrective_actions_solution: string | null;
  final_operating_condition: string | null;
  materials_tools_spare_parts: string | null;
  observations_recommendations: string | null;
  started_at: string | null;
  completed_at: string | null;
  performed_by: string | null;
  received_by_name: string | null;
  has_pending_items: boolean | null;
  pending_items_notes: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type PartnerTechnicalReportPhotoCategory =
  | "before"
  | "during"
  | "after"
  | "issue"
  | "material"
  | "other";

export type PartnerTechnicalReportPhotoRow = {
  photo_id: string;
  partner_technical_service_report_id: string;
  partner_assignment_id: string;
  company_id: string;
  partner_company_id: string;
  uploaded_by: string;
  category: PartnerTechnicalReportPhotoCategory;
  file_url: string;
  caption?: string | null;
  created_at?: string | null;
};

export type UpsertPartnerTechnicalServiceReportInput = {
  partnerAssignmentId: string;
  serviceType?: PartnerTechnicalServiceType | null;
  siteName?: string | null;
  city?: string | null;
  contactName?: string | null;
  serviceArea?: string | null;
  systemServiced?: string | null;
  externalTicketNumber?: string | null;
  initialOperatingCondition?: string | null;
  reportedAlarmFailureOrEvent?: string | null;
  workPerformed?: string | null;
  diagnosisCause?: string | null;
  correctiveActionsSolution?: string | null;
  finalOperatingCondition?: string | null;
  materialsToolsSpareParts?: string | null;
  observationsRecommendations?: string | null;
  receivedByName?: string | null;
  hasPendingItems?: boolean;
  pendingItemsNotes?: string | null;
};

export async function fetchPartnerTechnicalServiceReport(
  partnerAssignmentId: string
): Promise<PartnerTechnicalServiceReportRow | null> {
  const { data, error } = await supabase.rpc(
    "get_partner_technical_service_report",
    {
      p_partner_assignment_id: partnerAssignmentId,
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  return (data?.[0] ?? null) as PartnerTechnicalServiceReportRow | null;
}

export async function fetchPartnerTechnicalReportPhotos(
  partnerAssignmentId: string
): Promise<PartnerTechnicalReportPhotoRow[]> {
  const { data, error } = await supabase.rpc(
    "get_partner_technical_service_report_photos",
    {
      p_partner_assignment_id: partnerAssignmentId,
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as PartnerTechnicalReportPhotoRow[];
}

export async function upsertPartnerTechnicalServiceReport(
  input: UpsertPartnerTechnicalServiceReportInput
): Promise<PartnerTechnicalServiceReportRow> {
  const { data, error } = await supabase.rpc(
    "upsert_partner_technical_service_report",
    {
      p_partner_assignment_id: input.partnerAssignmentId,
      p_service_type: input.serviceType ?? null,
      p_site_name: input.siteName ?? null,
      p_city: input.city ?? null,
      p_contact_name: input.contactName ?? null,
      p_service_area: input.serviceArea ?? null,
      p_system_serviced: input.systemServiced ?? null,
      p_external_ticket_number: input.externalTicketNumber ?? null,
      p_initial_operating_condition: input.initialOperatingCondition ?? null,
      p_reported_alarm_failure_or_event:
        input.reportedAlarmFailureOrEvent ?? null,
      p_work_performed: input.workPerformed ?? null,
      p_diagnosis_cause: input.diagnosisCause ?? null,
      p_corrective_actions_solution: input.correctiveActionsSolution ?? null,
      p_final_operating_condition: input.finalOperatingCondition ?? null,
      p_materials_tools_spare_parts:
        input.materialsToolsSpareParts ?? null,
      p_observations_recommendations:
        input.observationsRecommendations ?? null,
      p_received_by_name: input.receivedByName ?? null,
      p_has_pending_items: input.hasPendingItems ?? false,
      p_pending_items_notes: input.pendingItemsNotes ?? null,
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  const row = data?.[0];

  if (!row) {
    throw new Error("Partner technical service report was not returned.");
  }

  return row as PartnerTechnicalServiceReportRow;
}
