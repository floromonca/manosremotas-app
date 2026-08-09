"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MR_THEME } from "../../../../lib/theme";
import {
    approveWorkOrderPartnerAssignment,
    createWorkOrderPartnerAssignment,
    fetchPartnerAssignmentUpdates,
    fetchProviderPartnerCompanies,
    fetchWorkOrderPartnerAssignments,
    type PartnerAssignmentUpdateRow,
    type ProviderPartnerCompanyRow,
    type WorkOrderPartnerAssignmentRow,
} from "../../../../lib/supabase/partnerWorkOrders";
import {
    fetchPartnerTechnicalReportPhotos,
    fetchPartnerTechnicalServiceReport,
    type PartnerTechnicalReportPhotoRow,
    type PartnerTechnicalServiceReportRow,
} from "../../../../lib/supabase/partnerTechnicalServiceReports";

type Props = {
    providerCompanyId: string;
    workOrderId: string;
    isAdmin: boolean;
    onActiveAssignmentChange?: (hasActiveAssignment: boolean) => void;
};

function formatDate(value: string | null) {
    if (!value) return "—";

    try {
        return new Intl.DateTimeFormat("en-CA", {
            dateStyle: "medium",
            timeStyle: "short",
        }).format(new Date(value));
    } catch {
        return value;
    }
}

function getAssignmentStatusMeta(status: string) {
    switch (status) {
        case "pending":
            return {
                label: "Pending partner response",
                background: MR_THEME.colors.warning,
                color: "#ffffff",
            };
        case "accepted":
            return {
                label: "Accepted by partner",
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
                label: "Completed by partner",
                background: MR_THEME.colors.warning,
                color: "#ffffff",
            };
        case "approved":
            return {
                label: "Approved by provider",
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
                label: status.replace("_", " "),
                background: MR_THEME.colors.textMuted,
                color: "#ffffff",
            };
    }
}

function getProviderReviewMessage(status: string) {
    switch (status) {
        case "pending":
            return "Waiting for the partner to accept or decline this work.";
        case "accepted":
            return "The partner accepted this work. Waiting for the partner to start execution.";
        case "in_progress":
            return "Partner execution is in progress. The partner can complete the technical report and evidence package.";
        case "completed":
            return "Partner work has been submitted. Review the partner package before approving.";
        case "approved":
            return "Partner work has been reviewed and approved by the provider.";
        case "cancelled":
            return "This partner assignment was cancelled.";
        default:
            return "Partner assignment status is available for review.";
    }
}

function getTimelineDotStyle(isDone: boolean): React.CSSProperties {
    return {
        width: 10,
        height: 10,
        borderRadius: 999,
        background: isDone ? MR_THEME.colors.success : MR_THEME.colors.borderStrong,
        boxShadow: isDone ? "0 0 0 4px rgba(34, 197, 94, 0.12)" : "none",
        flex: "0 0 auto",
        marginTop: 4,
    };
}


