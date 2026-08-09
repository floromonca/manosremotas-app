"use client";

import React, { useState } from "react";
import type { WorkOrderStatus } from "../../../../lib/supabase/workOrders";
import { supabase } from "../../../../lib/supabaseClient";
import { MR_THEME } from "../../../../lib/theme";
import { getOpenShiftForUser } from "@/lib/supabase/shifts";
import ConfirmDialog from "@/components/ui/ConfirmDialog";

type WorkOrderSummary = {
    work_order_id: string;
    company_id: string | null;
    job_type: string;
    description: string;
    customer_name?: string | null;
    service_address?: string | null;
    status: WorkOrderStatus;
    priority: string;
    assigned_to: string | null;
};

type Props = {
    wo: WorkOrderSummary;
    checkIns: any[];
    googleMapsUrl: string | null;
    invoiceIsLocked: boolean;
    invoiceStatus: string | null;
    prettyInvoiceStatus: (status: string | null | undefined) => string;
    myRole: string | null;
    isAdmin: boolean;
    myUserId: string | null;
    onChangeStatus: (next: WorkOrderStatus) => Promise<void>;
    onAssignTech: (techId: string) => Promise<void>;
    onCheckInRecorded: () => Promise<void>;
    allowedStatuses: WorkOrderStatus[];
    canChangeStatus: boolean;
    statusChangeReason: "no_shift" | "not_assigned" | null;
    assignedTechName: string | null;
    techMembers: { user_id: string; full_name: string | null }[];

};


function niceLabel(value: string | null | undefined) {
    const raw = String(value ?? "").trim();
    if (!raw) return "—";
    return raw.replaceAll("_", " ");
}

