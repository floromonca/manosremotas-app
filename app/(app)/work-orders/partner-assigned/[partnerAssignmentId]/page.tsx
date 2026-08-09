"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import PartnerTechnicalReportPhotosSection from "../../components/PartnerTechnicalReportPhotosSection";
import { CompanyGuard } from "../../../../components/CompanyGuard";
import { useActiveCompany } from "../../../../../hooks/useActiveCompany";
import { useAuthState } from "../../../../../hooks/useAuthState";
import { usePartnerTechnicalReportPhotos } from "../../hooks/usePartnerTechnicalReportPhotos";
import {
  advanceWorkOrderPartnerAssignment,
  assignPartnerAssignmentTechnician,
  clearPartnerAssignmentTechnician,
  createPartnerAssignmentUpdate,
  fetchPartnerAssignmentUpdates,
  fetchPartnerCompanyTechnicians,
  fetchPartnerVisibleWorkOrderByAssignment,
  respondToWorkOrderPartnerAssignment,
  type PartnerAssignmentUpdateRow,
  type PartnerAssignmentUpdateType,
  type PartnerTechnicianRow,
  type PartnerVisibleWorkOrderRow,
} from "../../../../../lib/supabase/partnerWorkOrders";
import {
  fetchPartnerTechnicalServiceReport,
  upsertPartnerTechnicalServiceReport,
  type PartnerTechnicalServiceReportRow,
  type PartnerTechnicalServiceType,
} from "../../../../../lib/supabase/partnerTechnicalServiceReports";
import { MR_THEME } from "../../../../../lib/theme";

