"use client";

import React from "react";
import { MR_THEME } from "../../../../lib/theme";

type Row = {
    work_order_id: string;
    job_type?: string | null;
    customer_name?: string | null;
    service_address?: string | null;
    status: string;
};

type Props = {
    compactDesktop?: boolean;
    rows: Row[];
    onOpenWorkOrder: (workOrderId: string) => void;
};

export default function RecentWorkOrdersCard({
    compactDesktop = false,
    rows,
    onOpenWorkOrder,
}: Props) {
    return (
        <div
            style={{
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
                Recent work orders
            </div>

            {rows.length === 0 ? (
                <div
                    style={{
                        padding: compactDesktop ? 10 : 9,
                        borderRadius: MR_THEME.radius.control,
                        border: `1px dashed ${MR_THEME.colors.border}`,
                        background: MR_THEME.colors.cardBgSoft,
                        color: MR_THEME.colors.textSecondary,
                        fontSize: 14,
                    }}
                >
                    No recent work orders.
                </div>
            ) : (
                <div
                    style={{
                        display: "grid",
                        gap: compactDesktop ? 8 : 8,
                    }}
                >
                    {rows.map((row) => (
                        <div
                            key={row.work_order_id}
                            style={{
                                padding: compactDesktop
                                    ? 12
                                    : 10,
                                borderRadius:
                                    MR_THEME.radius.control,
                                border: `1px solid ${MR_THEME.colors.border}`,
                                background:
                                    MR_THEME.colors.cardBgSoft,
                                display: "grid",
                                gridTemplateColumns:
                                    "minmax(0, 1fr) auto",
                                alignItems: "center",
                                gap: compactDesktop ? 10 : 8,
                            }}
                        >
                            <div style={{ minWidth: 0, flex: 1 }}>
                                <div
                                    style={{
                                        fontWeight: 800,
                                        color:
                                            MR_THEME.colors
                                                .textPrimary,
                                        marginBottom:
                                            compactDesktop ? 4 : 3,
                                        fontSize:
                                            compactDesktop
                                                ? 16
                                                : 14,
                                        lineHeight: 1.25,
                                    }}
                                >
                                    {row.job_type || "Work order"}
                                </div>

                                <div
                                    style={{
                                        fontSize:
                                            compactDesktop
                                                ? 13
                                                : 12,
                                        color:
                                            MR_THEME.colors
                                                .textSecondary,
                                        marginBottom: 2,
                                    }}
                                >
                                    {row.customer_name || "No customer"}
                                </div>

                                <div
                                    style={{
                                        fontSize:
                                            compactDesktop
                                                ? 12
                                                : 11,
                                        color:
                                            MR_THEME.colors
                                                .textMuted,
                                        lineHeight: 1.35,
                                    }}
                                >
                                    {row.service_address || "No address"}
                                </div>
                            </div>

                            <button
                                onClick={() => onOpenWorkOrder(row.work_order_id)}
                                    style={{
                                    padding: compactDesktop
                                        ? "7px 11px"
                                        : "7px 10px",
                                    borderRadius: MR_THEME.radius.control,
                                    border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                    background: MR_THEME.colors.cardBg,
                                    color: MR_THEME.colors.textPrimary,
                                    fontWeight: 800,
                                    cursor: "pointer",
                                }}
                            >
                                Open
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
