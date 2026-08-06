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
    scheduledHoursLabel: string;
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
    scheduledHoursLabel,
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
    const shiftStatusLabel = loading
        ? "Checking shift"
        : !companyId
          ? "No company"
          : openShift
            ? "On shift"
            : "Shift closed";

    const checkedInLabel = openShift?.check_in_at
        ? new Date(openShift.check_in_at).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
          })
        : null;

    return (
        <section
            style={{
                border: `1px solid ${MR_THEME.colors.primarySoft}`,
                borderRadius: MR_THEME.radius.card,
                background:
                    "linear-gradient(135deg, #ffffff 0%, #f7faff 100%)",
                padding: compactDesktop ? 20 : 22,
                boxShadow: MR_THEME.shadows.card,
            }}
        >
            <div
                style={{
                    display: "grid",
                    gridTemplateColumns: compactDesktop
                        ? "minmax(0, 1.15fr) minmax(210px, 0.8fr) minmax(190px, 0.7fr)"
                        : "1fr",
                    gap: compactDesktop ? 22 : 18,
                    alignItems: "stretch",
                }}
            >
                <div
                    style={{
                        minWidth: 0,
                        paddingRight: compactDesktop ? 20 : 0,
                        borderRight: compactDesktop
                            ? `1px solid ${MR_THEME.colors.border}`
                            : "none",
                    }}
                >
                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                            marginBottom: 12,
                        }}
                    >
                        <span style={eyebrowStyle}>Current shift</span>

                        <span
                            style={{
                                ...statusPillStyle,
                                background: openShift
                                    ? "#e7f7ee"
                                    : MR_THEME.colors.cardBgSoft,
                                color: openShift
                                    ? MR_THEME.colors.success
                                    : MR_THEME.colors.textSecondary,
                            }}
                        >
                            {shiftStatusLabel}
                        </span>
                    </div>

                    <div
                        style={{
                            fontSize: compactDesktop ? 34 : 32,
                            fontWeight: 900,
                            lineHeight: 1.05,
                            letterSpacing: "-0.035em",
                            color: MR_THEME.colors.textPrimary,
                            marginBottom: 8,
                        }}
                    >
                        {loading ? "Checking schedule" : scheduleLabel}
                    </div>

                    <div
                        style={{
                            fontSize: 13,
                            lineHeight: 1.5,
                            color: MR_THEME.colors.textMuted,
                            marginBottom: 18,
                        }}
                    >
                        {loading
                            ? "Loading today’s scheduled hours."
                            : scheduleDetail}
                    </div>

                    <div
                        style={{
                            display: "grid",
                            gap: 10,
                            fontSize: 13,
                            color: MR_THEME.colors.textSecondary,
                        }}
                    >
                        <div>
                            <strong style={{ color: MR_THEME.colors.textPrimary }}>
                                Today
                            </strong>
                            {" · "}
                            {new Date().toLocaleDateString([], {
                                weekday: "long",
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                            })}
                        </div>

                        <div>{operationalMessage}</div>
                    </div>
                </div>

                <div
                    style={{
                        minWidth: 0,
                        display: "grid",
                        alignContent: "center",
                        gap: 12,
                        paddingRight: compactDesktop ? 20 : 0,
                        borderRight: compactDesktop
                            ? `1px solid ${MR_THEME.colors.border}`
                            : "none",
                    }}
                >
                    <div>
                        <div style={metricLabelStyle}>
                            {openShift ? "Live shift" : "Worked today"}
                        </div>

                        <div
                            style={{
                                fontSize: compactDesktop ? 38 : 34,
                                fontWeight: 900,
                                lineHeight: 1,
                                letterSpacing: "0.02em",
                                fontVariantNumeric: "tabular-nums",
                                color: openShift
                                    ? MR_THEME.colors.primaryHover
                                    : MR_THEME.colors.textPrimary,
                            }}
                        >
                            {openShift
                                ? shiftElapsed
                                : shiftSummaryLoading
                                  ? "..."
                                  : workedTodayLabel}
                        </div>
                    </div>

                    {openShift ? (
                        <div
                            style={{
                                padding: "12px 14px",
                                border: `1px solid ${MR_THEME.colors.border}`,
                                borderRadius: MR_THEME.radius.control,
                                background: MR_THEME.colors.cardBg,
                            }}
                        >
                            <div style={metricLabelStyle}>Started at</div>
                            <strong
                                style={{
                                    color: MR_THEME.colors.textPrimary,
                                    fontSize: 16,
                                }}
                            >
                                {checkedInLabel}
                            </strong>
                        </div>
                    ) : (
                        <div
                            style={{
                                padding: "12px 14px",
                                border: `1px solid ${MR_THEME.colors.border}`,
                                borderRadius: MR_THEME.radius.control,
                                background: MR_THEME.colors.cardBgSoft,
                            }}
                        >
                            <div style={metricLabelStyle}>
                                Scheduled today
                            </div>
                            <strong
                                style={{
                                    color: MR_THEME.colors.textPrimary,
                                    fontSize: 16,
                                    fontVariantNumeric: "tabular-nums",
                                }}
                            >
                                {scheduledHoursLabel}
                            </strong>
                        </div>
                    )}
                </div>

                <div
                    style={{
                        display: "grid",
                        alignContent: "center",
                        gap: 10,
                    }}
                >
                    {!openShift ? (
                        <button
                            type="button"
                            onClick={onCheckIn}
                            disabled={shiftBusy || loading || !companyId}
                            style={{
                                ...primaryButtonStyle,
                                minHeight: 48,
                                opacity:
                                    shiftBusy || loading || !companyId
                                        ? 0.65
                                        : 1,
                                cursor:
                                    shiftBusy || loading || !companyId
                                        ? "not-allowed"
                                        : "pointer",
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
                                ...primaryButtonStyle,
                                minHeight: 48,
                                background: MR_THEME.colors.primary,
                                opacity:
                                    shiftBusy ||
                                    loading ||
                                    pendingTimingAction != null
                                        ? 0.6
                                        : 1,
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
                            minHeight: 44,
                        }}
                    >
                        View work orders
                    </button>
                </div>
            </div>

            {pendingTimingAction ? (
                <div
                    style={{
                        marginTop: 18,
                        padding: 16,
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
                        {pendingTimingAction.requirement.scheduled_time}.
                    </div>

                    <textarea
                        value={timingExplanation}
                        onChange={(event) =>
                            onTimingExplanationChange(event.target.value)
                        }
                        rows={3}
                        placeholder="Explain why the shift is starting or ending outside the scheduled window."
                        style={{
                            width: "100%",
                            boxSizing: "border-box",
                            minHeight: 82,
                            padding: "10px 12px",
                            border: `1px solid ${MR_THEME.colors.border}`,
                            borderRadius: MR_THEME.radius.control,
                            font: "inherit",
                            resize: "vertical",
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
                                shiftBusy || !timingExplanation.trim()
                            }
                            style={{
                                ...primaryButtonStyle,
                                opacity:
                                    shiftBusy || !timingExplanation.trim()
                                        ? 0.6
                                        : 1,
                            }}
                        >
                            {shiftBusy
                                ? "Processing..."
                                : pendingTimingAction.action === "check_in"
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

            {shiftMsg ? (
                <div
                    style={{
                        marginTop: 14,
                        padding: "10px 12px",
                        borderRadius: MR_THEME.radius.control,
                        background: "#f0fdf4",
                        color: "#166534",
                        fontSize: 13,
                        fontWeight: 750,
                    }}
                >
                    {shiftMsg}
                </div>
            ) : null}
        </section>
    );
}

const eyebrowStyle: React.CSSProperties = {
    color: MR_THEME.colors.textMuted,
    fontSize: 12,
    fontWeight: 850,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
};

const statusPillStyle: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    minHeight: 26,
    padding: "0 10px",
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 850,
};

const metricLabelStyle: React.CSSProperties = {
    marginBottom: 6,
    color: MR_THEME.colors.textMuted,
    fontSize: 12,
    fontWeight: 850,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
};

const primaryButtonStyle: React.CSSProperties = {
    padding: "10px 16px",
    borderRadius: MR_THEME.radius.control,
    border: `1px solid ${MR_THEME.colors.primary}`,
    background: MR_THEME.colors.primary,
    color: "#ffffff",
    cursor: "pointer",
    fontWeight: 850,
};

const secondaryButtonStyle: React.CSSProperties = {
    padding: "10px 14px",
    borderRadius: MR_THEME.radius.control,
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textPrimary,
    cursor: "pointer",
    fontWeight: 850,
};