export default function WorkOrderPartnerAssignmentCard({
    providerCompanyId,
    workOrderId,
    isAdmin,
    onActiveAssignmentChange,
}: Props) {
    const [partners, setPartners] = useState<ProviderPartnerCompanyRow[]>([]);
    const [assignments, setAssignments] = useState<WorkOrderPartnerAssignmentRow[]>([]);
    const [updatesByAssignmentId, setUpdatesByAssignmentId] = useState<
        Record<string, PartnerAssignmentUpdateRow[]>
    >({});
    const [reportsByAssignmentId, setReportsByAssignmentId] = useState<
        Record<string, PartnerTechnicalServiceReportRow | null>
    >({});
    const [photosByAssignmentId, setPhotosByAssignmentId] = useState<
        Record<string, PartnerTechnicalReportPhotoRow[]>
    >({});
    const [selectedRelationshipId, setSelectedRelationshipId] = useState("");
    const [scopeSummary, setScopeSummary] = useState("");
    const [partnerInstructions, setPartnerInstructions] = useState("");
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [approvingId, setApprovingId] = useState<string | null>(null);
    const [expandedReportAssignmentId, setExpandedReportAssignmentId] =
        useState<string | null>(null);
    const [message, setMessage] = useState("");
    const [showAssignmentForm, setShowAssignmentForm] = useState(false);

    const selectedPartner = useMemo(() => {
        return partners.find((partner) => partner.relationship_id === selectedRelationshipId) ?? null;
    }, [partners, selectedRelationshipId]);

    const photoCategories = [
        "before",
        "during",
        "after",
        "issue",
        "material",
        "other",
    ] as const;

    function getPhotoCategoryCount(
        photos: PartnerTechnicalReportPhotoRow[],
        category: (typeof photoCategories)[number]
    ) {
        return photos.filter((photo) => photo.category === category).length;
    }

    function formatReportStatus(report: PartnerTechnicalServiceReportRow | null) {
        if (!report) return "Not started";
        return String(report.status ?? "draft").replaceAll("_", " ").toUpperCase();
    }

    function formatReportDetail(value: string | null | undefined) {
        const normalized = String(value ?? "").trim();
        return normalized || "—";
    }

    function getReportDetailRows(report: PartnerTechnicalServiceReportRow | null) {
        if (!report) return [];

        return [
            ["Service type", report.service_type?.replaceAll("_", " ") ?? null],
            ["Site name", report.site_name],
            ["City", report.city],
            ["Contact", report.contact_name],
            ["Service area", report.service_area],
            ["System serviced", report.system_serviced],
            ["External ticket", report.external_ticket_number],
            ["Initial condition", report.initial_operating_condition],
            ["Reported alarm / failure / event", report.reported_alarm_failure_or_event],
            ["Work performed", report.work_performed],
            ["Diagnosis / cause", report.diagnosis_cause],
            ["Corrective actions / solution", report.corrective_actions_solution],
            ["Final condition", report.final_operating_condition],
            ["Materials / tools / spare parts", report.materials_tools_spare_parts],
            ["Observations / recommendations", report.observations_recommendations],
            ["Performed by", report.performed_by],
            ["Received by", report.received_by_name],
            ["Pending items", report.has_pending_items ? "Yes" : "No"],
            ["Pending items notes", report.pending_items_notes],
        ];
    }

    const loadData = useCallback(async () => {
        if (!providerCompanyId || !workOrderId || !isAdmin) return;

        setLoading(true);
        setMessage("");

        try {
            const [partnerResult, assignmentResult] = await Promise.all([
                fetchProviderPartnerCompanies(providerCompanyId),
                fetchWorkOrderPartnerAssignments(providerCompanyId, workOrderId),
            ]);

            if (partnerResult.error) throw partnerResult.error;
            if (assignmentResult.error) throw assignmentResult.error;

            const nextPartners = partnerResult.data ?? [];
            const nextAssignments = assignmentResult.data ?? [];

            setPartners(nextPartners);
            setAssignments(nextAssignments);
            onActiveAssignmentChange?.(
                nextAssignments.some(
                    (assignment) => assignment.assignment_status !== "cancelled"
                )
            );

            const nextUpdatesByAssignmentId: Record<string, PartnerAssignmentUpdateRow[]> = {};
            const nextReportsByAssignmentId: Record<string, PartnerTechnicalServiceReportRow | null> = {};
            const nextPhotosByAssignmentId: Record<string, PartnerTechnicalReportPhotoRow[]> = {};

            await Promise.all(
                nextAssignments.map(async (assignment) => {
                    const partnerAssignmentId = assignment.partner_assignment_id;

                    const [updatesResult, reportResult, photosResult] = await Promise.allSettled([
                        fetchPartnerAssignmentUpdates(partnerAssignmentId),
                        fetchPartnerTechnicalServiceReport(partnerAssignmentId),
                        fetchPartnerTechnicalReportPhotos(partnerAssignmentId),
                    ]);

                    if (
                        updatesResult.status === "fulfilled" &&
                        !updatesResult.value.error
                    ) {
                        nextUpdatesByAssignmentId[partnerAssignmentId] =
                            (updatesResult.value.data ?? []) as PartnerAssignmentUpdateRow[];
                    }

                    if (reportResult.status === "fulfilled") {
                        nextReportsByAssignmentId[partnerAssignmentId] = reportResult.value;
                    } else {
                        nextReportsByAssignmentId[partnerAssignmentId] = null;
                    }

                    if (photosResult.status === "fulfilled") {
                        nextPhotosByAssignmentId[partnerAssignmentId] = photosResult.value;
                    } else {
                        nextPhotosByAssignmentId[partnerAssignmentId] = [];
                    }
                })
            );

            setUpdatesByAssignmentId(nextUpdatesByAssignmentId);
            setReportsByAssignmentId(nextReportsByAssignmentId);
            setPhotosByAssignmentId(nextPhotosByAssignmentId);

            setSelectedRelationshipId((current) => {
                if (current && nextPartners.some((partner) => partner.relationship_id === current)) {
                    return current;
                }

                return nextPartners[0]?.relationship_id ?? "";
            });
        } catch (error: any) {
            console.error("[WorkOrderPartnerAssignmentCard] load error", error);
            setPartners([]);
            setAssignments([]);
            setUpdatesByAssignmentId({});
            setReportsByAssignmentId({});
            setPhotosByAssignmentId({});
            onActiveAssignmentChange?.(false);
            setMessage(error?.message ?? "Could not load partner assignments.");
        } finally {
            setLoading(false);
        }
    }, [providerCompanyId, workOrderId, isAdmin, onActiveAssignmentChange]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const handleCreateAssignment = useCallback(async () => {
        if (!isAdmin) {
            setMessage("Only an owner or admin can assign Work Orders to partners.");
            return;
        }

        if (!selectedPartner) {
            setMessage("Select a partner company first.");
            return;
        }

        setSaving(true);
        setMessage("");

        try {
            const { error } = await createWorkOrderPartnerAssignment({
                providerCompanyId,
                workOrderId,
                relationshipId: selectedPartner.relationship_id,
                partnerCompanyId: selectedPartner.partner_company_id,
                scopeSummary,
                partnerInstructions,
            });

            if (error) {
                setMessage(error.message);
                return;
            }

            setScopeSummary("");
            setPartnerInstructions("");
            setMessage("Partner assignment created.");
            await loadData();
        } finally {
            setSaving(false);
        }
    }, [
        isAdmin,
        selectedPartner,
        providerCompanyId,
        workOrderId,
        scopeSummary,
        partnerInstructions,
        loadData,
    ]);

    const handleApproveAssignment = useCallback(
        async (partnerAssignmentId: string) => {
            if (!isAdmin) {
                setMessage("Only an owner or admin can approve partner work.");
                return;
            }

            setApprovingId(partnerAssignmentId);
            setMessage("");

            try {
                const { error } = await approveWorkOrderPartnerAssignment({
                    partnerAssignmentId,
                });

                if (error) {
                    setMessage(error.message);
                    return;
                }

                setMessage("Partner work approved.");
                await loadData();
            } catch (error: any) {
                setMessage(error?.message ?? "Could not approve partner work.");
            } finally {
                setApprovingId(null);
            }
        },
        [isAdmin, loadData]
    );

    if (!isAdmin) return null;

    return (
        <section
            style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.card,
                background: MR_THEME.colors.cardBg,
                padding: 16,
                boxShadow: MR_THEME.shadows.card,
            }}
        >
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    flexWrap: "wrap",
                    marginBottom: 12,
                }}
            >
                <div>
                    <div
                        style={{
                            fontSize: 12,
                            fontWeight: 900,
                            color: MR_THEME.colors.textMuted,
                            textTransform: "uppercase",
                            letterSpacing: "0.08em",
                        }}
                    >
                        Partner Assignment
                    </div>

                    <h2
                        style={{
                            margin: "4px 0 4px",
                            fontSize: 18,
                            fontWeight: 900,
                            color: MR_THEME.colors.textPrimary,
                        }}
                    >
                        Assign this Work Order to a partner company
                    </h2>

                    <p
                        style={{
                            margin: 0,
                            color: MR_THEME.colors.textSecondary,
                            fontSize: 13,
                            lineHeight: 1.45,
                            maxWidth: 720,
                        }}
                    >
                        Share only operational scope with a partner or subcontractor. Prices, invoices,
                        margins, and internal billing information stay private.
                    </p>
                </div>

                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                    }}
                >
                    <span
                        style={{
                            padding: "7px 10px",
                            borderRadius: MR_THEME.radius.pill,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            background: MR_THEME.colors.cardBgSoft,
                            color: MR_THEME.colors.textSecondary,
                            fontSize: 12,
                            fontWeight: 900,
                            whiteSpace: "nowrap",
                        }}
                    >
                        {assignments.length} assignment{assignments.length === 1 ? "" : "s"}
                    </span>

                    <button
                        type="button"
                        onClick={loadData}
                        disabled={loading}
                        style={{
                            border: `1px solid ${MR_THEME.colors.border}`,
                            background: MR_THEME.colors.cardBgSoft,
                            color: MR_THEME.colors.textSecondary,
                            borderRadius: MR_THEME.radius.control,
                            padding: "8px 11px",
                            fontSize: 12,
                            fontWeight: 800,
                            cursor: loading ? "not-allowed" : "pointer",
                            opacity: loading ? 0.7 : 1,
                        }}
                    >
                        {loading ? "Loading..." : "Refresh"}
                    </button>

                    <button
                        type="button"
                        onClick={() => setShowAssignmentForm((current) => !current)}
                        style={{
                            border: `1px solid ${MR_THEME.colors.primary}`,
                            background: showAssignmentForm
                                ? MR_THEME.colors.cardBg
                                : MR_THEME.colors.primary,
                            color: showAssignmentForm
                                ? MR_THEME.colors.primary
                                : "#ffffff",
                            borderRadius: MR_THEME.radius.control,
                            padding: "8px 11px",
                            fontSize: 12,
                            fontWeight: 900,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                        }}
                    >
                        {showAssignmentForm ? "Close form" : "Assign partner"}
                    </button>
                </div>
            </div>

            {message ? (
                <div
                    style={{
                        border: `1px solid ${MR_THEME.colors.border}`,
                        background: MR_THEME.colors.cardBgSoft,
                        color: MR_THEME.colors.textPrimary,
                        borderRadius: 12,
                        padding: "10px 12px",
                        fontSize: 13,
                        fontWeight: 750,
                        marginBottom: 12,
                    }}
                >
                    {message}
                </div>
            ) : null}

            {showAssignmentForm ? (
            <div
                style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr)",
                    gap: 10,
                    marginBottom: 14,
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
                    Partner company
                    <select
                        value={selectedRelationshipId}
                        onChange={(event) => setSelectedRelationshipId(event.target.value)}
                        disabled={loading || saving || partners.length === 0}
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
                        {partners.length === 0 ? (
                            <option value="">No active partner companies</option>
                        ) : (
                            partners.map((partner) => (
                                <option key={partner.relationship_id} value={partner.relationship_id}>
                                    {partner.partner_company_name} · {partner.relationship_type}
                                </option>
                            ))
                        )}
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
                    Scope summary
                    <input
                        value={scopeSummary}
                        onChange={(event) => setScopeSummary(event.target.value)}
                        placeholder="Example: Replace damaged outlet in unit 1204"
                        disabled={saving}
                        style={{
                            minHeight: 40,
                            borderRadius: MR_THEME.radius.control,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            padding: "0 10px",
                            color: MR_THEME.colors.textPrimary,
                            background: "#ffffff",
                        }}
                    />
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
                    Partner instructions
                    <textarea
                        value={partnerInstructions}
                        onChange={(event) => setPartnerInstructions(event.target.value)}
                        placeholder="Add operational instructions for the partner. Do not include pricing or billing notes."
                        disabled={saving}
                        rows={3}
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
                        onClick={handleCreateAssignment}
                        disabled={saving || loading || !selectedPartner}
                        style={{
                            border: `1px solid ${MR_THEME.colors.primary}`,
                            background: MR_THEME.colors.primary,
                            color: "#ffffff",
                            borderRadius: MR_THEME.radius.control,
                            padding: "10px 14px",
                            fontSize: 13,
                            fontWeight: 900,
                            cursor: saving || loading || !selectedPartner ? "not-allowed" : "pointer",
                            opacity: saving || loading || !selectedPartner ? 0.65 : 1,
                        }}
                    >
                        {saving ? "Assigning..." : "Assign partner"}
                    </button>
                </div>
            </div>

            ) : null}

            <div
                style={{
                    borderTop: `1px solid ${MR_THEME.colors.border}`,
                    paddingTop: 12,
                }}
            >
                <div
                    style={{
                        fontSize: 13,
                        fontWeight: 900,
                        color: MR_THEME.colors.textPrimary,
                        marginBottom: 8,
                    }}
                >
                    Current partner assignments
                </div>

                {assignments.length === 0 ? (
                    <p
                        style={{
                            margin: 0,
                            color: MR_THEME.colors.textSecondary,
                            fontSize: 13,
                        }}
                    >
                        No partner assignment has been created for this Work Order yet.
                    </p>
                ) : (
                    <div style={{ display: "grid", gap: 8 }}>
                        {assignments.map((assignment) => (
                            <div
                                key={assignment.partner_assignment_id}
                                style={{
                                    border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                    borderRadius: 14,
                                    padding: 14,
                                    background: MR_THEME.colors.cardBg,
                                    boxShadow: MR_THEME.shadows.card,
                                }}
                            >
                                <div
                                    style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        gap: 10,
                                        flexWrap: "wrap",
                                        marginBottom: 6,
                                    }}
                                >
                                    <div>
                                        <div
                                            style={{
                                                color: MR_THEME.colors.textMuted,
                                                fontSize: 11,
                                                fontWeight: 900,
                                                letterSpacing: "0.08em",
                                                textTransform: "uppercase",
                                                marginBottom: 3,
                                            }}
                                        >
                                            Provider view · Partner company
                                        </div>

                                        <strong
                                            style={{
                                                color: MR_THEME.colors.textPrimary,
                                                fontSize: 15,
                                            }}
                                        >
                                            {assignment.partner_company_name}
                                        </strong>
                                    </div>

                                    {(() => {
                                        const statusMeta = getAssignmentStatusMeta(
                                            assignment.assignment_status
                                        );

                                        return (
                                            <span
                                                style={{
                                                    alignSelf: "flex-start",
                                                    padding: "5px 9px",
                                                    borderRadius: 999,
                                                    background: statusMeta.background,
                                                    color: statusMeta.color,
                                                    fontSize: 11,
                                                    fontWeight: 900,
                                                    textTransform: "uppercase",
                                                    letterSpacing: "0.04em",
                                                }}
                                            >
                                                {statusMeta.label}
                                            </span>
                                        );
                                    })()}
                                </div>

                                {assignment.scope_summary ? (
                                    <div
                                        style={{
                                            color: MR_THEME.colors.textPrimary,
                                            fontSize: 13,
                                            fontWeight: 750,
                                            marginBottom: 4,
                                        }}
                                    >
                                        Scope: {assignment.scope_summary}
                                    </div>
                                ) : null}

                                {assignment.partner_instructions ? (
                                    <div
                                        style={{
                                            color: MR_THEME.colors.textSecondary,
                                            fontSize: 13,
                                            marginBottom: 4,
                                        }}
                                    >
                                        Instructions: {assignment.partner_instructions}
                                    </div>
                                ) : null}

                                <div
                                    style={{
                                        marginTop: 10,
                                        border: `1px solid ${MR_THEME.colors.border}`,
                                        borderRadius: 12,
                                        background: MR_THEME.colors.cardBgSoft,
                                        padding: 12,
                                    }}
                                >
                                    <div
                                        style={{
                                            color: MR_THEME.colors.textPrimary,
                                            fontSize: 13,
                                            fontWeight: 850,
                                            lineHeight: 1.45,
                                            marginBottom: 10,
                                        }}
                                    >
                                        {getProviderReviewMessage(assignment.assignment_status)}
                                    </div>

                                    <div
                                        style={{
                                            display: "grid",
                                            gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
                                            gap: 10,
                                        }}
                                    >
                                        {[
                                            ["Assigned", assignment.assigned_at],
                                            ["Accepted", assignment.accepted_at],
                                            ["Started", assignment.started_at],
                                            ["Completed", assignment.completed_at],
                                            ["Approved", assignment.approved_at],
                                        ].map(([label, value]) => (
                                            <div
                                                key={label}
                                                style={{
                                                    display: "flex",
                                                    gap: 8,
                                                    alignItems: "flex-start",
                                                }}
                                            >
                                                <span style={getTimelineDotStyle(Boolean(value))} />
                                                <div>
                                                    <div
                                                        style={{
                                                            color: MR_THEME.colors.textMuted,
                                                            fontSize: 11,
                                                            fontWeight: 900,
                                                            textTransform: "uppercase",
                                                            letterSpacing: "0.06em",
                                                        }}
                                                    >
                                                        {label}
                                                    </div>
                                                    <div
                                                        style={{
                                                            color: MR_THEME.colors.textPrimary,
                                                            fontSize: 12,
                                                            fontWeight: 750,
                                                            lineHeight: 1.35,
                                                        }}
                                                    >
                                                        {formatDate(value as string | null)}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {(() => {
                                    const report =
                                        reportsByAssignmentId[assignment.partner_assignment_id] ?? null;
                                    const partnerPhotos =
                                        photosByAssignmentId[assignment.partner_assignment_id] ?? [];
                                    const totalPhotos = partnerPhotos.length;

                                    return (
                                        <div
                                            style={{
                                                marginTop: 10,
                                                border: `1px solid ${MR_THEME.colors.border}`,
                                                borderRadius: 12,
                                                background: "#ffffff",
                                                padding: 12,
                                            }}
                                        >
                                            <div
                                                style={{
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "flex-start",
                                                    gap: 10,
                                                    flexWrap: "wrap",
                                                    marginBottom: 10,
                                                }}
                                            >
                                                <div>
                                                    <div
                                                        style={{
                                                            color: MR_THEME.colors.textMuted,
                                                            fontSize: 11,
                                                            fontWeight: 900,
                                                            textTransform: "uppercase",
                                                            letterSpacing: "0.06em",
                                                        }}
                                                    >
                                                        Partner package
                                                    </div>
                                                    <div
                                                        style={{
                                                            color: MR_THEME.colors.textPrimary,
                                                            fontSize: 14,
                                                            fontWeight: 900,
                                                            marginTop: 2,
                                                        }}
                                                    >
                                                        Technical report: {formatReportStatus(report)}
                                                    </div>
                                                </div>

                                                <span
                                                    style={{
                                                        padding: "5px 9px",
                                                        borderRadius: 999,
                                                        background: totalPhotos > 0 ? "#dcfce7" : "#f3f4f6",
                                                        color: totalPhotos > 0 ? "#166534" : MR_THEME.colors.textMuted,
                                                        fontSize: 11,
                                                        fontWeight: 900,
                                                        textTransform: "uppercase",
                                                        letterSpacing: "0.04em",
                                                    }}
                                                >
                                                    {totalPhotos} partner photos
                                                </span>
                                            </div>

                                            {report?.work_performed ? (
                                                <div
                                                    style={{
                                                        color: MR_THEME.colors.textSecondary,
                                                        fontSize: 12,
                                                        lineHeight: 1.45,
                                                        marginBottom: 10,
                                                        whiteSpace: "pre-wrap",
                                                    }}
                                                >
                                                    {report.work_performed}
                                                </div>
                                            ) : null}

                                            <div
                                                style={{
                                                    display: "grid",
                                                    gridTemplateColumns:
                                                        "repeat(auto-fit, minmax(92px, 1fr))",
                                                    gap: 8,
                                                }}
                                            >
                                                {photoCategories.map((category) => (
                                                    <div
                                                        key={category}
                                                        style={{
                                                            border: `1px solid ${MR_THEME.colors.border}`,
                                                            borderRadius: 10,
                                                            background: MR_THEME.colors.cardBgSoft,
                                                            padding: "8px 9px",
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                color: MR_THEME.colors.textMuted,
                                                                fontSize: 10,
                                                                fontWeight: 900,
                                                                textTransform: "uppercase",
                                                                letterSpacing: "0.06em",
                                                            }}
                                                        >
                                                            {category}
                                                        </div>
                                                        <div
                                                            style={{
                                                                color: MR_THEME.colors.textPrimary,
                                                                fontSize: 14,
                                                                fontWeight: 900,
                                                            }}
                                                        >
                                                            {getPhotoCategoryCount(partnerPhotos, category)}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>

                                            {partnerPhotos.length > 0 ? (
                                                <div
                                                    style={{
                                                        marginTop: 12,
                                                        display: "grid",
                                                        gap: 12,
                                                    }}
                                                >
                                                    <div
                                                        style={{
                                                            color: MR_THEME.colors.textPrimary,
                                                            fontSize: 13,
                                                            fontWeight: 900,
                                                        }}
                                                    >
                                                        Partner photo evidence
                                                    </div>

                                                    {photoCategories
                                                        .map((category) => ({
                                                            category,
                                                            photos: partnerPhotos.filter(
                                                                (photo) => photo.category === category
                                                            ),
                                                        }))
                                                        .filter((group) => group.photos.length > 0)
                                                        .map((group) => (
                                                            <div
                                                                key={group.category}
                                                                style={{
                                                                    display: "grid",
                                                                    gap: 8,
                                                                }}
                                                            >
                                                                <div
                                                                    style={{
                                                                        color: MR_THEME.colors.textMuted,
                                                                        fontSize: 11,
                                                                        fontWeight: 900,
                                                                        textTransform: "uppercase",
                                                                        letterSpacing: "0.06em",
                                                                    }}
                                                                >
                                                                    {group.category} · {group.photos.length}
                                                                </div>

                                                                <div
                                                                    style={{
                                                                        display: "grid",
                                                                        gridTemplateColumns:
                                                                            "repeat(auto-fill, minmax(120px, 1fr))",
                                                                        gap: 10,
                                                                    }}
                                                                >
                                                                    {group.photos.map((photo) => (
                                                                        <a
                                                                            key={photo.photo_id}
                                                                            href={photo.file_url}
                                                                            target="_blank"
                                                                            rel="noreferrer"
                                                                            style={{
                                                                                display: "block",
                                                                                border: `1px solid ${MR_THEME.colors.border}`,
                                                                                borderRadius: 12,
                                                                                overflow: "hidden",
                                                                                background: MR_THEME.colors.cardBgSoft,
                                                                                textDecoration: "none",
                                                                            }}
                                                                        >
                                                                            <img
                                                                                src={photo.file_url}
                                                                                alt={`${group.category} partner evidence`}
                                                                                style={{
                                                                                    display: "block",
                                                                                    width: "100%",
                                                                                    aspectRatio: "4 / 3",
                                                                                    objectFit: "cover",
                                                                                    background: MR_THEME.colors.cardBgSoft,
                                                                                }}
                                                                            />
                                                                            {photo.caption ? (
                                                                                <div
                                                                                    style={{
                                                                                        padding: "7px 8px",
                                                                                        color: MR_THEME.colors.textSecondary,
                                                                                        fontSize: 11,
                                                                                        fontWeight: 700,
                                                                                        lineHeight: 1.35,
                                                                                    }}
                                                                                >
                                                                                    {photo.caption}
                                                                                </div>
                                                                            ) : null}
                                                                        </a>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        ))}
                                                </div>
                                            ) : (
                                                <div
                                                    style={{
                                                        marginTop: 12,
                                                        border: `1px dashed ${MR_THEME.colors.borderStrong}`,
                                                        borderRadius: 12,
                                                        background: MR_THEME.colors.cardBgSoft,
                                                        padding: 12,
                                                        color: MR_THEME.colors.textSecondary,
                                                        fontSize: 12,
                                                        fontWeight: 750,
                                                    }}
                                                >
                                                    No partner photos have been uploaded yet.
                                                </div>
                                            )}

                                            <div
                                                style={{
                                                    display: "flex",
                                                    justifyContent: "flex-end",
                                                    marginTop: 12,
                                                }}
                                            >
                                                <button
                                                    type="button"
                                                    disabled={!report}
                                                    onClick={() =>
                                                        setExpandedReportAssignmentId((current) =>
                                                            current === assignment.partner_assignment_id
                                                                ? null
                                                                : assignment.partner_assignment_id
                                                        )
                                                    }
                                                    style={{
                                                        border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                        background: report ? "#ffffff" : MR_THEME.colors.cardBgSoft,
                                                        color: report
                                                            ? MR_THEME.colors.textPrimary
                                                            : MR_THEME.colors.textMuted,
                                                        borderRadius: MR_THEME.radius.control,
                                                        padding: "8px 11px",
                                                        fontSize: 12,
                                                        fontWeight: 900,
                                                        cursor: report ? "pointer" : "not-allowed",
                                                        opacity: report ? 1 : 0.65,
                                                    }}
                                                >
                                                    {expandedReportAssignmentId === assignment.partner_assignment_id
                                                        ? "Hide partner report"
                                                        : "View partner report"}
                                                </button>
                                            </div>

                                            {report &&
                                            expandedReportAssignmentId ===
                                                assignment.partner_assignment_id ? (
                                                <div
                                                    style={{
                                                        marginTop: 12,
                                                        borderTop: `1px solid ${MR_THEME.colors.border}`,
                                                        paddingTop: 12,
                                                    }}
                                                >
                                                    <div
                                                        style={{
                                                            color: MR_THEME.colors.textPrimary,
                                                            fontSize: 13,
                                                            fontWeight: 900,
                                                            marginBottom: 8,
                                                        }}
                                                    >
                                                        Partner technical report details
                                                    </div>

                                                    <div
                                                        style={{
                                                            display: "grid",
                                                            gridTemplateColumns:
                                                                "repeat(auto-fit, minmax(220px, 1fr))",
                                                            gap: 8,
                                                        }}
                                                    >
                                                        {getReportDetailRows(report).map(([label, value]) => (
                                                            <div
                                                                key={label}
                                                                style={{
                                                                    border: `1px solid ${MR_THEME.colors.border}`,
                                                                    borderRadius: 10,
                                                                    background: MR_THEME.colors.cardBgSoft,
                                                                    padding: 10,
                                                                }}
                                                            >
                                                                <div
                                                                    style={{
                                                                        color: MR_THEME.colors.textMuted,
                                                                        fontSize: 10,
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
                                                                        fontSize: 12,
                                                                        fontWeight: 750,
                                                                        lineHeight: 1.45,
                                                                        whiteSpace: "pre-wrap",
                                                                    }}
                                                                >
                                                                    {formatReportDetail(value)}
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ) : null}
                                        </div>
                                    );
                                })()}

                                {(updatesByAssignmentId[assignment.partner_assignment_id] ?? []).length > 0 ? (
                                    <div style={{ marginTop: 10 }}>
                                        <div
                                            style={{
                                                color: MR_THEME.colors.textPrimary,
                                                fontSize: 12,
                                                fontWeight: 900,
                                                marginBottom: 6,
                                            }}
                                        >
                                            Partner updates
                                        </div>

                                        <div style={{ display: "grid", gap: 6 }}>
                                            {(updatesByAssignmentId[assignment.partner_assignment_id] ?? []).map(
                                                (update) => (
                                                    <div
                                                        key={update.update_id}
                                                        style={{
                                                            border: `1px solid ${MR_THEME.colors.border}`,
                                                            borderRadius: 10,
                                                            padding: 10,
                                                            background: "#ffffff",
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                display: "flex",
                                                                justifyContent: "space-between",
                                                                gap: 8,
                                                                flexWrap: "wrap",
                                                                marginBottom: 4,
                                                            }}
                                                        >
                                                            <strong
                                                                style={{
                                                                    color: MR_THEME.colors.textPrimary,
                                                                    fontSize: 11,
                                                                    textTransform: "uppercase",
                                                                }}
                                                            >
                                                                {update.update_type.replace("_", " ")}
                                                            </strong>

                                                            <span
                                                                style={{
                                                                    color: MR_THEME.colors.textMuted,
                                                                    fontSize: 11,
                                                                    fontWeight: 700,
                                                                }}
                                                            >
                                                                {formatDate(update.created_at)}
                                                            </span>
                                                        </div>

                                                        <div
                                                            style={{
                                                                color: MR_THEME.colors.textSecondary,
                                                                fontSize: 12,
                                                                lineHeight: 1.45,
                                                                whiteSpace: "pre-wrap",
                                                            }}
                                                        >
                                                            {update.body}
                                                        </div>
                                                    </div>
                                                )
                                            )}
                                        </div>
                                    </div>
                                ) : null}

                                {assignment.assignment_status === "completed" ? (
                                    <div
                                        style={{
                                            marginTop: 12,
                                            paddingTop: 12,
                                            borderTop: `1px solid ${MR_THEME.colors.border}`,
                                        }}
                                    >
                                        <button
                                            type="button"
                                            onClick={() =>
                                                handleApproveAssignment(assignment.partner_assignment_id)
                                            }
                                            disabled={approvingId === assignment.partner_assignment_id}
                                            style={{
                                                border: `1px solid ${MR_THEME.colors.primary}`,
                                                background: MR_THEME.colors.primary,
                                                color: "#ffffff",
                                                borderRadius: MR_THEME.radius.control,
                                                padding: "8px 11px",
                                                fontSize: 12,
                                                fontWeight: 900,
                                                cursor:
                                                    approvingId === assignment.partner_assignment_id
                                                        ? "not-allowed"
                                                        : "pointer",
                                                opacity:
                                                    approvingId === assignment.partner_assignment_id ? 0.65 : 1,
                                            }}
                                        >
                                            {approvingId === assignment.partner_assignment_id
                                                ? "Approving..."
                                                : "Approve partner work"}
                                        </button>
                                    </div>
                                ) : null}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}
