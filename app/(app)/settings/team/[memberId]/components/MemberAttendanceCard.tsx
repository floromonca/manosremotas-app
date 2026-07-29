"use client";

import type { CSSProperties } from "react";
import {
    cardStyle,
    mutedTextStyle,
} from "../memberDetailStyles";

type MemberAttendanceCardProps = {
    loading: boolean;
    lastCheckInLabel: string;
    lastCheckOutLabel: string;
    shiftsTodayCount: number;
    shiftsWeekCount: number;
};

export default function MemberAttendanceCard({
    loading,
    lastCheckInLabel,
    lastCheckOutLabel,
    shiftsTodayCount,
    shiftsWeekCount,
}: MemberAttendanceCardProps) {
    return (
        <section style={attendanceCardStyle}>
            <div style={headerStyle}>
                <div>
                    <div style={eyebrowStyle}>Attendance</div>
                    <h2 style={titleStyle}>Recent activity</h2>
                </div>

                <div style={countSummaryStyle}>
                    {shiftsWeekCount} shift
                    {shiftsWeekCount === 1 ? "" : "s"} this week
                </div>
            </div>

            {loading ? (
                <div style={mutedTextStyle}>Loading attendance...</div>
            ) : (
                <div style={attendanceGridStyle}>
                    <AttendanceItem
                        label="Last check-in"
                        value={lastCheckInLabel}
                    />
                    <AttendanceItem
                        label="Last check-out"
                        value={lastCheckOutLabel}
                    />
                    <AttendanceItem
                        label="Shifts today"
                        value={String(shiftsTodayCount)}
                        compact
                    />
                    <AttendanceItem
                        label="Shifts this week"
                        value={String(shiftsWeekCount)}
                        compact
                    />
                </div>
            )}
        </section>
    );
}

function AttendanceItem({
    label,
    value,
    compact,
}: {
    label: string;
    value: string;
    compact?: boolean;
}) {
    return (
        <div style={attendanceItemStyle}>
            <div style={itemLabelStyle}>{label}</div>
            <div
                style={{
                    ...itemValueStyle,
                    fontSize: compact ? 22 : 16,
                }}
            >
                {value}
            </div>
        </div>
    );
}

const attendanceCardStyle: CSSProperties = {
    ...cardStyle,
    padding: 22,
    boxShadow: "0 8px 22px rgba(15, 23, 42, 0.04)",
};

const headerStyle: CSSProperties = {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 18,
    flexWrap: "wrap",
};

const eyebrowStyle: CSSProperties = {
    marginBottom: 5,
    color: "#2563eb",
    fontSize: 12,
    fontWeight: 800,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
};

const titleStyle: CSSProperties = {
    margin: 0,
    color: "#111827",
    fontSize: 21,
    lineHeight: 1.2,
    fontWeight: 800,
};

const countSummaryStyle: CSSProperties = {
    padding: "6px 10px",
    borderRadius: 999,
    background: "#f1f5f9",
    color: "#475569",
    fontSize: 12,
    fontWeight: 700,
};

const attendanceGridStyle: CSSProperties = {
    display: "grid",
    gridTemplateColumns: "1.4fr 1.4fr 0.7fr 0.7fr",
    border: "1px solid #e2e8f0",
    borderRadius: 14,
    overflow: "hidden",
    background: "#ffffff",
};

const attendanceItemStyle: CSSProperties = {
    minWidth: 0,
    padding: "16px 18px",
    borderRight: "1px solid #e2e8f0",
};

const itemLabelStyle: CSSProperties = {
    marginBottom: 7,
    color: "#64748b",
    fontSize: 12,
    fontWeight: 700,
};

const itemValueStyle: CSSProperties = {
    color: "#0f172a",
    lineHeight: 1.25,
    fontWeight: 800,
    overflowWrap: "anywhere",
};
