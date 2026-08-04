"use client";

import React from "react";

import type { ShiftRow } from "../../../../lib/supabase/shifts";
import { MR_THEME } from "../../../../lib/theme";

type RecentShiftActivityCardProps = {
    compactDesktop?: boolean;
    loading: boolean;
    shifts: ShiftRow[];
    companyTimezone: string;
};

function formatShiftDate(
    value: string,
    companyTimezone: string
) {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: companyTimezone,
        weekday: "short",
        month: "short",
        day: "numeric",
    }).format(new Date(value));
}

function formatShiftTime(
    value: string | null,
    companyTimezone: string
) {
    if (!value) return "—";

    return new Intl.DateTimeFormat("en-CA", {
        timeZone: companyTimezone,
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(value));
}

function formatShiftDuration(
    checkInAt: string,
    checkOutAt: string | null
) {
    if (!checkOutAt) return "In progress";

    const start = new Date(checkInAt).getTime();
    const end = new Date(checkOutAt).getTime();

    if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        end <= start
    ) {
        return "—";
    }

    const totalMinutes = Math.floor(
        (end - start) / 60000
    );
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    return `${hours}h ${String(minutes).padStart(
        2,
        "0"
    )}m`;
}

export default function RecentShiftActivityCard({
    compactDesktop = false,
    loading,
    shifts,
    companyTimezone,
}: RecentShiftActivityCardProps) {
    return (
        <section
            style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.card,
                background: MR_THEME.colors.cardBg,
                padding: compactDesktop
                    ? 16
                    : MR_THEME.layout.cardPadding,
                boxShadow: MR_THEME.shadows.card,
            }}
        >
            <div
                style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 14,
                    flexWrap: "wrap",
                    marginBottom: 12,
                }}
            >
                <div>
                    <p
                        style={{
                            margin: 0,
                            color: MR_THEME.colors.textMuted,
                            fontSize: 12,
                            fontWeight: 850,
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                        }}
                    >
                        Recent shift activity
                    </p>

                    <h2
                        style={{
                            margin: "5px 0 0",
                            color: MR_THEME.colors.textPrimary,
                            fontSize: 21,
                            lineHeight: 1.2,
                            fontWeight: 900,
                        }}
                    >
                        Your latest check-ins and check-outs
                    </h2>
                </div>

                <span
                    style={{
                        display: "inline-flex",
                        alignItems: "center",
                        minHeight: 28,
                        padding: "0 10px",
                        borderRadius: 999,
                        background: MR_THEME.colors.cardBgSoft,
                        color: MR_THEME.colors.textSecondary,
                        fontSize: 12,
                        fontWeight: 850,
                    }}
                >
                    {loading
                        ? "Loading..."
                        : `${shifts.length} record${
                              shifts.length === 1 ? "" : "s"
                          }`}
                </span>
            </div>

            {loading ? (
                <div style={emptyStateStyle}>
                    Loading recent shift activity...
                </div>
            ) : shifts.length === 0 ? (
                <div style={emptyStateStyle}>
                    No shift activity has been recorded yet.
                </div>
            ) : (
                <div
                    style={{
                        overflowX: "auto",
                        border: `1px solid ${MR_THEME.colors.border}`,
                        borderRadius: MR_THEME.radius.control,
                    }}
                >
                    <table
                        style={{
                            width: "100%",
                            minWidth: 620,
                            borderCollapse: "collapse",
                        }}
                    >
                        <thead>
                            <tr
                                style={{
                                    background:
                                        MR_THEME.colors.cardBgSoft,
                                }}
                            >
                                {[
                                    "Date",
                                    "Check-in",
                                    "Check-out",
                                    "Duration",
                                    "Status",
                                ].map((label) => (
                                    <th
                                        key={label}
                                        style={headCellStyle}
                                    >
                                        {label}
                                    </th>
                                ))}
                            </tr>
                        </thead>

                        <tbody>
                            {shifts.map((shift) => {
                                const isOpen =
                                    !shift.check_out_at;

                                return (
                                    <tr key={shift.shift_id}>
                                        <td style={bodyCellStyle}>
                                            <strong>
                                                {formatShiftDate(
                                                    shift.check_in_at,
                                                    companyTimezone
                                                )}
                                            </strong>
                                        </td>

                                        <td style={bodyCellStyle}>
                                            {formatShiftTime(
                                                shift.check_in_at,
                                                companyTimezone
                                            )}
                                        </td>

                                        <td style={bodyCellStyle}>
                                            {formatShiftTime(
                                                shift.check_out_at,
                                                companyTimezone
                                            )}
                                        </td>

                                        <td style={bodyCellStyle}>
                                            {formatShiftDuration(
                                                shift.check_in_at,
                                                shift.check_out_at
                                            )}
                                        </td>

                                        <td style={bodyCellStyle}>
                                            <span
                                                style={{
                                                    display:
                                                        "inline-flex",
                                                    alignItems:
                                                        "center",
                                                    minHeight: 27,
                                                    padding:
                                                        "0 10px",
                                                    borderRadius: 999,
                                                    background: isOpen
                                                        ? "#e7f7ee"
                                                        : MR_THEME
                                                              .colors
                                                              .cardBgSoft,
                                                    color: isOpen
                                                        ? MR_THEME
                                                              .colors
                                                              .success
                                                        : MR_THEME
                                                              .colors
                                                              .textSecondary,
                                                    fontSize: 12,
                                                    fontWeight: 850,
                                                }}
                                            >
                                                {isOpen
                                                    ? "Open"
                                                    : "Completed"}
                                            </span>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

const emptyStateStyle: React.CSSProperties = {
    padding: 16,
    border: `1px dashed ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBgSoft,
    color: MR_THEME.colors.textSecondary,
    fontSize: 14,
};

const headCellStyle: React.CSSProperties = {
    padding: "10px 12px",
    borderBottom: `1px solid ${MR_THEME.colors.border}`,
    color: MR_THEME.colors.textMuted,
    fontSize: 11,
    fontWeight: 850,
    letterSpacing: "0.04em",
    textAlign: "left",
    textTransform: "uppercase",
    whiteSpace: "nowrap",
};

const bodyCellStyle: React.CSSProperties = {
    padding: "11px 12px",
    borderBottom: `1px solid ${MR_THEME.colors.border}`,
    color: MR_THEME.colors.textPrimary,
    fontSize: 13,
    whiteSpace: "nowrap",
};
