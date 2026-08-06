import Link from "next/link";
import { MR_THEME } from "../../../../lib/theme";

type WorkOrdersPageHeaderProps = {
    isTechView: boolean;
    companyName: string | null;
    compactDesktop?: boolean;
    counts?: {
        total: number;
        needsAttention: number;
        activeWork: number;
        readyToInvoice: number;
        history: number;
    };
};

export default function WorkOrdersPageHeader({
    isTechView,
    companyName,
    compactDesktop = false,
    counts,
}: WorkOrdersPageHeaderProps) {
    if (isTechView) {
        return (
            <div style={{ minWidth: 0 }}>
                <div
                    style={{
                        fontSize: 11,
                        textTransform: "uppercase",
                        letterSpacing: "0.1em",
                        color: MR_THEME.colors.textMuted,
                        fontWeight: 900,
                        marginBottom: 6,
                    }}
                >
                    My Day
                </div>

                <h1
                    style={{
                        margin: 0,
                        fontSize: compactDesktop ? 26 : 32,
                        lineHeight: 1.08,
                        fontWeight: 950,
                        letterSpacing: "-0.035em",
                        color: MR_THEME.colors.textPrimary,
                    }}
                >
                    My Work Orders
                </h1>

                <div
                    style={{
                        marginTop: 7,
                        fontSize: 14,
                        color: MR_THEME.colors.textSecondary,
                        lineHeight: 1.5,
                    }}
                >
                    Your assigned and active work for today.
                </div>
            </div>
        );
    }

    const metrics = [
        {
            label: "Total Work Orders",
            value: counts?.total ?? 0,
            accent: MR_THEME.colors.primary,
            background: MR_THEME.colors.primarySoft,
        },
        {
            label: "Needs Attention",
            value: counts?.needsAttention ?? 0,
            accent: "#d97706",
            background: "rgba(217, 119, 6, 0.07)",
        },
        {
            label: "Active Work",
            value: counts?.activeWork ?? 0,
            accent: "#7c3aed",
            background: "rgba(124, 58, 237, 0.06)",
        },
        {
            label: "Billing",
            value: counts?.readyToInvoice ?? 0,
            accent: "#15803d",
            background: "rgba(22, 163, 74, 0.07)",
        },
    ];

    const pipeline = [
        {
            label: "Needs Attention",
            value: counts?.needsAttention ?? 0,
            color: "#b45309",
            background: "rgba(217, 119, 6, 0.08)",
            border: "rgba(217, 119, 6, 0.24)",
        },
        {
            label: "Active Work",
            value: counts?.activeWork ?? 0,
            color: "#6d28d9",
            background: "rgba(124, 58, 237, 0.08)",
            border: "rgba(124, 58, 237, 0.22)",
        },
        {
            label: "Billing",
            value: counts?.readyToInvoice ?? 0,
            color: "#15803d",
            background: "rgba(22, 163, 74, 0.08)",
            border: "rgba(22, 163, 74, 0.24)",
        },
        {
            label: "History",
            value: counts?.history ?? 0,
            color: MR_THEME.colors.textSecondary,
            background: MR_THEME.colors.cardBgSoft,
            border: MR_THEME.colors.border,
        },
    ];

    return (
        <div style={{ display: "grid", gap: 18 }}>
            <div
                style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 18,
                    flexWrap: "wrap",
                }}
            >
                <div style={{ minWidth: 0 }}>
                    <div
                        style={{
                            fontSize: 11,
                            textTransform: "uppercase",
                            letterSpacing: "0.1em",
                            color: MR_THEME.colors.textMuted,
                            fontWeight: 900,
                            marginBottom: 6,
                        }}
                    >
                        Operations workspace
                    </div>

                    <h1
                        style={{
                            margin: 0,
                            fontSize: "clamp(26px, 3vw, 34px)",
                            lineHeight: 1.08,
                            fontWeight: 950,
                            letterSpacing: "-0.035em",
                            color: MR_THEME.colors.textPrimary,
                        }}
                    >
                        Work Orders
                    </h1>

                    <div
                        style={{
                            marginTop: 8,
                            fontSize: 14,
                            color: MR_THEME.colors.textSecondary,
                            lineHeight: 1.5,
                            maxWidth: 700,
                        }}
                    >
                        Coordinate assignments, field execution, completion, and invoicing from one
                        operational workspace.
                    </div>

                    <div
                        style={{
                            marginTop: 10,
                            color: MR_THEME.colors.textMuted,
                            fontSize: 12,
                            fontWeight: 750,
                        }}
                    >
                        Active company: {companyName || "—"}
                    </div>
                </div>

                <Link
                    href="/work-orders/partner-assigned"
                    style={{
                        minHeight: 40,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        border: `1px solid ${MR_THEME.colors.borderStrong}`,
                        background: MR_THEME.colors.cardBg,
                        color: MR_THEME.colors.primary,
                        borderRadius: MR_THEME.radius.control,
                        padding: "9px 13px",
                        fontSize: 13,
                        fontWeight: 900,
                        textDecoration: "none",
                        whiteSpace: "nowrap",
                    }}
                >
                    Partner assigned work
                </Link>
            </div>

            <div
                style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))",
                    gap: 10,
                }}
            >
                {metrics.map((metric) => (
                    <div
                        key={metric.label}
                        style={{
                            minWidth: 0,
                            padding: "12px 13px",
                            borderRadius: MR_THEME.radius.control,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            borderTop: `3px solid ${metric.accent}`,
                            background: metric.background,
                        }}
                    >
                        <div
                            style={{
                                color: MR_THEME.colors.textMuted,
                                fontSize: 10,
                                fontWeight: 900,
                                textTransform: "uppercase",
                                letterSpacing: "0.07em",
                            }}
                        >
                            {metric.label}
                        </div>

                        <div
                            style={{
                                marginTop: 5,
                                color: MR_THEME.colors.textPrimary,
                                fontSize: 19,
                                lineHeight: 1.15,
                                fontWeight: 950,
                            }}
                        >
                            {metric.value}
                        </div>
                    </div>
                ))}
            </div>

            <div
                style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                    flexWrap: "wrap",
                }}
            >
                {pipeline.map((stage, index) => (
                    <div
                        key={stage.label}
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 7,
                        }}
                    >
                        <span
                            style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                minHeight: 28,
                                padding: "5px 9px",
                                borderRadius: MR_THEME.radius.pill,
                                border: `1px solid ${stage.border}`,
                                background: stage.background,
                                color: stage.color,
                                fontSize: 11,
                                fontWeight: 900,
                                whiteSpace: "nowrap",
                            }}
                        >
                            {stage.label}
                            <strong>{stage.value}</strong>
                        </span>

                        {index < pipeline.length - 1 ? (
                            <span
                                aria-hidden="true"
                                style={{
                                    color: MR_THEME.colors.textMuted,
                                    fontSize: 12,
                                    fontWeight: 900,
                                }}
                            >
                                →
                            </span>
                        ) : null}
                    </div>
                ))}
            </div>
        </div>
    );
}
