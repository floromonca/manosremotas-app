"use client";

import type { CSSProperties } from "react";
import {
    cardStyle,
    mutedTextStyle,
} from "../memberDetailStyles";

type MemberWorkSummaryCardProps = {
    loading: boolean;
    hasOpenShift: boolean;
    workedTodayLabel: string;
    workedWeekLabel: string;
};

export default function MemberWorkSummaryCard({
    loading,
    hasOpenShift,
    workedTodayLabel,
    workedWeekLabel,
}: MemberWorkSummaryCardProps) {
    return (
        <section style={summaryCardStyle}>
            {loading ? (
                <div style={mutedTextStyle}>Loading work summary...</div>
            ) : (
                <>
                    <div style={headerStyle}>
                        <div>
                            <div style={eyebrowStyle}>Current work status</div>
                            <div style={statusRowStyle}>
                                <span
                                    style={
                                        hasOpenShift
                                            ? activeIndicatorStyle
                                            : inactiveIndicatorStyle
                                    }
                                />
                                <h2 style={statusTitleStyle}>
                                    {hasOpenShift ? "Checked in" : "Off shift"}
                                </h2>
                            </div>
                            <p style={statusDetailStyle}>
                                {hasOpenShift
                                    ? "This member currently has an active shift."
                                    : "This member does not have an active shift."}
                            </p>
                        </div>

                        <span
                            style={
                                hasOpenShift
                                    ? activeBadgeStyle
                                    : inactiveBadgeStyle
                            }
                        >
                            {hasOpenShift ? "Active shift" : "No active shift"}
                        </span>
                    </div>

                    <div style={metricsGridStyle}>
                        <MetricCard
                            label="Worked today"
                            value={workedTodayLabel}
                        />
                        <MetricCard
                            label="Worked this week"
                            value={workedWeekLabel}
                        />
                    </div>
                </>
            )}
        </section>
    );
}

function MetricCard({
    label,
    value,
}: {
    label: string;
    value: string;
}) {
    return (
        <div style={metricCardStyle}>
            <div style={metricLabelStyle}>{label}</div>
            <div style={metricValueStyle}>{value}</div>
        </div>
    );
}

const summaryCardStyle: CSSProperties = {
    ...cardStyle,
    padding: 24,
    background:
        "linear-gradient(135deg, #ffffff 0%, #f8fbff 100%)",
    boxShadow: "0 10px 28px rgba(15, 23, 42, 0.06)",
};

const headerStyle: CSSProperties = {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 20,
    marginBottom: 22,
    flexWrap: "wrap",
};

const eyebrowStyle: CSSProperties = {
    marginBottom: 7,
    color: "#2563eb",
    fontSize: 12,
    fontWeight: 800,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
};

const statusRowStyle: CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 10,
};

const statusTitleStyle: CSSProperties = {
    margin: 0,
    color: "#111827",
    fontSize: 26,
    lineHeight: 1.15,
    fontWeight: 800,
};

const statusDetailStyle: CSSProperties = {
    margin: "8px 0 0",
    color: "#64748b",
    fontSize: 14,
    lineHeight: 1.45,
};

const activeIndicatorStyle: CSSProperties = {
    width: 12,
    height: 12,
    borderRadius: 999,
    background: "#22c55e",
    boxShadow: "0 0 0 5px rgba(34, 197, 94, 0.12)",
};

const inactiveIndicatorStyle: CSSProperties = {
    width: 12,
    height: 12,
    borderRadius: 999,
    background: "#94a3b8",
    boxShadow: "0 0 0 5px rgba(148, 163, 184, 0.12)",
};

const activeBadgeStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    minHeight: 30,
    padding: "0 12px",
    border: "1px solid #bbf7d0",
    borderRadius: 999,
    background: "#ecfdf3",
    color: "#166534",
    fontSize: 12,
    fontWeight: 800,
};

const inactiveBadgeStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    minHeight: 30,
    padding: "0 12px",
    border: "1px solid #e2e8f0",
    borderRadius: 999,
    background: "#f8fafc",
    color: "#475569",
    fontSize: 12,
    fontWeight: 800,
};

const metricsGridStyle: CSSProperties = {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: 14,
};

const metricCardStyle: CSSProperties = {
    padding: "16px 18px",
    border: "1px solid #dbe4f0",
    borderRadius: 14,
    background: "rgba(255, 255, 255, 0.88)",
};

const metricLabelStyle: CSSProperties = {
    marginBottom: 7,
    color: "#64748b",
    fontSize: 12,
    fontWeight: 700,
};

const metricValueStyle: CSSProperties = {
    color: "#0f172a",
    fontFamily:
        "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    fontSize: 21,
    lineHeight: 1.2,
    fontWeight: 800,
};
