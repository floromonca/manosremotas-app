"use client";

import React from "react";
import type { ShiftRow } from "../../../../lib/supabase/shifts";
import type {
    ScheduledShiftExplanationRequirement,
    ShiftScheduleAction,
} from "../../../../lib/payroll/calculations";
import { MR_THEME } from "../../../../lib/theme";

type ShiftStatusCardProps = {
    compactDesktop?: boolean;
    loading: boolean;
    companyId: string | null;
    openShift: ShiftRow | null;
    operationalMessage: string;
    scheduleLabel: string;
    scheduleDetail: string;
    shiftElapsed: string;
    shiftSummaryLoading: boolean;
    workedTodayLabel: string;
    shiftBusy: boolean;
    shiftMsg: string;
    pendingTimingAction: {
        action: ShiftScheduleAction;
        requirement: ScheduledShiftExplanationRequirement;
    } | null;
    timingExplanation: string;
    onTimingExplanationChange: (value: string) => void;
    onConfirmTimingAction: () => void;
    onCancelTimingAction: () => void;
    onCheckIn: () => void;
    onCheckOut: () => void;
    onViewWorkOrders: () => void;
};

export default function ShiftStatusCard({
    compactDesktop = false,
    loading,
    companyId,
    openShift,
    operationalMessage,
    scheduleLabel,
    scheduleDetail,
    shiftElapsed,
    shiftSummaryLoading,
    workedTodayLabel,
    shiftBusy,
    shiftMsg,
    pendingTimingAction,
    timingExplanation,
    onTimingExplanationChange,
    onConfirmTimingAction,
    onCancelTimingAction,
    onCheckIn,
    onCheckOut,
    onViewWorkOrders,
}: ShiftStatusCardProps) {
    return (
        <div
            style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.card,
                background: MR_THEME.colors.cardBg,
                padding: compactDesktop ? 16 : MR_THEME.layout.cardPadding,
                marginBottom: compactDesktop ? 0 : 18,
                boxShadow: MR_THEME.shadows.card,
            }}
        >
            <div
                style={{
                    display: "grid",
                    gridTemplateColumns: compactDesktop ? "minmax(0, 1fr) auto" : "minmax(0, 1fr)",
                    gap: compactDesktop ? 12 : 16,
                    marginBottom: compactDesktop ? 10 : 14,
                    alignItems: compactDesktop ? "center" : "stretch",
                }}
            >
                <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                        style={{
                            fontSize: 12,
                            textTransform: "uppercase",
                            letterSpacing: "0.08em",
                            color: MR_THEME.colors.textMuted,
                            fontWeight: 800,
                            marginBottom: compactDesktop ? 5 : 8,
                        }}
                    >
                        Shift
                    </div>

                    <div
                        style={{
                            fontSize: compactDesktop ? 28 : 34,
                            fontWeight: 900,
                            lineHeight: 1.05,
                            color: MR_THEME.colors.textPrimary,
                            letterSpacing: "-0.025em",
                            marginBottom: 6,
                        }}
                    >
                        {loading
                            ? "Checking schedule"
                            : scheduleLabel}
                    </div>

                    <div
                        style={{
                            fontSize: compactDesktop ? 12 : 13,
                            color: MR_THEME.colors.textMuted,
                            lineHeight: 1.45,
                            marginBottom: compactDesktop ? 9 : 12,
                        }}
                    >
                        {loading
                            ? "Loading today’s scheduled hours."
                            : scheduleDetail}
                    </div>

                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                            marginBottom: 5,
                        }}
                    >
                        <span
                            style={{
                                display: "inline-flex",
                                alignItems: "center",
                                minHeight: 26,
                                padding: "0 10px",
                                borderRadius: 999,
                                background: openShift
                                    ? "#e7f7ee"
                                    : MR_THEME.colors.cardBgSoft,
                                color: openShift
                                    ? MR_THEME.colors.success
                                    : MR_THEME.colors.textSecondary,
                                fontSize: 12,
                                fontWeight: 850,
                            }}
                        >
                            {loading
                                ? "Checking shift"
                                : !companyId
                                    ? "No company selected"
                                    : openShift
                                        ? "Shift active"
                                        : "Shift closed"}
                        </span>
                    </div>

                    <div
                        style={{
                            fontSize: compactDesktop ? 13 : 14,
                            color: MR_THEME.colors.textSecondary,
                            lineHeight: compactDesktop ? 1.45 : 1.6,
                            maxWidth: 760,
                        }}
                    >
                        {loading
                            ? "Checking current shift status."
                            : !companyId
                                ? "Select an active company to manage your shift."
                                : openShift
                                    ? `Checked in at ${new Date(openShift.check_in_at).toLocaleString()}. You are ready to operate.`
                                    : "Start your shift to enable work actions."}
                    </div>
                </div>

                <div
                    style={{
                        display: "flex",
                        gap: compactDesktop ? 8 : 10,
                        flexWrap: "wrap",
                        alignItems: "center",
                    }}
                >
                    {!openShift ? (
                        <button
                            type="button"
                            onClick={onCheckIn}
                            disabled={shiftBusy || loading || !companyId}
                            style={{
                                ...primaryButtonStyle,
                                padding: compactDesktop ? "8px 12px" : primaryButtonStyle.padding,
                                opacity: shiftBusy || loading || !companyId ? 0.7 : 1,
                                cursor: shiftBusy || loading || !companyId ? "not-allowed" : "pointer",
                            }}
                        >
                            {shiftBusy ? "Processing..." : "Start shift"}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onCheckOut}
                            disabled={
                                shiftBusy ||
                                loading ||
                                pendingTimingAction != null
                            }
                            style={{
                                ...secondaryButtonStyle,
                                padding: compactDesktop ? "8px 12px" : secondaryButtonStyle.padding,
                                border: `1.5px solid ${MR_THEME.colors.danger}`,
                                background: "#ffffff",
                                color: MR_THEME.colors.danger,
                                opacity:
                                    shiftBusy ||
                                    loading ||
                                    pendingTimingAction != null
                                        ? 0.55
                                        : 1,
                                cursor:
                                    shiftBusy ||
                                    loading ||
                                    pendingTimingAction != null
                                        ? "not-allowed"
                                        : "pointer",
                            }}
                        >
                            {shiftBusy
                                ? "Processing..."
                                : pendingTimingAction
                                  ? "Explanation required"
                                  : "End shift"}
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={onViewWorkOrders}
                        style={{
                            ...secondaryButtonStyle,
                            padding: compactDesktop ? "8px 12px" : secondaryButtonStyle.padding,
                        }}
                    >
                        View work orders
                    </button>
                </div>
            </div>

            {pendingTimingAction ? (
                <div
                    style={{
                        marginBottom: 14,
                        padding: "14px",
                        borderRadius: MR_THEME.radius.control,
                        border: "1px solid #fbbf24",
                        background: "#fffbeb",
                    }}
                >
                    <div
                        style={{
                            fontSize: 14,
                            fontWeight: 900,
                            color: "#92400e",
                            marginBottom: 6,
                        }}
                    >
                        Explanation required
                    </div>

                    <div
                        style={{
                            fontSize: 13,
                            color: "#78350f",
                            lineHeight: 1.5,
                            marginBottom: 10,
                        }}
                    >
                        {pendingTimingAction.action === "check_in"
                            ? "This check-in"
                            : "This check-out"}{" "}
                        is{" "}
                        {Math.abs(
                            pendingTimingAction.requirement
                                .deviation_minutes ?? 0
                        )}{" "}
                        minutes{" "}
                        {pendingTimingAction.requirement.direction}{" "}
                        compared with the scheduled time of{" "}
                        {pendingTimingAction.requirement
                            .scheduled_time}.
                    </div>

                    <textarea
                        value={timingExplanation}
                        onChange={(event) =>
                            onTimingExplanationChange(
                                event.target.value
                            )
                        }
                        rows={3}
                        placeholder="Explain why the shift is starting or ending outside the scheduled window."
                        style={{
                            width: "100%",
                            boxSizing: "border-box",
                            padding: "10px 12px",
                            borderRadius: MR_THEME.radius.control,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            font: "inherit",
                            resize: "vertical",
                            minHeight: 82,
                        }}
                    />

                    <div
                        style={{
                            display: "flex",
                            gap: 8,
                            flexWrap: "wrap",
                            marginTop: 10,
                        }}
                    >
                        <button
                            type="button"
                            onClick={onConfirmTimingAction}
                            disabled={
                                shiftBusy ||
                                !timingExplanation.trim()
                            }
                            style={{
                                ...primaryButtonStyle,
                                opacity:
                                    shiftBusy ||
                                    !timingExplanation.trim()
                                        ? 0.6
                                        : 1,
                            }}
                        >
                            {shiftBusy
                                ? "Processing..."
                                : pendingTimingAction.action ===
                                    "check_in"
                                  ? "Start shift"
                                  : "End shift"}
                        </button>

                        <button
                            type="button"
                            onClick={onCancelTimingAction}
                            disabled={shiftBusy}
                            style={secondaryButtonStyle}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            ) : null}

            {!loading && companyId && openShift ? (
                <div
                    style={{
                        marginBottom: 14,
                        padding: compactDesktop ? "10px 12px" : "12px 14px",
                        borderRadius: MR_THEME.radius.control,
                        border: "1px solid #bbf7d0",
                        background: "#f0fdf4",
                        color: "#166534",
                        fontSize: 14,
                        fontWeight: 700,
                    }}
                >
                    {operationalMessage}
                </div>
            ) : null}

            <div
                style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: compactDesktop ? 10 : 12,
                }}
            >
                {openShift ? (
                    <MetricCard
                        compactDesktop={compactDesktop}
                        label="Current shift"
                        value={shiftElapsed}
                        tone="neutral"
                    />
                ) : null}

                <MetricCard
                    compactDesktop={compactDesktop}
                    label="Worked today"
                    value={shiftSummaryLoading ? "..." : workedTodayLabel}
                    tone={openShift ? "active" : "neutral"}
                />
            </div>

            {shiftMsg ? (
                <div
                    style={{
                        marginTop: 12,
                        fontSize: 13,
                        color: MR_THEME.colors.textSecondary,
                        fontWeight: 700,
                    }}
                >
                    {shiftMsg}
                </div>
            ) : null}
        </div>
    );
}