export default function WorkOrderSummarySection({
    wo,
    checkIns = [],
    googleMapsUrl,
    invoiceIsLocked,
    invoiceStatus,
    prettyInvoiceStatus,
    myRole,
    isAdmin,
    myUserId,
    onChangeStatus,
    onAssignTech,
    onCheckInRecorded,
    allowedStatuses,
    canChangeStatus,
    statusChangeReason,
    assignedTechName,
    techMembers,
}: Props) {

    const canCheckIn =
        !!myUserId &&
        !!wo.assigned_to &&
        myUserId === wo.assigned_to;

    const [checkingIn, setCheckingIn] = useState(false);
    const [checkInMessage, setCheckInMessage] = useState<string | null>(null);
    const [showAssign, setShowAssign] = useState(false);
    const latestCheckIn =
        Array.isArray(checkIns) && checkIns.length > 0 ? checkIns[0] : null;
    const hasAnyCheckIn = latestCheckIn != null;
    const hasCheckedIn = latestCheckIn != null && !latestCheckIn.check_out_at;
    const hasCheckedOut = latestCheckIn?.check_out_at != null;
    const [showShiftRequiredModal, setShowShiftRequiredModal] = useState(false);
    const [showCancelWorkOrderConfirm, setShowCancelWorkOrderConfirm] = useState(false);
    const [cancellingWorkOrder, setCancellingWorkOrder] = useState(false);

    function formatCheckInLabel(value: string | null | undefined) {
        const raw = String(value ?? "").trim();
        if (!raw) return "—";
        return raw
            .replaceAll("_", " ")
            .replace(/\b\w/g, (c) => c.toUpperCase());
    }

    const handleCheckIn = async () => {
        setCheckInMessage(null);
        setCheckingIn(true);

        if (!wo.company_id || !myUserId) {
            setCheckInMessage("Missing company or user for shift validation.");
            setCheckingIn(false);
            return;
        }

        const openShift = await getOpenShiftForUser(wo.company_id, myUserId);

        if (!openShift) {
            setCheckInMessage("You must start your shift in My Day before checking in.");
            setCheckingIn(false);
            return;
        }

        if (!navigator.geolocation) {
            setCheckInMessage("Geolocation is not supported by your browser.");
            setCheckingIn(false);
            return;
        }

        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const lat = position.coords.latitude;
                const lng = position.coords.longitude;
                const accuracy = position.coords.accuracy;

                if (!wo.company_id) {
                    setCheckInMessage("Missing company for this work order.");
                    setCheckingIn(false);
                    return;
                }

                const { data, error } = await supabase.rpc("check_in_to_work_order", {
                    p_company_id: wo.company_id,
                    p_work_order_id: wo.work_order_id,
                    p_check_in_lat: lat,
                    p_check_in_lng: lng,
                    p_check_in_accuracy_m: Math.round(accuracy),
                });

                if (error) {
                    setCheckInMessage(error.message || "Check-in failed.");
                    console.log("Geolocation error:", error);
                    setCheckingIn(false);
                    return;
                }

                const result = Array.isArray(data) ? data[0] : null;

                if (result?.allowed) {
                    if (wo.status === "new") {
                        const { error: statusError } = await supabase
                            .from("work_orders")
                            .update({ status: "in_progress" })
                            .eq("work_order_id", wo.work_order_id);

                        if (statusError) {
                            console.log("Auto status update failed:", statusError);
                        }
                    }

                    await onCheckInRecorded();

                    if (result?.geofence_status === "location_unverified") {
                        setCheckInMessage("Check-in recorded. Site location could not be verified.");
                    } else if (result?.distance_to_site_m != null) {
                        setCheckInMessage(`Check-in successful. Distance to site: ${result.distance_to_site_m} m.`);
                    } else {
                        setCheckInMessage("Check-in successful.");
                    }
                }
                else {
                    if (result?.reason_code === "outside_geofence") {
                        setCheckInMessage("You are outside the authorized work zone for this assignment.");
                    } else if (result?.reason_code === "gps_required") {
                        setCheckInMessage("Location access is required to check in for this assignment.");
                    } else {
                        setCheckInMessage(result?.reason_code || "Check-in failed.");
                    }
                }

                setCheckingIn(false);
            },
            (error) => {
                setCheckInMessage("Unable to retrieve your location.");
                console.log("Check-in RPC error:", error);
                setCheckingIn(false);
            }
        );
    };

    const handleCheckOut = async () => {
        if (!latestCheckIn?.check_in_id) {
            setCheckInMessage("No active check-in found.");
            return;
        }

        setCheckingIn(true);
        setCheckInMessage(null);

        const { error } = await supabase
            .from("work_order_check_ins")
            .update({ check_out_at: new Date().toISOString() })
            .eq("check_in_id", latestCheckIn.check_in_id);

        if (error) {
            setCheckInMessage(error.message || "Check-out failed.");
            setCheckingIn(false);
            return;
        }

        await onCheckInRecorded();

        setCheckInMessage("Check-out successful.");
        setCheckingIn(false);
    };
    const labelStyle = {
        ...MR_THEME.typography.small,
        color: MR_THEME.colors.textSecondary,
        fontWeight: 600,
        letterSpacing: 0.2,
    };
    return (
        <section
            style={{
                padding: "18px 20px",
                borderRadius: MR_THEME.radius.card,
                border: `1px solid ${MR_THEME.colors.border}`,
                background: MR_THEME.colors.cardBg,
                boxShadow: MR_THEME.shadows.card,
            }}
        >
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: MR_THEME.spacing.lg,
                    flexWrap: "wrap",
                    marginBottom: MR_THEME.spacing.sm,
                }}
            >
                <div
                    style={{
                        minWidth: 0,
                        flex: 1,
                        display: "grid",
                        gap: MR_THEME.spacing.xs,
                    }}
                >
                    <div
                        style={{
                            fontSize: 12,
                            textTransform: "uppercase",
                            letterSpacing: "0.1em",
                            color: MR_THEME.colors.textMuted,
                            fontWeight: 900,
                        }}
                    >
                        Work overview
                    </div>

                    <div
                        style={{
                            fontSize: "clamp(20px, 2.4vw, 25px)",
                            lineHeight: 1.2,
                            fontWeight: 950,
                            letterSpacing: "-0.02em",
                            color: MR_THEME.colors.textPrimary,
                        }}
                    >
                        Job scope and execution
                    </div>

                    <div
                        style={{
                            marginTop: 6,
                            padding: "13px 14px",
                            borderRadius: MR_THEME.radius.control,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            background: MR_THEME.colors.cardBgSoft,
                            color: MR_THEME.colors.textSecondary,
                            fontSize: 14,
                            lineHeight: 1.55,
                            maxWidth: 900,
                            whiteSpace: "pre-wrap",
                        }}
                    >
                        <span
                            style={{
                                display: "block",
                                marginBottom: 4,
                                color: MR_THEME.colors.textMuted,
                                fontSize: 11,
                                fontWeight: 900,
                                textTransform: "uppercase",
                                letterSpacing: "0.08em",
                            }}
                        >
                            Scope
                        </span>

                        {wo.description || "No description provided."}
                    </div>
                </div>


            </div>

            <div
                style={{
                    display: "grid",
                    gridTemplateColumns: "1fr",
                    gap: 6,
                    marginTop: 14,
                }}
            >
                <div
                    style={{
                        padding: "6px 0",
                    }}
                >
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "baseline" }}>
                        <span style={labelStyle}>Customer:</span>
                        <span
                            style={{
                                fontWeight: 800,
                                color: MR_THEME.colors.textPrimary,
                            }}
                        >
                            {wo.customer_name || "—"}
                        </span>
                    </div>
                </div>

                <div
                    style={{
                        padding: "6px 0",
                    }}
                >
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 10,
                            flexWrap: "wrap",
                            alignItems: "center",
                        }}
                    >
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "baseline" }}>
                            <span style={labelStyle}>Address:</span>
                            <span
                                style={{
                                    fontWeight: 800,
                                    color: MR_THEME.colors.textPrimary,
                                }}
                            >
                                {wo.service_address || "—"}
                            </span>
                        </div>

                        {googleMapsUrl ? (
                            <a
                                href={googleMapsUrl}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    padding: "5px 10px",
                                    borderRadius: MR_THEME.radius.pill,
                                    border: `1px solid ${MR_THEME.colors.border}`,
                                    textDecoration: "none",
                                    color: MR_THEME.colors.primary,
                                    fontWeight: 700,
                                    fontSize: MR_THEME.typography.small.fontSize,
                                    background: MR_THEME.colors.primarySoft,
                                    whiteSpace: "nowrap",
                                }}
                            >
                                View Map
                            </a>
                        ) : null}
                    </div>
                </div>
                <div
                    style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                        gap: MR_THEME.spacing.sm,
                        paddingTop: 0,
                    }}
                >
                    <div
                        style={{
                            padding: "12px 14px",
                            borderRadius: MR_THEME.radius.control,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            background: MR_THEME.colors.cardBgSoft,
                            display: "grid",
                            gap: 6,
                        }}
                    >
                        <div
                            style={{
                                fontSize: 12,
                                fontWeight: 900,
                                letterSpacing: "0.04em",
                                textTransform: "uppercase",
                                color: MR_THEME.colors.textSecondary,
                            }}
                        >
                            Priority
                        </div>

                        <div
                            style={{
                                fontSize: 18,
                                fontWeight: 900,
                                color: MR_THEME.colors.textPrimary,
                                textTransform: "capitalize",
                            }}
                        >
                            {niceLabel(wo.priority)}
                        </div>
                    </div>

                    <div
                        style={{
                            padding: "12px 14px",
                            borderRadius: MR_THEME.radius.control,
                            border: assignedTechName
                                ? `1px solid ${MR_THEME.colors.success}`
                                : `1px solid ${MR_THEME.colors.border}`,
                            background: assignedTechName
                                ? "rgba(22, 163, 74, 0.08)"
                                : MR_THEME.colors.cardBgSoft,
                            display: "grid",
                            gap: 6,
                        }}
                    >
                        <div
                            style={{
                                fontSize: 12,
                                fontWeight: 900,
                                letterSpacing: "0.04em",
                                textTransform: "uppercase",
                                color: MR_THEME.colors.textSecondary,
                            }}
                        >
                            Assigned technician
                        </div>

                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 10,
                                flexWrap: "wrap",
                            }}
                        >
                            <div
                                style={{
                                    fontSize: 18,
                                    fontWeight: 900,
                                    color: assignedTechName
                                        ? MR_THEME.colors.success
                                        : MR_THEME.colors.textPrimary,
                                }}
                            >
                                {assignedTechName ?? "Unassigned"}
                            </div>

                            {isAdmin && !invoiceIsLocked && wo.status !== "cancelled" ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowAssign((current) => !current);
                                    }}
                                    style={{
                                        minHeight: 34,
                                        padding: "7px 12px",
                                        borderRadius: MR_THEME.radius.pill,
                                        border: assignedTechName
                                            ? `1px solid ${MR_THEME.colors.success}`
                                            : `1px solid ${MR_THEME.colors.primary}`,
                                        background: assignedTechName
                                            ? "rgba(22, 163, 74, 0.10)"
                                            : MR_THEME.colors.primarySoft,
                                        color: assignedTechName
                                            ? MR_THEME.colors.success
                                            : MR_THEME.colors.primary,
                                        fontSize: 13,
                                        fontWeight: 900,
                                        cursor: "pointer",
                                        whiteSpace: "nowrap",
                                    }}
                                >
                                    {assignedTechName ? "Change tech" : "Assign tech"}
                                </button>
                            ) : null}
                        </div>

                        {showAssign ? (
                            <select
                                defaultValue=""
                                onChange={async (e) => {
                                    const techId = e.target.value;

                                    if (!techId) return;

                                    await onAssignTech(techId);
                                    setShowAssign(false);
                                }}
                                style={{
                                    marginTop: 4,
                                    width: "100%",
                                    height: 42,
                                    padding: `0 ${MR_THEME.components.input.paddingX}px`,
                                    borderRadius: MR_THEME.radius.control,
                                    border: `1px solid ${MR_THEME.colors.border}`,
                                    background: MR_THEME.colors.cardBg,
                                    fontSize: 14,
                                    fontWeight: 800,
                                    color: MR_THEME.colors.textPrimary,
                                    cursor: "pointer",
                                    outline: "none",
                                }}
                            >
                                <option value="">Choose technician</option>
                                {techMembers.map((t) => (
                                    <option key={t.user_id} value={t.user_id}>
                                        {t.full_name || t.user_id.slice(0, 8)}
                                    </option>
                                ))}
                            </select>
                        ) : null}
                    </div>
                </div>
                <div
                    style={{
                        padding: "6px 0",
                    }}
                >
                    <div
                        style={{
                            display: "grid",
                            gap: 10,
                            padding: "12px 14px",
                            borderRadius: MR_THEME.radius.control,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            background: MR_THEME.colors.cardBgSoft,
                        }}
                    >
                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 12,
                                flexWrap: "wrap",
                            }}
                        >
                            <div>
                                <div
                                    style={{
                                        fontSize: 12,
                                        fontWeight: 900,
                                        letterSpacing: "0.04em",
                                        textTransform: "uppercase",
                                        color: MR_THEME.colors.textSecondary,
                                    }}
                                >
                                    Workflow status
                                </div>

                            </div>

                            <span
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    minHeight: 32,
                                    padding: "6px 12px",
                                    borderRadius: MR_THEME.radius.pill,
                                    background: MR_THEME.colors.primarySoft,
                                    color: MR_THEME.colors.primary,
                                    fontSize: 13,
                                    fontWeight: 900,
                                    textTransform: "capitalize",
                                    whiteSpace: "nowrap",
                                }}
                            >
                                Current: {niceLabel(wo.status)}
                            </span>
                        </div>

                        {canChangeStatus ? (
                            <div
                                style={{
                                    display: "grid",
                                    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                                    gap: MR_THEME.spacing.xs,
                                }}
                            >
                                {allowedStatuses.map((status) => {
                                    const isCurrent = status === wo.status;

                                    return (
                                        <button
                                            key={status}
                                            type="button"
                                            disabled={isCurrent}
                                            onClick={async () => {
                                                setShowAssign(false);
                                                await onChangeStatus(status);
                                            }}
                                            style={{
                                                width: "100%",
                                                minHeight: 40,
                                                padding: "8px 10px",
                                                borderRadius: MR_THEME.radius.control,
                                                border: isCurrent
                                                    ? `1px solid ${MR_THEME.colors.primary}`
                                                    : `1px solid ${MR_THEME.colors.border}`,
                                                background: isCurrent
                                                    ? MR_THEME.colors.primarySoft
                                                    : MR_THEME.colors.cardBg,
                                                color: isCurrent
                                                    ? MR_THEME.colors.primary
                                                    : MR_THEME.colors.textPrimary,
                                                fontSize: 13,
                                                fontWeight: 800,
                                                textAlign: "center",
                                                cursor: isCurrent ? "default" : "pointer",
                                                opacity: isCurrent ? 0.85 : 1,
                                                textTransform: "capitalize",
                                            }}
                                        >
                                            {niceLabel(status)}
                                        </button>
                                    );
                                })}
                            </div>
                        ) : statusChangeReason === "no_shift" ? (
                            <button
                                type="button"
                                onClick={() => setShowShiftRequiredModal(true)}
                                style={{
                                    width: "100%",
                                    minHeight: 42,
                                    padding: "8px 12px",
                                    borderRadius: MR_THEME.radius.control,
                                    border: `1px solid ${MR_THEME.colors.border}`,
                                    background: MR_THEME.colors.cardBg,
                                    color: MR_THEME.colors.textPrimary,
                                    fontSize: 13,
                                    fontWeight: 800,
                                    cursor: "pointer",
                                    textAlign: "left",
                                }}
                            >
                                Start your shift in My Day to change this status.
                            </button>
                        ) : statusChangeReason === "not_assigned" ? (
                            <div
                                style={{
                                    width: "100%",
                                    padding: "10px 12px",
                                    borderRadius: MR_THEME.radius.control,
                                    border: `1px solid ${MR_THEME.colors.border}`,
                                    background: MR_THEME.colors.cardBgSoft,
                                    color: MR_THEME.colors.textSecondary,
                                    fontSize: 13,
                                    fontWeight: 700,
                                    lineHeight: 1.45,
                                    boxSizing: "border-box",
                                }}
                            >
                                This Work Order must be assigned to you before you can change its status.
                            </div>
                        ) : null}

                        {isAdmin && !invoiceIsLocked && wo.status !== "cancelled" ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setShowCancelWorkOrderConfirm(true);
                                }}
                                style={{
                                    justifySelf: "start",
                                    minHeight: 36,
                                    padding: "7px 12px",
                                    borderRadius: MR_THEME.radius.pill,
                                    border: `1px solid ${MR_THEME.colors.danger}`,
                                    background: MR_THEME.colors.cardBg,
                                    color: MR_THEME.colors.danger,
                                    fontSize: 13,
                                    fontWeight: 900,
                                    cursor: "pointer",
                                }}
                            >
                                Cancel work order
                            </button>
                        ) : null}
                    </div>
                    {showShiftRequiredModal ? (
                        <div
                            style={{
                                position: "fixed",
                                inset: 0,
                                zIndex: 9999,
                                background: "rgba(15, 23, 42, 0.45)",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                padding: 18,
                            }}
                        >
                            <div
                                style={{
                                    width: "100%",
                                    maxWidth: 420,
                                    borderRadius: MR_THEME.radius.card,
                                    background: MR_THEME.colors.cardBg,
                                    border: `1px solid ${MR_THEME.colors.border}`,
                                    boxShadow: "0 24px 70px rgba(15, 23, 42, 0.28)",
                                    padding: 20,
                                    display: "grid",
                                    gap: 14,
                                }}
                            >
                                <div
                                    style={{
                                        fontSize: 18,
                                        fontWeight: 900,
                                        color: MR_THEME.colors.textPrimary,
                                        lineHeight: 1.25,
                                    }}
                                >
                                    Start your shift first
                                </div>

                                <div
                                    style={{
                                        fontSize: 14,
                                        color: MR_THEME.colors.textSecondary,
                                        lineHeight: 1.5,
                                        fontWeight: 600,
                                    }}
                                >
                                    Start your shift in My Day to update this work order status.
                                </div>

                                <div
                                    style={{
                                        display: "flex",
                                        gap: 10,
                                        justifyContent: "flex-end",
                                        flexWrap: "wrap",
                                        marginTop: 4,
                                    }}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setShowShiftRequiredModal(false)}
                                        style={{
                                            padding: "10px 14px",
                                            borderRadius: MR_THEME.radius.control,
                                            border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                            background: MR_THEME.colors.cardBg,
                                            color: MR_THEME.colors.textPrimary,
                                            fontWeight: 800,
                                            cursor: "pointer",
                                        }}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            const returnTo = `${window.location.pathname}${window.location.search}`;
                                            window.location.href = `/my-day?returnTo=${encodeURIComponent(returnTo)}`;
                                        }}
                                        style={{
                                            padding: "10px 14px",
                                            borderRadius: MR_THEME.radius.control,
                                            border: `1px solid ${MR_THEME.colors.primary}`,
                                            background: MR_THEME.colors.primary,
                                            color: "#ffffff",
                                            fontWeight: 900,
                                            cursor: "pointer",
                                        }}
                                    >
                                        Start shift in My Day
                                    </button>
                                </div>
                            </div>
                        </div>
                    ) : null}
                    {!canChangeStatus ? (
                        <div
                            style={{
                                marginTop: MR_THEME.spacing.sm,
                                fontSize: 12,
                                color: MR_THEME.colors.textSecondary,
                                lineHeight: 1.4,
                                fontWeight: 600,
                            }}
                        >
                            {statusChangeReason === "no_shift"
                                ? "Start your shift from My Day to update status."
                                : isAdmin
                                    ? "Status changes are not available right now."
                                    : "This work order is not available for status changes."}
                        </div>
                    ) : null}

                </div>

            </div>


            <ConfirmDialog
                open={showCancelWorkOrderConfirm}
                title="Cancel Work Order?"
                message="This will keep the Work Order record and history, but remove it from active operation."
                confirmLabel="Cancel Work Order"
                variant="danger"
                showIrreversibleWarning={false}
                busy={cancellingWorkOrder}
                onCancel={() => {
                    if (cancellingWorkOrder) return;
                    setShowCancelWorkOrderConfirm(false);
                }}
                onConfirm={async () => {
                    if (cancellingWorkOrder) return;

                    setCancellingWorkOrder(true);

                    try {
                        setShowAssign(false);
                        await onChangeStatus("cancelled");
                        setShowCancelWorkOrderConfirm(false);
                    } finally {
                        setCancellingWorkOrder(false);
                    }
                }}
            />

            {invoiceIsLocked ? (
                <div
                    style={{
                        marginTop: 16,
                        padding: 14,
                        borderRadius: 12,
                        background: "#fff7e6",
                        border: "1px solid #fde2a7",
                        color: "#7c4a03",
                        lineHeight: 1.5,
                    }}
                >
                    This Work Order has an invoice in <b>{prettyInvoiceStatus(invoiceStatus)}</b> status. You can continue
                    working on the WO, but automatic or manual invoice sync is no longer available.
                </div>
            ) : null}
        </section>
    );
}
