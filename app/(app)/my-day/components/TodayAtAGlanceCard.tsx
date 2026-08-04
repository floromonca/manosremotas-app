"use client";

import React from "react";
import { MR_THEME } from "../../../../lib/theme";

type Props = {
    compactDesktop?: boolean;
    loading: boolean;
    assignedCount: number;
    inProgressCount: number;
    completedCount: number;
};

export default function TodayAtAGlanceCard({
    compactDesktop = false,
    loading,
    assignedCount,
    inProgressCount,
    completedCount,
}: Props) {
    return (
        <div
            style={{
                height: "100%",
                boxSizing: "border-box",
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.card,
                background: MR_THEME.colors.cardBg,
                padding: compactDesktop ? 16 : 12,
                boxShadow: MR_THEME.shadows.card,
            }}
        >
            <div
                style={{
                    fontSize: 12,
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    color: MR_THEME.colors.textMuted,
                    fontWeight: 800,
                    marginBottom: compactDesktop ? 8 : 8,
                }}
            >
                Today at a glance
            </div>

            <div
                style={{
                    display: "grid",
                    gridTemplateColumns: compactDesktop
                        ? "repeat(3, minmax(0, 1fr))"
                        : "repeat(3, minmax(0, 1fr))",
                    gap: compactDesktop ? 10 : 8,
                }}
            >
                <StatCard
                    label="Assigned"
                    value={loading ? "..." : String(assignedCount)}
                    tone="neutral"
                    compactDesktop={compactDesktop}
                />

                <StatCard
                    label="In progress"
                    value={loading ? "..." : String(inProgressCount)}
                    tone="active"
                    compactDesktop={compactDesktop}
                />

                <StatCard
                    label="Completed"
                    value={loading ? "..." : String(completedCount)}
                    tone="success"
                    compactDesktop={compactDesktop}
                />
            </div>
        </div>
    );
}

function StatCard({
    compactDesktop,
    label,
    value,
    tone,
}: {
    label: string;
    value: string;
    tone: "neutral" | "active" | "success";
    compactDesktop?: boolean;
}) {
    const styles =
        tone === "active"
            ? {
                border: `1px solid ${MR_THEME.colors.primarySoft}`,
                background: MR_THEME.colors.cardBgSoft,
                valueColor: MR_THEME.colors.primaryHover,
            }
            : tone === "success"
                ? {
                    border: "1px solid #bbf7d0",
                    background: "#f0fdf4",
                    valueColor: MR_THEME.colors.success,
                }
                : {
                    border: `1px solid ${MR_THEME.colors.border}`,
                    background: MR_THEME.colors.cardBgSoft,
                    valueColor: MR_THEME.colors.textPrimary,
                };

    return (
        <div
            style={{
                border: styles.border,
                borderRadius: MR_THEME.radius.control,
                minWidth: 0,
                padding: compactDesktop ? 12 : "10px 8px",
                background: styles.background,
            }}
        >
            <div
                style={{
                    fontSize: compactDesktop ? 12 : 10,
                    color: MR_THEME.colors.textSecondary,
                    marginBottom: compactDesktop ? 4 : 5,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    fontWeight: 800,
                }}
            >
                {label}
            </div>

            <div
                style={{
                    fontSize: compactDesktop ? 24 : 22,
                    fontWeight: 900,
                    color: styles.valueColor,
                    lineHeight: 1,
                }}
            >
                {value}
            </div>
        </div>
    );
}