function MetricCard({
    compactDesktop,
    label,
    value,
    tone,
}: {
    label: string;
    value: string;
    tone: "neutral" | "active";
    compactDesktop?: boolean;
}) {
    const styles =
        tone === "active"
            ? {
                border: `1px solid ${MR_THEME.colors.primarySoft}`,
                background: MR_THEME.colors.cardBgSoft,
                labelColor: MR_THEME.colors.textSecondary,
                valueColor: MR_THEME.colors.primaryHover,
            }
            : {
                border: `1px solid ${MR_THEME.colors.border}`,
                background: MR_THEME.colors.cardBgSoft,
                labelColor: MR_THEME.colors.textSecondary,
                valueColor: MR_THEME.colors.textPrimary,
            };

    return (
        <div
            style={{
                border: styles.border,
                borderRadius: MR_THEME.radius.control,
                padding: compactDesktop ? 12 : 16,
                background: styles.background,
            }}
        >
            <div
                style={{
                    fontSize: 12,
                    color: styles.labelColor,
                    marginBottom: compactDesktop ? 5 : 8,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    fontWeight: 800,
                }}
            >
                {label}
            </div>
            <div
                style={{
                    fontSize: compactDesktop ? 26 : 32,
                    fontWeight: 900,
                    color: styles.valueColor,
                    lineHeight: 1,
                    fontVariantNumeric: "tabular-nums",
                    letterSpacing: "0.02em",
                }}
            >
                {value}
            </div>
        </div>
    );
}

const primaryButtonStyle: React.CSSProperties = {
    padding: "10px 14px",
    borderRadius: MR_THEME.radius.control,
    border: `1px solid ${MR_THEME.colors.primary}`,
    background: MR_THEME.colors.primary,
    color: "#ffffff",
    cursor: "pointer",
    fontWeight: 800,
};

const secondaryButtonStyle: React.CSSProperties = {
    padding: "10px 14px",
    borderRadius: MR_THEME.radius.control,
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textPrimary,
    cursor: "pointer",
    fontWeight: 800,
};
