"use client";

import React, { useEffect, useState } from "react";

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
    const [isMobile, setIsMobile] = useState(false);

    useEffect(() => {
        const mediaQuery = window.matchMedia(
            "(max-width: 899px)"
        );

        const updateMobileState = () => {
            setIsMobile(mediaQuery.matches);
        };

        updateMobileState();

        mediaQuery.addEventListener(
            "change",
            updateMobileState
        );

        return () => {
            mediaQuery.removeEventListener(
                "change",
                updateMobileState
            );
        };
    }, []);

    const showDesktopTable =
        compactDesktop && !isMobile;

    return (
        <section
            style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.card,
                background: MR_THEME.colors.cardBg,
                padding: showDesktopTable
                    ? 16
                    : 14,
                boxShadow: MR_THEME.shadows.card,
                minWidth: 0,
                overflow: "hidden",
            }}
        >
            <div
                style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                    marginBottom: 12,
                }}
            >
                <div style={{ minWidth: 0 }}>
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
                            fontSize: showDesktopTable
                                ? 21
                                : 18,
                            lineHeight: 1.25,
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
                        whiteSpace: "nowrap",
                    }}
                >
                    {loading
                        ? "Loading..."
                        : `${shifts.length} record${
                              shifts.length === 1
                                  ? ""
                                  : "s"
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
            ) : showDesktopTable ? (
                <DesktopShiftTable
                    shifts={shifts}
                    companyTimezone={companyTimezone}
                />
            ) : (
                <MobileShiftCards
                    shifts={shifts}
                    companyTimezone={companyTimezone}
                />
            )}
        </section>
    );
}

function DesktopShiftTable({
    shifts,
    companyTimezone,
}: {
    shifts: ShiftRow[];
    companyTimezone: string;
}) {
    return (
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
                                    <ShiftStatusPill
                                        isOpen={isOpen}
                                    />
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

function MobileShiftCards({
    shifts,
    companyTimezone,
}: {
    shifts: ShiftRow[];
    companyTimezone: string;
}) {
    return (
        <div
            style={{
                display: "grid",
                gap: 10,
            }}
        >
            {shifts.map((shift) => {
                const isOpen = !shift.check_out_at;

                return (
                    <article
                        key={shift.shift_id}
                        style={{
                            padding: 12,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            borderRadius:
                                MR_THEME.radius.control,
                            background: isOpen
                                ? "#f7fdf9"
                                : MR_THEME.colors.cardBgSoft,
                        }}
                    >
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent:
                                    "space-between",
                                gap: 10,
                                marginBottom: 12,
                            }}
                        >
                            <strong
                                style={{
                                    color:
                                        MR_THEME.colors
                                            .textPrimary,
                                    fontSize: 15,
                                }}
                            >
                                {formatShiftDate(
                                    shift.check_in_at,
                                    companyTimezone
                                )}
                            </strong>

                            <ShiftStatusPill
                                isOpen={isOpen}
                            />
                        </div>

                        <div
                            style={{
                                display: "grid",
                                gridTemplateColumns:
                                    "repeat(2, minmax(0, 1fr))",
                                gap: 8,
                            }}
                        >
                            <ShiftMetric
                                label="Check-in"
                                value={formatShiftTime(
                                    shift.check_in_at,
                                    companyTimezone
                                )}
                            />

                            <ShiftMetric
                                label="Check-out"
                                value={formatShiftTime(
                                    shift.check_out_at,
                                    companyTimezone
                                )}
                            />

                            <ShiftMetric
                                label="Duration"
                                value={formatShiftDuration(
                                    shift.check_in_at,
                                    shift.check_out_at
                                )}
                                fullWidth
                            />
                        </div>
                    </article>
                );
            })}
        </div>
    );
}

function ShiftStatusPill({
    isOpen,
}: {
    isOpen: boolean;
}) {
    return (
        <span
            style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: 27,
                padding: "0 10px",
                borderRadius: 999,
                background: isOpen
                    ? "#e7f7ee"
                    : MR_THEME.colors.cardBgSoft,
                color: isOpen
                    ? MR_THEME.colors.success
                    : MR_THEME.colors.textSecondary,
                fontSize: 12,
                fontWeight: 850,
                whiteSpace: "nowrap",
            }}
        >
            {isOpen ? "Open" : "Completed"}
        </span>
    );
}

function ShiftMetric({
    label,
    value,
    fullWidth = false,
}: {
    label: string;
    value: string;
    fullWidth?: boolean;
}) {
    return (
        <div
            style={{
                gridColumn: fullWidth
                    ? "1 / -1"
                    : undefined,
                minWidth: 0,
                padding: "9px 10px",
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: 10,
                background: MR_THEME.colors.cardBg,
            }}
        >
            <div
                style={{
                    marginBottom: 4,
                    color: MR_THEME.colors.textMuted,
                    fontSize: 10,
                    fontWeight: 850,
                    letterSpacing: "0.05em",
                    textTransform: "uppercase",
                }}
            >
                {label}
            </div>

            <div
                style={{
                    color: MR_THEME.colors.textPrimary,
                    fontSize: 14,
                    fontWeight: 850,
                    fontVariantNumeric: "tabular-nums",
                }}
            >
                {value}
            </div>
        </div>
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