function formatDate(value: string | null | undefined, fallback = "Not provided") {
  if (!value) return fallback;

  try {
    return new Intl.DateTimeFormat("en-CA", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function statusLabel(value: string | null | undefined) {
  return (value ?? "unknown").replace("_", " ").toUpperCase();
}

function formatExecutionDuration(
  startedAt: string | null | undefined,
  completedAt: string | null | undefined
) {
  if (!startedAt) return "Not started";

  const startMs = new Date(startedAt).getTime();
  const endMs = completedAt ? new Date(completedAt).getTime() : Date.now();

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return "Not available";
  }

  const totalMinutes = Math.max(0, Math.floor((endMs - startMs) / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours}h`;

  return `${hours}h ${minutes}m`;
}

function getPartnerStatusMeta(value: string | null | undefined) {
  switch (value) {
    case "pending":
      return {
        label: "Pending response",
        background: MR_THEME.colors.warning,
        color: "#ffffff",
      };
    case "accepted":
      return {
        label: "Accepted",
        background: MR_THEME.colors.info,
        color: "#ffffff",
      };
    case "in_progress":
      return {
        label: "In progress",
        background: MR_THEME.colors.primary,
        color: "#ffffff",
      };
    case "completed":
      return {
        label: "Completed",
        background: MR_THEME.colors.warning,
        color: "#ffffff",
      };
    case "approved":
      return {
        label: "Approved",
        background: MR_THEME.colors.success,
        color: "#ffffff",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        background: MR_THEME.colors.danger,
        color: "#ffffff",
      };
    default:
      return {
        label: statusLabel(value),
        background: MR_THEME.colors.textMuted,
        color: "#ffffff",
      };
  }
}

type PartnerTechnicalServiceReportFormState = {
  serviceType: PartnerTechnicalServiceType | "";
  siteName: string;
  city: string;
  contactName: string;
  serviceArea: string;
  systemServiced: string;
  externalTicketNumber: string;
  initialOperatingCondition: string;
  reportedAlarmFailureOrEvent: string;
  workPerformed: string;
  diagnosisCause: string;
  correctiveActionsSolution: string;
  finalOperatingCondition: string;
  materialsToolsSpareParts: string;
  observationsRecommendations: string;
  receivedByName: string;
  hasPendingItems: boolean;
  pendingItemsNotes: string;
};

const emptyTechnicalReportForm: PartnerTechnicalServiceReportFormState = {
  serviceType: "",
  siteName: "",
  city: "",
  contactName: "",
  serviceArea: "",
  systemServiced: "",
  externalTicketNumber: "",
  initialOperatingCondition: "",
  reportedAlarmFailureOrEvent: "",
  workPerformed: "",
  diagnosisCause: "",
  correctiveActionsSolution: "",
  finalOperatingCondition: "",
  materialsToolsSpareParts: "",
  observationsRecommendations: "",
  receivedByName: "",
  hasPendingItems: false,
  pendingItemsNotes: "",
};

function reportToForm(
  report: PartnerTechnicalServiceReportRow | null
): PartnerTechnicalServiceReportFormState {
  if (!report) return emptyTechnicalReportForm;

  return {
    serviceType: report.service_type ?? "",
    siteName: report.site_name ?? "",
    city: report.city ?? "",
    contactName: report.contact_name ?? "",
    serviceArea: report.service_area ?? "",
    systemServiced: report.system_serviced ?? "",
    externalTicketNumber: report.external_ticket_number ?? "",
    initialOperatingCondition: report.initial_operating_condition ?? "",
    reportedAlarmFailureOrEvent: report.reported_alarm_failure_or_event ?? "",
    workPerformed: report.work_performed ?? "",
    diagnosisCause: report.diagnosis_cause ?? "",
    correctiveActionsSolution: report.corrective_actions_solution ?? "",
    finalOperatingCondition: report.final_operating_condition ?? "",
    materialsToolsSpareParts: report.materials_tools_spare_parts ?? "",
    observationsRecommendations: report.observations_recommendations ?? "",
    receivedByName: report.received_by_name ?? "",
    hasPendingItems: report.has_pending_items ?? false,
    pendingItemsNotes: report.pending_items_notes ?? "",
  };
}

function cleanReportText(value: string) {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const MAX_PARTNER_TECHNICAL_REPORT_PHOTOS = 24;

function serializeTechnicalReportForm(
  form: PartnerTechnicalServiceReportFormState
) {
  return JSON.stringify(form);
}

function technicalReportFormsEqual(
  first: PartnerTechnicalServiceReportFormState,
  second: PartnerTechnicalServiceReportFormState
) {
  return serializeTechnicalReportForm(first) === serializeTechnicalReportForm(second);
}

function parseStoredTechnicalReportDraft(value: string | null) {
  if (!value) return null;

  try {
    const parsed = JSON.parse(value);
    const form = parsed?.form ?? parsed;

    if (!form || typeof form !== "object") return null;

    return {
      ...emptyTechnicalReportForm,
      ...form,
      hasPendingItems: Boolean(form.hasPendingItems),
    } as PartnerTechnicalServiceReportFormState;
  } catch {
    return null;
  }
}

function PartnerAssignedWorkOrderDetailInner() {
  const params = useParams<{ partnerAssignmentId: string }>();
  const partnerAssignmentId = params?.partnerAssignmentId;

  const { companyId, companyName, myRole, isLoadingCompany } = useActiveCompany();
  const { user } = useAuthState();

  const [row, setRow] = useState<PartnerVisibleWorkOrderRow | null>(null);
  const [updates, setUpdates] = useState<PartnerAssignmentUpdateRow[]>([]);
  const [technicians, setTechnicians] = useState<PartnerTechnicianRow[]>([]);
  const [selectedTechnicianId, setSelectedTechnicianId] = useState("");
  const [technicalReport, setTechnicalReport] =
    useState<PartnerTechnicalServiceReportRow | null>(null);
  const [technicalReportForm, setTechnicalReportForm] =
    useState<PartnerTechnicalServiceReportFormState>(emptyTechnicalReportForm);
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState(false);
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [loadingTechnicalReport, setLoadingTechnicalReport] = useState(false);
  const [savingTechnicalReport, setSavingTechnicalReport] = useState(false);
  const [assigningTechnician, setAssigningTechnician] = useState(false);
  const [updateType, setUpdateType] = useState<PartnerAssignmentUpdateType>("note");
  const [updateBody, setUpdateBody] = useState("");
  const [message, setMessage] = useState("");
  const [isTechnicalReportOpen, setIsTechnicalReportOpen] = useState(false);
  const [restoredTechnicalReportDraftKey, setRestoredTechnicalReportDraftKey] =
    useState("");

  const updateDraftKey = partnerAssignmentId
    ? `mr_partner_assignment_update_draft_${partnerAssignmentId}`
    : "";

  const technicalReportDraftKey = partnerAssignmentId
    ? `mr_partner_technical_report_draft_${partnerAssignmentId}`
    : "";

  const saveTechnicalReportDraftForPhotos = useCallback(async () => {
    if (!partnerAssignmentId) return null;

    const isAdminOrOwner =
      myRole === "owner" || myRole === "admin";
    const isAssignedTechnician =
      !!user?.id &&
      !!row?.assigned_technician_id &&
      row.assigned_technician_id === user.id;
    const hasEditableStatus =
      !!row && ["in_progress", "completed"].includes(row.assignment_status);

    if (!hasEditableStatus || (!isAdminOrOwner && !isAssignedTechnician)) {
      throw new Error(
        "You do not have permission to add photo evidence for this partner assignment."
      );
    }

    const savedReport = await upsertPartnerTechnicalServiceReport({
      partnerAssignmentId,
      serviceType: technicalReportForm.serviceType || null,
      siteName: cleanReportText(technicalReportForm.siteName),
      city: cleanReportText(technicalReportForm.city),
      contactName: cleanReportText(technicalReportForm.contactName),
      serviceArea: cleanReportText(technicalReportForm.serviceArea),
      systemServiced: cleanReportText(technicalReportForm.systemServiced),
      externalTicketNumber: cleanReportText(
        technicalReportForm.externalTicketNumber
      ),
      initialOperatingCondition: cleanReportText(
        technicalReportForm.initialOperatingCondition
      ),
      reportedAlarmFailureOrEvent: cleanReportText(
        technicalReportForm.reportedAlarmFailureOrEvent
      ),
      workPerformed: cleanReportText(technicalReportForm.workPerformed),
      diagnosisCause: cleanReportText(technicalReportForm.diagnosisCause),
      correctiveActionsSolution: cleanReportText(
        technicalReportForm.correctiveActionsSolution
      ),
      finalOperatingCondition: cleanReportText(
        technicalReportForm.finalOperatingCondition
      ),
      materialsToolsSpareParts: cleanReportText(
        technicalReportForm.materialsToolsSpareParts
      ),
      observationsRecommendations: cleanReportText(
        technicalReportForm.observationsRecommendations
      ),
      receivedByName: cleanReportText(technicalReportForm.receivedByName),
      hasPendingItems: technicalReportForm.hasPendingItems,
      pendingItemsNotes: cleanReportText(technicalReportForm.pendingItemsNotes),
    });

    setTechnicalReport(savedReport);
    setTechnicalReportForm(reportToForm(savedReport));

    if (technicalReportDraftKey) {
      window.localStorage.removeItem(technicalReportDraftKey);
      setRestoredTechnicalReportDraftKey("");
    }

    setMessage("Technical report draft created automatically for photo evidence.");

    return savedReport.partner_technical_service_report_id;
  }, [
    myRole,
    partnerAssignmentId,
    row,
    technicalReportDraftKey,
    technicalReportForm,
    user?.id,
  ]);

  const {
    photos: technicalReportPhotos,
    activePhotoTab: technicalReportPhotoTab,
    setActivePhotoTab: setTechnicalReportPhotoTab,
    uploadingPhoto: uploadingTechnicalReportPhoto,
    photoError: technicalReportPhotoError,
    refreshPhotos: refreshTechnicalReportPhotos,
    handlePhotoUpload: handleTechnicalReportPhotoUpload,
    handleDeletePhoto: handleTechnicalReportPhotoDelete,
    setSelectedPhotoId: setSelectedTechnicalReportPhotoId,
  } = usePartnerTechnicalReportPhotos({
    partnerAssignmentId: partnerAssignmentId ?? "",
    partnerCompanyId: row?.partner_company_id ?? companyId,
    reportId: technicalReport?.partner_technical_service_report_id ?? null,
    userId: user?.id ?? null,
    maxPhotosPerReport: MAX_PARTNER_TECHNICAL_REPORT_PHOTOS,
    ensureReportId: saveTechnicalReportDraftForPhotos,
  });

  const loadRow = useCallback(async () => {
    if (!companyId || !partnerAssignmentId) return;

    setLoading(true);
    setMessage("");

    try {
      const { data, error } = await fetchPartnerVisibleWorkOrderByAssignment(
        companyId,
        partnerAssignmentId
      );

      if (error) throw error;

      setRow(data);

      if (!data) {
        setUpdates([]);
        setTechnicalReport(null);
        setTechnicalReportForm(emptyTechnicalReportForm);
        setMessage("Partner assignment not found or not accessible for this company.");
        return;
      }

      const updatesResult = await fetchPartnerAssignmentUpdates(partnerAssignmentId);

      if (updatesResult.error) {
        setUpdates([]);
        setMessage(
          updatesResult.error.message ??
            "Partner assignment detail loaded, but updates could not be loaded."
        );
        return;
      }

      setUpdates((updatesResult.data ?? []) as PartnerAssignmentUpdateRow[]);
      setSelectedTechnicianId(data.assigned_technician_id ?? "");

      setLoadingTechnicalReport(true);

      try {
        const report = await fetchPartnerTechnicalServiceReport(partnerAssignmentId);
        setTechnicalReport(report);

        const savedForm = reportToForm(report);
        const localDraftForm = parseStoredTechnicalReportDraft(
          technicalReportDraftKey
            ? window.localStorage.getItem(technicalReportDraftKey)
            : null
        );

        if (
          localDraftForm &&
          !technicalReportFormsEqual(localDraftForm, savedForm)
        ) {
          setTechnicalReportForm(localDraftForm);
          setIsTechnicalReportOpen(true);
          setMessage((previous) =>
            previous ||
            "Unsaved technical report draft restored from this device."
          );
        } else {
          setTechnicalReportForm(savedForm);
        }
      } catch (reportError: any) {
        console.warn(
          "[PartnerAssignedWorkOrderDetail] technical report warning",
          reportError
        );
        setTechnicalReport(null);
        setTechnicalReportForm(emptyTechnicalReportForm);
        setMessage(
          reportError?.message ??
            "Partner assignment loaded, but the technical report could not be loaded."
        );
      } finally {
        setLoadingTechnicalReport(false);
      }
    } catch (error: any) {
      console.warn("[PartnerAssignedWorkOrderDetail] load warning", error);
      setRow(null);
      setUpdates([]);
      setTechnicalReport(null);
      setTechnicalReportForm(emptyTechnicalReportForm);
      setMessage(error?.message ?? "Could not load partner assignment detail.");
    } finally {
      setLoading(false);
    }
  }, [companyId, partnerAssignmentId, technicalReportDraftKey]);

  useEffect(() => {
    if (!isLoadingCompany && companyId && partnerAssignmentId) {
      loadRow();
    }
  }, [companyId, isLoadingCompany, loadRow, partnerAssignmentId]);

  useEffect(() => {
    if (technicalReport?.partner_technical_service_report_id) {
      refreshTechnicalReportPhotos().catch((error) => {
        console.warn(
          "[PartnerAssignedWorkOrderDetail] technical report photos warning",
          error
        );
      });
    }
  }, [refreshTechnicalReportPhotos, technicalReport?.partner_technical_service_report_id]);

  useEffect(() => {
    async function loadTechnicians() {
      if (!companyId) return;

      const { data, error } = await fetchPartnerCompanyTechnicians(companyId);

      if (error) {
        console.warn("[PartnerAssignedWorkOrderDetail] technicians warning", error);
        setTechnicians([]);
        return;
      }

      setTechnicians((data ?? []) as PartnerTechnicianRow[]);
    }

    if (!isLoadingCompany && companyId) {
      loadTechnicians();
    }
  }, [companyId, isLoadingCompany]);

  useEffect(() => {
    if (!updateDraftKey) return;

    try {
      const rawDraft = window.localStorage.getItem(updateDraftKey);
      if (!rawDraft) return;

      const parsedDraft = JSON.parse(rawDraft) as {
        updateType?: PartnerAssignmentUpdateType;
        body?: string;
      };

      if (
        parsedDraft.updateType &&
        ["note", "completion_note", "issue", "delay", "clarification", "material_note"].includes(
          parsedDraft.updateType
        )
      ) {
        setUpdateType(parsedDraft.updateType);
      }

      if (typeof parsedDraft.body === "string") {
        setUpdateBody(parsedDraft.body);
      }
    } catch {
      window.localStorage.removeItem(updateDraftKey);
    }
  }, [updateDraftKey]);

  useEffect(() => {
    if (!updateDraftKey) return;

    try {
      if (updateBody.trim().length === 0 && updateType === "note") {
        window.localStorage.removeItem(updateDraftKey);
        return;
      }

      window.localStorage.setItem(
        updateDraftKey,
        JSON.stringify({
          updateType,
          body: updateBody,
          savedAt: new Date().toISOString(),
        })
      );
    } catch {
      // Local draft persistence is a UX enhancement only.
    }
  }, [updateBody, updateDraftKey, updateType]);

  const canManagePartnerWorkflow =
    myRole === "owner" || myRole === "admin";

  const canManageTechnicianAssignment = canManagePartnerWorkflow;

  const isCurrentAssignedTechnician =
    !!user?.id &&
    !!row?.assigned_technician_id &&
    row.assigned_technician_id === user.id;

  const canExecutePartnerWork =
    canManagePartnerWorkflow || isCurrentAssignedTechnician;

  const handleRespond = useCallback(
    async (response: "accepted" | "cancelled") => {
      if (!partnerAssignmentId) return;

      if (!canManagePartnerWorkflow) {
        setMessage("Only your company owner or admin can accept or decline partner work.");
        return;
      }

      setActing(true);
      setMessage("");

      try {
        const { error } = await respondToWorkOrderPartnerAssignment({
          partnerAssignmentId,
          response,
        });

        if (error) {
          setMessage(error.message);
          return;
        }

        setMessage(
          response === "accepted"
            ? "Assignment accepted."
            : "Assignment declined."
        );

        await loadRow();
      } catch (error: any) {
        setMessage(error?.message ?? "Could not update partner assignment.");
      } finally {
        setActing(false);
      }
    },
    [canManagePartnerWorkflow, loadRow, partnerAssignmentId]
  );

  const handleAdvance = useCallback(
    async (nextStatus: "in_progress" | "completed") => {
      if (!partnerAssignmentId) return;

      if (!canExecutePartnerWork) {
        setMessage(
          "This partner work must be assigned to you before you can start or complete it."
        );
        return;
      }

      setActing(true);
      setMessage("");

      try {
        const { error } = await advanceWorkOrderPartnerAssignment({
          partnerAssignmentId,
          nextStatus,
        });

        if (error) {
          setMessage(error.message);
          return;
        }

        setMessage(
          nextStatus === "in_progress"
            ? "Partner work started."
            : "Partner work marked completed."
        );

        await loadRow();
      } catch (error: any) {
        setMessage(error?.message ?? "Could not update partner execution status.");
      } finally {
        setActing(false);
      }
    },
    [canExecutePartnerWork, loadRow, partnerAssignmentId]
  );

  const handleAssignTechnician = useCallback(async () => {
    if (!partnerAssignmentId || !selectedTechnicianId) return;

    if (!canManageTechnicianAssignment) {
      setMessage("Only your company owner or admin can assign technicians.");
      return;
    }

    const technicianExists = technicians.some(
      (technician) =>
        technician.user_id === selectedTechnicianId &&
        technician.role === "tech"
    );

    if (!technicianExists) {
      setMessage("Select an active technician from your company.");
      return;
    }

    setAssigningTechnician(true);
    setMessage("");

    try {
      const { error } = await assignPartnerAssignmentTechnician({
        partnerAssignmentId,
        assignedTechnicianId: selectedTechnicianId,
      });

      if (error) {
        setMessage(error.message);
        return;
      }

      setMessage("Internal technician assigned.");
      await loadRow();
    } catch (error: any) {
      setMessage(error?.message ?? "Could not assign internal technician.");
    } finally {
      setAssigningTechnician(false);
    }
  }, [
    canManageTechnicianAssignment,
    loadRow,
    partnerAssignmentId,
    selectedTechnicianId,
    technicians,
  ]);

  const handleClearTechnician = useCallback(async () => {
    if (!partnerAssignmentId) return;

    if (!canManageTechnicianAssignment) {
      setMessage("Only your company owner or admin can clear technician assignments.");
      return;
    }

    setAssigningTechnician(true);
    setMessage("");

    try {
      const { error } = await clearPartnerAssignmentTechnician({
        partnerAssignmentId,
      });

      if (error) {
        setMessage(error.message);
        return;
      }

      setSelectedTechnicianId("");
      setMessage("Internal technician assignment cleared.");
      await loadRow();
    } catch (error: any) {
      setMessage(error?.message ?? "Could not clear internal technician.");
    } finally {
      setAssigningTechnician(false);
    }
  }, [canManageTechnicianAssignment, loadRow, partnerAssignmentId]);

  const handleCreateUpdate = useCallback(async () => {
    if (!partnerAssignmentId) return;

    setSavingUpdate(true);
    setMessage("");

    try {
      const { error } = await createPartnerAssignmentUpdate({
        partnerAssignmentId,
        updateType,
        body: updateBody,
      });

      if (error) {
        setMessage(error.message);
        return;
      }

      setUpdateBody("");
      setUpdateType("note");

      if (updateDraftKey) {
        window.localStorage.removeItem(updateDraftKey);
      }

      setMessage("Partner update added.");
      await loadRow();
    } catch (error: any) {
      setMessage(error?.message ?? "Could not add partner update.");
    } finally {
      setSavingUpdate(false);
    }
  }, [loadRow, partnerAssignmentId, updateBody, updateDraftKey, updateType]);

  const requiresWorkStartBeforeReporting =
    row?.assignment_status === "accepted";

  const hasEditableTechnicalReportStatus = row
    ? ["in_progress", "completed"].includes(row.assignment_status)
    : false;

  const canEditTechnicalReport =
    hasEditableTechnicalReportStatus &&
    (canManageTechnicianAssignment || isCurrentAssignedTechnician);

  const savedTechnicalReportForm = reportToForm(technicalReport);
  const hasUnsavedTechnicalReportChanges =
    canEditTechnicalReport &&
    !technicalReportFormsEqual(technicalReportForm, savedTechnicalReportForm);

  useEffect(() => {
    if (
      !technicalReportDraftKey ||
      !row ||
      loadingTechnicalReport ||
      restoredTechnicalReportDraftKey === technicalReportDraftKey
    ) {
      return;
    }

    const draftForm = parseStoredTechnicalReportDraft(
      window.localStorage.getItem(technicalReportDraftKey)
    );

    if (draftForm && !technicalReportFormsEqual(draftForm, savedTechnicalReportForm)) {
      setTechnicalReportForm(draftForm);
      setIsTechnicalReportOpen(true);
      setMessage((previous) =>
        previous || "Unsaved technical report draft restored from this device."
      );
    }

    setRestoredTechnicalReportDraftKey(technicalReportDraftKey);
  }, [
    loadingTechnicalReport,
    restoredTechnicalReportDraftKey,
    row,
    savedTechnicalReportForm,
    technicalReportDraftKey,
  ]);

  useEffect(() => {
    if (!hasUnsavedTechnicalReportChanges) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasUnsavedTechnicalReportChanges]);

  const persistTechnicalReportDraft = useCallback(
    (form: PartnerTechnicalServiceReportFormState) => {
      if (!technicalReportDraftKey) return;

      try {
        window.localStorage.setItem(
          technicalReportDraftKey,
          JSON.stringify({
            form,
            updatedAt: new Date().toISOString(),
          })
        );
      } catch {
        // Keep the form usable even if localStorage is unavailable.
      }
    },
    [technicalReportDraftKey]
  );

  const updateTechnicalReportForm = useCallback(
    (patch: Partial<PartnerTechnicalServiceReportFormState>) => {
      setTechnicalReportForm((previous) => {
        const next = {
          ...previous,
          ...patch,
        };

        persistTechnicalReportDraft(next);
        return next;
      });
    },
    [persistTechnicalReportDraft]
  );

  const handleSaveTechnicalReport = useCallback(async () => {
    if (!partnerAssignmentId) return;

    if (!canEditTechnicalReport) {
      setMessage(
        "You do not have permission to edit this technical report for the current assignment."
      );
      return;
    }

    setSavingTechnicalReport(true);
    setMessage("");

    try {
      const savedReport = await upsertPartnerTechnicalServiceReport({
        partnerAssignmentId,
        serviceType: technicalReportForm.serviceType || null,
        siteName: cleanReportText(technicalReportForm.siteName),
        city: cleanReportText(technicalReportForm.city),
        contactName: cleanReportText(technicalReportForm.contactName),
        serviceArea: cleanReportText(technicalReportForm.serviceArea),
        systemServiced: cleanReportText(technicalReportForm.systemServiced),
        externalTicketNumber: cleanReportText(
          technicalReportForm.externalTicketNumber
        ),
        initialOperatingCondition: cleanReportText(
          technicalReportForm.initialOperatingCondition
        ),
        reportedAlarmFailureOrEvent: cleanReportText(
          technicalReportForm.reportedAlarmFailureOrEvent
        ),
        workPerformed: cleanReportText(technicalReportForm.workPerformed),
        diagnosisCause: cleanReportText(technicalReportForm.diagnosisCause),
        correctiveActionsSolution: cleanReportText(
          technicalReportForm.correctiveActionsSolution
        ),
        finalOperatingCondition: cleanReportText(
          technicalReportForm.finalOperatingCondition
        ),
        materialsToolsSpareParts: cleanReportText(
          technicalReportForm.materialsToolsSpareParts
        ),
        observationsRecommendations: cleanReportText(
          technicalReportForm.observationsRecommendations
        ),
        receivedByName: cleanReportText(technicalReportForm.receivedByName),
        hasPendingItems: technicalReportForm.hasPendingItems,
        pendingItemsNotes: cleanReportText(technicalReportForm.pendingItemsNotes),
      });

      setTechnicalReport(savedReport);
      setTechnicalReportForm(reportToForm(savedReport));

      if (technicalReportDraftKey) {
        window.localStorage.removeItem(technicalReportDraftKey);
        setRestoredTechnicalReportDraftKey("");
      }

      await refreshTechnicalReportPhotos();
      setMessage("Technical service report saved.");
    } catch (error: any) {
      setMessage(error?.message ?? "Could not save technical service report.");
    } finally {
      setSavingTechnicalReport(false);
    }
  }, [
    canEditTechnicalReport,
    partnerAssignmentId,
    refreshTechnicalReportPhotos,
    technicalReportDraftKey,
    technicalReportForm,
  ]);

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", paddingBottom: 32 }}>
      <section
        style={{
          marginBottom: 16,
        }}
      >
        <Link
          href="/work-orders/partner-assigned"
          style={{
            display: "inline-flex",
            color: MR_THEME.colors.primary,
            fontWeight: 900,
            textDecoration: "none",
            fontSize: 13,
            marginBottom: 12,
          }}
        >
          ← Back to assigned Work Orders
        </Link>

        <div
          style={{
            fontSize: 12,
            fontWeight: 950,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            color: MR_THEME.colors.textMuted,
            marginBottom: 6,
          }}
        >
          Partner Work Detail
        </div>

        <h1
          style={{
            margin: 0,
            fontSize: 30,
            lineHeight: 1.1,
            color: MR_THEME.colors.textPrimary,
            letterSpacing: "-0.02em",
          }}
        >
          {row?.work_order_number ?? "Assigned Work Order"}
        </h1>

        <p
          style={{
            margin: "8px 0 0",
            color: MR_THEME.colors.textSecondary,
            fontSize: 14,
            maxWidth: 760,
            lineHeight: 1.45,
          }}
        >
          Operational work assigned to {companyName || "this partner company"}. This
          view hides prices, invoices, margins, and customer billing information.
        </p>
      </section>

      {message ? (
        <div
          style={{
            border: `1px solid ${MR_THEME.colors.border}`,
            background: MR_THEME.colors.cardBgSoft,
            color: MR_THEME.colors.textPrimary,
            borderRadius: MR_THEME.radius.card,
            padding: 14,
            marginBottom: 16,
            fontWeight: 700,
          }}
        >
          {message}
        </div>
      ) : null}

      {loading ? (
        <section
          style={{
            border: `1px solid ${MR_THEME.colors.border}`,
            background: MR_THEME.colors.cardBg,
            borderRadius: MR_THEME.radius.card,
            padding: 18,
          }}
        >
          Loading partner assignment detail...
        </section>
      ) : !row ? (
        <section
          style={{
            border: `1px solid ${MR_THEME.colors.border}`,
            background: MR_THEME.colors.cardBg,
            borderRadius: MR_THEME.radius.card,
            padding: 18,
          }}
        >
          <h2 style={{ margin: 0, color: MR_THEME.colors.textPrimary }}>
            Assignment not available
          </h2>
          <p style={{ margin: "8px 0 0", color: MR_THEME.colors.textSecondary }}>
            This assignment may not exist, may have been declined, or may not be visible
            to this partner company.
          </p>
        </section>
      ) : (
        <section
          style={{
            border: `1px solid ${MR_THEME.colors.border}`,
            background: MR_THEME.colors.cardBg,
            borderRadius: MR_THEME.radius.card,
            overflow: "hidden",
            boxShadow: MR_THEME.shadows.card,
          }}
        >
          <div
            style={{
              padding: 18,
              borderBottom: `1px solid ${MR_THEME.colors.border}`,
              background: MR_THEME.colors.cardBg,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 16,
                flexWrap: "wrap",
                alignItems: "flex-start",
              }}
            >
              <div style={{ minWidth: 0, flex: "1 1 520px" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                    marginBottom: 10,
                  }}
                >
                  <span
                    style={{
                      padding: "5px 10px",
                      borderRadius: MR_THEME.radius.pill,
                      background: MR_THEME.colors.primarySoft,
                      color: MR_THEME.colors.primary,
                      fontSize: 12,
                      fontWeight: 950,
                      lineHeight: 1,
                    }}
                  >
                    {row.work_order_number || "Work Order"}
                  </span>

                  {(() => {
                    const statusMeta = getPartnerStatusMeta(row.assignment_status);

                    return (
                      <span
                        style={{
                          padding: "5px 10px",
                          borderRadius: MR_THEME.radius.pill,
                          background: statusMeta.background,
                          color: statusMeta.color,
                          fontSize: 12,
                          fontWeight: 950,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          lineHeight: 1,
                        }}
                      >
                        {statusMeta.label}
                      </span>
                    );
                  })()}

                  <span
                    style={{
                      padding: "5px 10px",
                      borderRadius: MR_THEME.radius.pill,
                      background: MR_THEME.colors.cardBgSoft,
                      color: MR_THEME.colors.textSecondary,
                      border: `1px solid ${MR_THEME.colors.border}`,
                      fontSize: 12,
                      fontWeight: 850,
                      lineHeight: 1,
                    }}
                  >
                    WO status: {row.work_order_status}
                  </span>
                </div>

                <h2
                  style={{
                    margin: 0,
                    fontSize: 24,
                    lineHeight: 1.15,
                    color: MR_THEME.colors.textPrimary,
                    fontWeight: 950,
                    letterSpacing: "-0.02em",
                  }}
                >
                  {row.job_type || "Assigned work"}
                </h2>

                <div
                  style={{
                    marginTop: 6,
                    color: MR_THEME.colors.textSecondary,
                    fontSize: 13,
                    fontWeight: 800,
                    lineHeight: 1.4,
                  }}
                >
                  {row.service_address || "No service address provided"}
                </div>

                <p
                  style={{
                    margin: "10px 0 0",
                    color: MR_THEME.colors.textSecondary,
                    fontSize: 14,
                    lineHeight: 1.5,
                    maxWidth: 780,
                  }}
                >
                  {row.description || "No description provided."}
                </p>
              </div>

              <button
                type="button"
                onClick={loadRow}
                disabled={loading}
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  background: MR_THEME.colors.cardBgSoft,
                  color: MR_THEME.colors.textPrimary,
                  borderRadius: MR_THEME.radius.control,
                  padding: "10px 14px",
                  fontSize: 13,
                  fontWeight: 900,
                  cursor: loading ? "not-allowed" : "pointer",
                  opacity: loading ? 0.65 : 1,
                  alignSelf: "flex-start",
                }}
              >
                {loading ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 12,
              padding: 18,
              borderBottom: `1px solid ${MR_THEME.colors.border}`,
              color: MR_THEME.colors.textPrimary,
            }}
          >
            {[
              ["Priority", row.priority],
              ["Scheduled", formatDate(row.scheduled_for, "Not scheduled")],
              ["Address", row.service_address || "Not provided"],
              ["Assigned", formatDate(row.assigned_at)],
            ].map(([label, value]) => (
              <div key={label}>
                <div
                  style={{
                    color: MR_THEME.colors.textMuted,
                    fontSize: 12,
                    fontWeight: 900,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    marginBottom: 4,
                  }}
                >
                  {label}
                </div>
                <div
                  style={{
                    color: MR_THEME.colors.textPrimary,
                    fontSize: 14,
                    fontWeight: 750,
                    lineHeight: 1.4,
                  }}
                >
                  {value}
                </div>
              </div>
            ))}
          </div>

          <div style={{ padding: 18, borderBottom: `1px solid ${MR_THEME.colors.border}` }}>
            <h3 style={{ margin: "0 0 8px", color: MR_THEME.colors.textPrimary }}>
              Partner scope
            </h3>

            <p
              style={{
                margin: 0,
                color: MR_THEME.colors.textPrimary,
                fontWeight: 800,
              }}
            >
              {row.scope_summary || "No scope summary provided."}
            </p>

            <h3 style={{ margin: "18px 0 8px", color: MR_THEME.colors.textPrimary }}>
              Partner instructions
            </h3>

            <p
              style={{
                margin: 0,
                color: MR_THEME.colors.textSecondary,
                lineHeight: 1.5,
              }}
            >
              {row.partner_instructions || "No partner instructions provided."}
            </p>
          </div>

          <div
            style={{
              padding: 18,
              borderBottom: `1px solid ${MR_THEME.colors.border}`,
              background: MR_THEME.colors.cardBgSoft,
            }}
          >
            <div
              style={{
                display: "grid",
                gap: 16,
              }}
            >
              <section>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    marginBottom: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div
                      style={{
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 14,
                        fontWeight: 950,
                        marginBottom: 3,
                      }}
                    >
                      Partner execution timeline
                    </div>
                    <div
                      style={{
                        color: MR_THEME.colors.textSecondary,
                        fontSize: 12,
                        fontWeight: 750,
                        lineHeight: 1.4,
                      }}
                    >
                      Track when the partner accepted, started, completed, and was approved.
                    </div>
                  </div>

                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: MR_THEME.radius.pill,
                      background: MR_THEME.colors.cardBg,
                      border: `1px solid ${MR_THEME.colors.border}`,
                      color: MR_THEME.colors.textSecondary,
                      fontSize: 12,
                      fontWeight: 900,
                      padding: "6px 10px",
                      lineHeight: 1,
                    }}
                  >
                    Duration: {formatExecutionDuration(row.started_at, row.completed_at)}
                  </span>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                    gap: 8,
                  }}
                >
                  {[
                    ["Accepted", row.accepted_at],
                    ["Started", row.started_at],
                    ["Completed", row.completed_at],
                    ["Approved", row.approved_at],
                  ].map(([label, value]) => {
                    const isDone = Boolean(value);

                    return (
                      <div
                        key={label}
                        style={{
                          border: `1px solid ${isDone ? "#bbf7d0" : MR_THEME.colors.border}`,
                          background: isDone ? "#f0fdf4" : MR_THEME.colors.cardBg,
                          borderRadius: MR_THEME.radius.control,
                          padding: "10px 11px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 7,
                            marginBottom: 5,
                          }}
                        >
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 999,
                              background: isDone ? "#22c55e" : MR_THEME.colors.border,
                              flexShrink: 0,
                            }}
                          />

                          <div
                            style={{
                              color: MR_THEME.colors.textMuted,
                              fontSize: 11,
                              fontWeight: 950,
                              textTransform: "uppercase",
                              letterSpacing: "0.06em",
                            }}
                          >
                            {label}
                          </div>
                        </div>

                        <div
                          style={{
                            color: isDone
                              ? MR_THEME.colors.textPrimary
                              : MR_THEME.colors.textSecondary,
                            fontSize: 13,
                            fontWeight: 800,
                            lineHeight: 1.35,
                          }}
                        >
                          {formatDate(value, "—")}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  background: MR_THEME.colors.cardBg,
                  borderRadius: MR_THEME.radius.card,
                  padding: 14,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                    marginBottom: 12,
                  }}
                >
                  <div>
                    <div
                      style={{
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 14,
                        fontWeight: 950,
                        marginBottom: 3,
                      }}
                    >
                      Internal technician
                    </div>

                    <div
                      style={{
                        color: MR_THEME.colors.textSecondary,
                        fontSize: 12,
                        fontWeight: 750,
                        lineHeight: 1.4,
                        maxWidth: 720,
                      }}
                    >
                      {canManageTechnicianAssignment
                        ? "Assign this partner work to one of your own team members. The provider can see the operational assignment, but cannot manage your technician."
                        : "This partner work can only be assigned by your company owner or admin. As a technician, you can execute the work and complete the technical report only when it is assigned to you."}
                    </div>
                  </div>

                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: MR_THEME.radius.pill,
                      background: row.assigned_technician_id ? "#dcfce7" : MR_THEME.colors.cardBgSoft,
                      color: row.assigned_technician_id ? "#15803d" : MR_THEME.colors.textSecondary,
                      border: row.assigned_technician_id
                        ? "1px solid #bbf7d0"
                        : `1px solid ${MR_THEME.colors.border}`,
                      fontSize: 11,
                      fontWeight: 950,
                      padding: "6px 10px",
                      textTransform: "uppercase",
                      lineHeight: 1,
                    }}
                  >
                    {row.assigned_technician_id ? "Assigned" : "Unassigned"}
                  </span>
                </div>

                <div
                  style={{
                    padding: "12px 13px",
                    borderRadius: MR_THEME.radius.control,
                    background: MR_THEME.colors.cardBgSoft,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    marginBottom: canManageTechnicianAssignment ? 12 : 0,
                  }}
                >
                  <div
                    style={{
                      color: MR_THEME.colors.textMuted,
                      fontSize: 11,
                      fontWeight: 950,
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      marginBottom: 4,
                    }}
                  >
                    Current assignment
                  </div>

                  <div
                    style={{
                      color: MR_THEME.colors.textPrimary,
                      fontSize: 14,
                      fontWeight: 900,
                      lineHeight: 1.4,
                    }}
                  >
                    {row.assigned_technician_name || "Not assigned"}
                    {row.assigned_technician_at ? (
                      <span
                        style={{
                          color: MR_THEME.colors.textSecondary,
                          fontWeight: 750,
                        }}
                      >
                        {" "}
                        · Assigned {formatDate(row.assigned_technician_at)}
                      </span>
                    ) : null}
                    {!canManageTechnicianAssignment && isCurrentAssignedTechnician ? (
                      <span
                        style={{
                          color: MR_THEME.colors.primary,
                          fontWeight: 900,
                        }}
                      >
                        {" "}
                        · Assigned to you
                      </span>
                    ) : null}
                  </div>
                </div>

                {canManageTechnicianAssignment ? (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(220px, 1fr) auto auto",
                      gap: 10,
                      alignItems: "end",
                    }}
                  >
                    <label
                      style={{
                        display: "grid",
                        gap: 6,
                        fontSize: 13,
                        fontWeight: 800,
                        color: MR_THEME.colors.textPrimary,
                      }}
                    >
                      Technician
                      <select
                        value={selectedTechnicianId}
                        onChange={(event) => setSelectedTechnicianId(event.target.value)}
                        disabled={assigningTechnician || technicians.length === 0}
                        style={{
                          minHeight: 40,
                          borderRadius: MR_THEME.radius.control,
                          border: `1px solid ${MR_THEME.colors.border}`,
                          padding: "0 10px",
                          color: MR_THEME.colors.textPrimary,
                          background: "#ffffff",
                          fontWeight: 700,
                        }}
                      >
                        <option value="">
                          {technicians.length === 0
                            ? "No technicians available"
                            : "Select technician"}
                        </option>
                        {technicians.map((technician) => (
                          <option key={technician.user_id} value={technician.user_id}>
                            {(technician.full_name || "Unnamed team member") +
                              ` (${technician.role})`}
                          </option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={handleAssignTechnician}
                      disabled={
                        assigningTechnician ||
                        !selectedTechnicianId ||
                        selectedTechnicianId === (row.assigned_technician_id ?? "")
                      }
                      style={{
                        border: `1px solid ${MR_THEME.colors.primary}`,
                        background: MR_THEME.colors.primary,
                        color: "#ffffff",
                        borderRadius: MR_THEME.radius.control,
                        padding: "9px 12px",
                        fontSize: 13,
                        fontWeight: 900,
                        cursor:
                          assigningTechnician ||
                          !selectedTechnicianId ||
                          selectedTechnicianId === (row.assigned_technician_id ?? "")
                            ? "not-allowed"
                            : "pointer",
                        opacity:
                          assigningTechnician ||
                          !selectedTechnicianId ||
                          selectedTechnicianId === (row.assigned_technician_id ?? "")
                            ? 0.65
                            : 1,
                      }}
                    >
                      {assigningTechnician ? "Saving..." : "Assign"}
                    </button>

                    <button
                      type="button"
                      onClick={handleClearTechnician}
                      disabled={assigningTechnician || !row.assigned_technician_id}
                      style={{
                        border: `1px solid ${MR_THEME.colors.border}`,
                        background: MR_THEME.colors.cardBgSoft,
                        color: MR_THEME.colors.textSecondary,
                        borderRadius: MR_THEME.radius.control,
                        padding: "9px 12px",
                        fontSize: 13,
                        fontWeight: 900,
                        cursor:
                          assigningTechnician || !row.assigned_technician_id
                            ? "not-allowed"
                            : "pointer",
                        opacity: assigningTechnician || !row.assigned_technician_id ? 0.65 : 1,
                      }}
                    >
                      Clear
                    </button>
                  </div>
                ) : null}
              </section>
            </div>
          </div>

          <div
            style={{
              padding: 18,
              borderBottom: `1px solid ${MR_THEME.colors.border}`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 12,
                marginBottom: 10,
              }}
            >
              <div>
                <h3
                  style={{
                    margin: "0 0 6px",
                    color: MR_THEME.colors.textPrimary,
                  }}
                >
                  Technical service report
                </h3>

                <p
                  style={{
                    margin: 0,
                    color: MR_THEME.colors.textSecondary,
                    fontSize: 13,
                    lineHeight: 1.5,
                  }}
                >
                  Record the technical execution details for this partner work.
                  This report is separate from pricing, invoices, and billing.
                </p>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  justifyContent: "flex-end",
                }}
              >
                <span
                  style={{
                    borderRadius: 999,
                    background: MR_THEME.colors.cardBgSoft,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    color: MR_THEME.colors.textSecondary,
                    fontSize: 11,
                    fontWeight: 900,
                    padding: "5px 8px",
                    textTransform: "uppercase",
                    whiteSpace: "nowrap",
                  }}
                >
                  {technicalReport?.status ?? "draft"}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setIsTechnicalReportOpen((previous) => !previous)
                  }
                  style={{
                    border: `1px solid ${MR_THEME.colors.primary}`,
                    background: isTechnicalReportOpen
                      ? MR_THEME.colors.cardBg
                      : MR_THEME.colors.primary,
                    color: isTechnicalReportOpen
                      ? MR_THEME.colors.primary
                      : "#ffffff",
                    borderRadius: MR_THEME.radius.control,
                    padding: "7px 11px",
                    fontSize: 12,
                    fontWeight: 900,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {isTechnicalReportOpen ? "Hide report" : "Open report"}
                </button>
              </div>
            </div>

            {requiresWorkStartBeforeReporting ? (
              <div
                style={{
                  border: `1px solid ${MR_THEME.colors.warning}`,
                  background: "#fff7ed",
                  borderRadius: MR_THEME.radius.control,
                  padding: 14,
                  color: MR_THEME.colors.textPrimary,
                  fontSize: 13,
                  lineHeight: 1.5,
                  fontWeight: 850,
                  marginBottom: 12,
                }}
              >
                Start work is required before completing this report. Press
                <strong> Start work</strong> first; then the technical report,
                evidence photos, and completion action will be available.
              </div>
            ) : null}

            {!isTechnicalReportOpen ? (
              <div
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  background: MR_THEME.colors.cardBgSoft,
                  borderRadius: MR_THEME.radius.control,
                  padding: 14,
                  color: MR_THEME.colors.textSecondary,
                  fontSize: 13,
                  lineHeight: 1.5,
                  fontWeight: 750,
                }}
              >
                The technical report is collapsed to keep this page easier to scan.
                Open it when you need to fill service details, attach evidence photos,
                or review the saved report.
              </div>
            ) : null}

            <div
              style={{
                display: isTechnicalReportOpen ? "block" : "none",
              }}
            >
              {hasUnsavedTechnicalReportChanges ? (
                <div
                  style={{
                    background: "#fff7ed",
                    border: `1px solid ${MR_THEME.colors.warning}`,
                    borderRadius: MR_THEME.radius.control,
                    color: MR_THEME.colors.textPrimary,
                    fontSize: 13,
                    fontWeight: 850,
                    lineHeight: 1.5,
                    marginBottom: 14,
                    padding: 12,
                  }}
                >
                  Unsaved draft is protected on this device. Use Save technical
                  report to store it permanently.
                </div>
              ) : null}

              {!canEditTechnicalReport ? (
              <div
                style={{
                  background: MR_THEME.colors.cardBgSoft,
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  color: MR_THEME.colors.textSecondary,
                  fontSize: 13,
                  lineHeight: 1.5,
                  marginBottom: 14,
                  padding: 12,
                }}
              >
                {requiresWorkStartBeforeReporting ? (
                  <>
                    Start this work order before reporting technical work. The
                    technical report and photo evidence are unlocked after the
                    work is in progress.
                  </>
                ) : !hasEditableTechnicalReportStatus ? (
                  <>
                    This report can be edited while the partner work is in
                    progress or completed. Current status:{" "}
                    <strong style={{ color: MR_THEME.colors.textPrimary }}>
                      {statusLabel(row?.assignment_status)}
                    </strong>
                    .
                  </>
                ) : !canManageTechnicianAssignment && !isCurrentAssignedTechnician ? (
                  <>
                    This report is locked because this partner work is not assigned
                    to you. Ask your company owner or admin to assign it to you
                    before completing the technical report.
                  </>
                ) : (
                  <>This report is currently locked.</>
                )}
              </div>
            ) : null}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 12,
                marginBottom: 12,
              }}
            >
              <label
                style={{
                  display: "grid",
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 800,
                  color: MR_THEME.colors.textPrimary,
                }}
              >
                Service type
                <select
                  value={technicalReportForm.serviceType}
                  onChange={(event) =>
                    updateTechnicalReportForm({
                      serviceType: event.target.value as PartnerTechnicalServiceType | "",
                    })
                  }
                  disabled={!canEditTechnicalReport || savingTechnicalReport}
                  style={{
                    minHeight: 40,
                    borderRadius: MR_THEME.radius.control,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    padding: "0 10px",
                    color: MR_THEME.colors.textPrimary,
                    background: "#ffffff",
                    fontWeight: 700,
                  }}
                >
                  <option value="">Select type</option>
                  <option value="preventive_maintenance">
                    Preventive maintenance
                  </option>
                  <option value="corrective_maintenance">
                    Corrective maintenance
                  </option>
                  <option value="technical_assistance">
                    Technical assistance
                  </option>
                  <option value="emergency_attention">
                    Emergency attention
                  </option>
                </select>
              </label>

              {[
                ["Site", "siteName"],
                ["City", "city"],
                ["Contact", "contactName"],
                ["Area / Room", "serviceArea"],
                ["System", "systemServiced"],
                ["External ticket", "externalTicketNumber"],
                ["Received by", "receivedByName"],
              ].map(([label, field]) => (
                <label
                  key={field}
                  style={{
                    display: "grid",
                    gap: 6,
                    fontSize: 13,
                    fontWeight: 800,
                    color: MR_THEME.colors.textPrimary,
                  }}
                >
                  {label}
                  <input
                    value={
                      technicalReportForm[
                        field as keyof PartnerTechnicalServiceReportFormState
                      ] as string
                    }
                    onChange={(event) =>
                      updateTechnicalReportForm({
                        [field]: event.target.value,
                      } as Partial<PartnerTechnicalServiceReportFormState>)
                    }
                    disabled={!canEditTechnicalReport || savingTechnicalReport}
                    style={{
                      minHeight: 40,
                      borderRadius: MR_THEME.radius.control,
                      border: `1px solid ${MR_THEME.colors.border}`,
                      padding: "0 10px",
                      color: MR_THEME.colors.textPrimary,
                      background: "#ffffff",
                      fontWeight: 700,
                    }}
                  />
                </label>
              ))}
            </div>

            <div style={{ display: "grid", gap: 12 }}>
              {[
                ["Initial operating condition", "initialOperatingCondition"],
                [
                  "Reported alarm, failure, or event",
                  "reportedAlarmFailureOrEvent",
                ],
                ["Work performed", "workPerformed"],
                ["Diagnosis / Cause", "diagnosisCause"],
                [
                  "Corrective actions and solution",
                  "correctiveActionsSolution",
                ],
                ["Final operating condition", "finalOperatingCondition"],
                [
                  "Materials, tools, and spare parts",
                  "materialsToolsSpareParts",
                ],
                [
                  "Observations and recommendations",
                  "observationsRecommendations",
                ],
              ].map(([label, field]) => (
                <label
                  key={field}
                  style={{
                    display: "grid",
                    gap: 6,
                    fontSize: 13,
                    fontWeight: 800,
                    color: MR_THEME.colors.textPrimary,
                  }}
                >
                  {label}
                  <textarea
                    value={
                      technicalReportForm[
                        field as keyof PartnerTechnicalServiceReportFormState
                      ] as string
                    }
                    onChange={(event) =>
                      updateTechnicalReportForm({
                        [field]: event.target.value,
                      } as Partial<PartnerTechnicalServiceReportFormState>)
                    }
                    disabled={!canEditTechnicalReport || savingTechnicalReport}
                    rows={3}
                    style={{
                      borderRadius: MR_THEME.radius.control,
                      border: `1px solid ${MR_THEME.colors.border}`,
                      padding: 10,
                      color: MR_THEME.colors.textPrimary,
                      background: "#ffffff",
                      fontWeight: 650,
                      resize: "vertical",
                    }}
                  />
                </label>
              ))}
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginTop: 12,
                color: MR_THEME.colors.textPrimary,
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              <input
                type="checkbox"
                checked={technicalReportForm.hasPendingItems}
                onChange={(event) =>
                  updateTechnicalReportForm({
                    hasPendingItems: event.target.checked,
                  })
                }
                disabled={!canEditTechnicalReport || savingTechnicalReport}
              />
              Has pending items
            </label>

            {technicalReportForm.hasPendingItems ? (
              <label
                style={{
                  display: "grid",
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 800,
                  color: MR_THEME.colors.textPrimary,
                  marginTop: 12,
                }}
              >
                Pending items notes
                <textarea
                  value={technicalReportForm.pendingItemsNotes}
                  onChange={(event) =>
                    updateTechnicalReportForm({
                      pendingItemsNotes: event.target.value,
                    })
                  }
                  disabled={!canEditTechnicalReport || savingTechnicalReport}
                  rows={3}
                  style={{
                    borderRadius: MR_THEME.radius.control,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    padding: 10,
                    color: MR_THEME.colors.textPrimary,
                    background: "#ffffff",
                    fontWeight: 650,
                    resize: "vertical",
                  }}
                />
              </label>
            ) : null}

            <PartnerTechnicalReportPhotosSection
              photos={technicalReportPhotos}
              activePhotoTab={technicalReportPhotoTab}
              setActivePhotoTab={setTechnicalReportPhotoTab}
              onUploadPhoto={handleTechnicalReportPhotoUpload}
              onDeletePhoto={handleTechnicalReportPhotoDelete}
              onOpenPhoto={setSelectedTechnicalReportPhotoId}
              maxPhotosPerReport={MAX_PARTNER_TECHNICAL_REPORT_PHOTOS}
              disabled={!canEditTechnicalReport}
              uploadingPhoto={uploadingTechnicalReportPhoto}
              photoError={technicalReportPhotoError}
            />

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                marginTop: 14,
                flexWrap: "wrap",
              }}
            >
              <div
                style={{
                  color: MR_THEME.colors.textSecondary,
                  fontSize: 12,
                  lineHeight: 1.5,
                }}
              >
                {loadingTechnicalReport
                  ? "Loading report..."
                  : technicalReport?.updated_at
                    ? `Last saved ${formatDate(technicalReport.updated_at)}`
                    : "No report saved yet."}
              </div>

              <button
                type="button"
                onClick={handleSaveTechnicalReport}
                disabled={
                  !canEditTechnicalReport ||
                  savingTechnicalReport ||
                  loadingTechnicalReport
                }
                style={{
                  border: `1px solid ${MR_THEME.colors.primary}`,
                  background: MR_THEME.colors.primary,
                  color: "#ffffff",
                  borderRadius: MR_THEME.radius.control,
                  padding: "10px 14px",
                  fontSize: 13,
                  fontWeight: 900,
                  cursor:
                    !canEditTechnicalReport ||
                    savingTechnicalReport ||
                    loadingTechnicalReport
                      ? "not-allowed"
                      : "pointer",
                  opacity:
                    !canEditTechnicalReport ||
                    savingTechnicalReport ||
                    loadingTechnicalReport
                      ? 0.65
                      : 1,
                }}
              >
                {savingTechnicalReport ? "Saving..." : "Save technical report"}
              </button>
            </div>
            </div>
          </div>

          <div style={{ padding: 18, borderBottom: `1px solid ${MR_THEME.colors.border}` }}>
            <h3 style={{ margin: "0 0 10px", color: MR_THEME.colors.textPrimary }}>
              Partner updates
            </h3>

            <div
              style={{
                display: "grid",
                gap: 10,
                marginBottom: 16,
              }}
            >
              <label
                style={{
                  display: "grid",
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 800,
                  color: MR_THEME.colors.textPrimary,
                }}
              >
                Update type
                <select
                  value={updateType}
                  onChange={(event) =>
                    setUpdateType(event.target.value as PartnerAssignmentUpdateType)
                  }
                  disabled={savingUpdate}
                  style={{
                    minHeight: 40,
                    borderRadius: MR_THEME.radius.control,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    padding: "0 10px",
                    color: MR_THEME.colors.textPrimary,
                    background: "#ffffff",
                    fontWeight: 700,
                  }}
                >
                  <option value="note">General note</option>
                  <option value="completion_note">Completion note</option>
                  <option value="issue">Issue</option>
                  <option value="delay">Delay</option>
                  <option value="clarification">Clarification</option>
                  <option value="material_note">Material note</option>
                </select>
              </label>

              <label
                style={{
                  display: "grid",
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 800,
                  color: MR_THEME.colors.textPrimary,
                }}
              >
                Update
                <textarea
                  value={updateBody}
                  onChange={(event) => setUpdateBody(event.target.value)}
                  disabled={savingUpdate}
                  rows={3}
                  placeholder="Add an operational note for this assigned work. Do not include prices or billing information."
                  style={{
                    borderRadius: MR_THEME.radius.control,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    padding: 10,
                    color: MR_THEME.colors.textPrimary,
                    background: "#ffffff",
                    resize: "vertical",
                    fontFamily: "inherit",
                  }}
                />
              </label>

              <div>
                <button
                  type="button"
                  onClick={handleCreateUpdate}
                  disabled={savingUpdate || updateBody.trim().length === 0}
                  style={{
                    border: `1px solid ${MR_THEME.colors.primary}`,
                    background: MR_THEME.colors.primary,
                    color: "#ffffff",
                    borderRadius: MR_THEME.radius.control,
                    padding: "9px 12px",
                    fontSize: 13,
                    fontWeight: 900,
                    cursor:
                      savingUpdate || updateBody.trim().length === 0
                        ? "not-allowed"
                        : "pointer",
                    opacity:
                      savingUpdate || updateBody.trim().length === 0 ? 0.65 : 1,
                  }}
                >
                  {savingUpdate ? "Saving update..." : "Add update"}
                </button>
              </div>
            </div>

            {updates.length === 0 ? (
              <p
                style={{
                  margin: 0,
                  color: MR_THEME.colors.textSecondary,
                  fontSize: 13,
                }}
              >
                No partner updates have been added yet.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {updates.map((update) => (
                  <div
                    key={update.update_id}
                    style={{
                      border: `1px solid ${MR_THEME.colors.border}`,
                      borderRadius: 12,
                      padding: 12,
                      background: MR_THEME.colors.cardBgSoft,
                      boxShadow: MR_THEME.shadows.card,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        marginBottom: 6,
                      }}
                    >
                      <strong
                        style={{
                          color: MR_THEME.colors.textPrimary,
                          textTransform: "uppercase",
                          fontSize: 12,
                        }}
                      >
                        {update.update_type.replace("_", " ")}
                      </strong>

                      <span
                        style={{
                          color: MR_THEME.colors.textMuted,
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {formatDate(update.created_at)}
                      </span>
                    </div>

                    <div
                      style={{
                        color: MR_THEME.colors.textSecondary,
                        fontSize: 13,
                        lineHeight: 1.5,
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {update.body}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ padding: 18 }}>
            {row.assignment_status === "pending" && canManagePartnerWorkflow ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => handleRespond("accepted")}
                  disabled={acting}
                  style={{
                    border: `1px solid ${MR_THEME.colors.primary}`,
                    background: MR_THEME.colors.primary,
                    color: "#ffffff",
                    borderRadius: MR_THEME.radius.control,
                    padding: "9px 12px",
                    fontSize: 13,
                    fontWeight: 900,
                    cursor: acting ? "not-allowed" : "pointer",
                    opacity: acting ? 0.65 : 1,
                  }}
                >
                  Accept
                </button>

                <button
                  type="button"
                  onClick={() => handleRespond("cancelled")}
                  disabled={acting}
                  style={{
                    border: `1px solid ${MR_THEME.colors.border}`,
                    background: MR_THEME.colors.cardBgSoft,
                    color: MR_THEME.colors.textSecondary,
                    borderRadius: MR_THEME.radius.control,
                    padding: "9px 12px",
                    fontSize: 13,
                    fontWeight: 900,
                    cursor: acting ? "not-allowed" : "pointer",
                    opacity: acting ? 0.65 : 1,
                  }}
                >
                  Decline
                </button>
              </div>
            ) : null}

            {row.assignment_status === "accepted" && canExecutePartnerWork ? (
              <button
                type="button"
                onClick={() => handleAdvance("in_progress")}
                disabled={acting}
                style={{
                  border: `1px solid ${MR_THEME.colors.primary}`,
                  background: MR_THEME.colors.primary,
                  color: "#ffffff",
                  borderRadius: MR_THEME.radius.control,
                  padding: "9px 12px",
                  fontSize: 13,
                  fontWeight: 900,
                  cursor: acting ? "not-allowed" : "pointer",
                  opacity: acting ? 0.65 : 1,
                }}
              >
                Start work
              </button>
            ) : null}

            {row.assignment_status === "in_progress" && canExecutePartnerWork ? (
              <button
                type="button"
                onClick={() => handleAdvance("completed")}
                disabled={acting}
                style={{
                  border: "1px solid #111827",
                  background: "#111827",
                  color: "#ffffff",
                  borderRadius: MR_THEME.radius.control,
                  padding: "9px 12px",
                  fontSize: 13,
                  fontWeight: 900,
                  cursor: acting ? "not-allowed" : "pointer",
                  opacity: acting ? 0.65 : 1,
                }}
              >
                Mark completed
              </button>
            ) : null}

            {["completed", "approved"].includes(row.assignment_status) ? (
              <p
                style={{
                  margin: 0,
                  color: MR_THEME.colors.textSecondary,
                  fontSize: 13,
                  fontWeight: 750,
                }}
              >
                No partner action is currently required for this assignment.
              </p>
            ) : null}
          </div>
        </section>
      )}
    </div>
  );
}

export default function PartnerAssignedWorkOrderDetailPage() {
  return (
    <CompanyGuard>
      <PartnerAssignedWorkOrderDetailInner />
    </CompanyGuard>
  );
}
