import React from "react";
import { MR_THEME } from "../../../../lib/theme";

type WorkOrderHeaderProps = {
    workOrderId: string;
    title: string;
    myRole: string | null;
    invoiceId: string | null | undefined;
    invoiceStatus: string | null;
    isAdmin: boolean;
    syncingInvoice: boolean;
    anyPendingPricing: boolean;
    hasInvoice: boolean;
    invoiceIsDraft: boolean;
    prettyInvoiceStatus: (status: string | null | undefined) => string;
    invoiceBadgeStyle: (status: string | null | undefined) => React.CSSProperties;
    onOpenInvoice: () => void;
    onSyncInvoice: () => void;
    onBack: () => void;
    showForm: boolean;
    onToggleForm: () => void;
};

export default function WorkOrderDetailHeader({
    workOrderId,
    title,
    myRole,
    invoiceId,
    invoiceStatus,
    isAdmin,
    syncingInvoice,
    anyPendingPricing,
    hasInvoice,
    invoiceIsDraft,
    prettyInvoiceStatus,
    invoiceBadgeStyle,
    onOpenInvoice,
    onSyncInvoice,
    onBack,
}: WorkOrderHeaderProps) {
    return (
        <header
            style={{
                borderRadius: MR_THEME.radius.card,
                border: `1px solid ${MR_THEME.colors.border}`,
                background: MR_THEME.colors.cardBg,
                boxShadow: MR_THEME.shadows.card,
                overflow: "hidden",
                marginBottom: 12,
            }}
        >
            <div
                style={{
                    display: "grid",
                    gridTemplateColumns:
                        "repeat(auto-fit, minmax(min(100%, 320px), 1fr))",
                    gap: 18,
                    alignItems: "center",
                    padding: "18px 20px",
                }}
            >
                <div
                    style={{
                        minWidth: 0,
                        display: "grid",
                        gap: 8,
                    }}
                >
                    <button
                        type="button"
                        onClick={onBack}
                        style={{
                            justifySelf: "start",
                            border: "none",
                            background: "transparent",
                            color: MR_THEME.colors.primary,
                            padding: 0,
                            fontSize: 13,
                            fontWeight: 850,
                            cursor: "pointer",
                        }}
                    >
                        ← Back to Work Orders
                    </button>

                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                        }}
                    >
                        <span
                            style={{
                                fontSize: 11,
                                textTransform: "uppercase",
                                letterSpacing: "0.1em",
                                color: MR_THEME.colors.textMuted,
                                fontWeight: 900,
                            }}
                        >
                            Work Order
                        </span>

                        <span
                            style={{
                                padding: "5px 9px",
                                borderRadius: MR_THEME.radius.pill,
                                background: MR_THEME.colors.cardBgSoft,
                                border: `1px solid ${MR_THEME.colors.border}`,
                                color: MR_THEME.colors.textSecondary,
                                fontSize: 11,
                                fontWeight: 850,
                                fontFamily: "monospace",
                            }}
                        >
                            {workOrderId.slice(0, 8)}
                        </span>

                        {isAdmin ? (
                            <span
                                style={{
                                    padding: "5px 9px",
                                    borderRadius: MR_THEME.radius.pill,
                                    background: MR_THEME.colors.cardBgSoft,
                                    border: `1px solid ${MR_THEME.colors.border}`,
                                    color: MR_THEME.colors.textSecondary,
                                    fontSize: 11,
                                    fontWeight: 850,
                                    textTransform: "capitalize",
                                }}
                            >
                                {myRole ?? "—"}
                            </span>
                        ) : null}
                    </div>

                    <h1
                        style={{
                            margin: 0,
                            color: MR_THEME.colors.textPrimary,
                            fontSize: "clamp(22px, 3vw, 30px)",
                            lineHeight: 1.12,
                            fontWeight: 950,
                            letterSpacing: "-0.025em",
                            wordBreak: "break-word",
                        }}
                    >
                        {title || "Work Order"}
                    </h1>
                </div>

                {isAdmin ? (
                    <div
                        style={{
                            justifySelf: "stretch",
                            display: "grid",
                            gap: 10,
                            alignContent: "center",
                        }}
                    >
                        {invoiceId ? (
                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "flex-end",
                                    alignItems: "center",
                                    gap: 8,
                                    flexWrap: "wrap",
                                }}
                            >
                                <span
                                    style={{
                                        padding: "6px 10px",
                                        borderRadius: MR_THEME.radius.pill,
                                        border: `1px solid ${MR_THEME.colors.border}`,
                                        background: MR_THEME.colors.cardBgSoft,
                                        color: MR_THEME.colors.textSecondary,
                                        fontSize: 12,
                                        fontWeight: 800,
                                    }}
                                >
                                    Invoice{" "}
                                    <span style={{ fontFamily: "monospace" }}>
                                        {String(invoiceId).slice(0, 8)}
                                    </span>
                                </span>

                                {invoiceStatus ? (
                                    <span
                                        style={{
                                            padding: "6px 10px",
                                            borderRadius: MR_THEME.radius.pill,
                                            fontSize: 11,
                                            fontWeight: 900,
                                            letterSpacing: "0.04em",
                                            ...invoiceBadgeStyle(invoiceStatus),
                                        }}
                                    >
                                        {prettyInvoiceStatus(invoiceStatus)}
                                    </span>
                                ) : null}
                            </div>
                        ) : (
                            <div
                                style={{
                                    justifySelf: "end",
                                    color: MR_THEME.colors.textMuted,
                                    fontSize: 12,
                                    fontWeight: 750,
                                }}
                            >
                                No invoice linked yet
                            </div>
                        )}

                        <div
                            style={{
                                display: "flex",
                                justifyContent: "flex-end",
                                alignItems: "center",
                                gap: 8,
                                flexWrap: "wrap",
                            }}
                        >
                            {invoiceId ? (
                                <button
                                    type="button"
                                    onClick={onOpenInvoice}
                                    style={{
                                        minHeight: 38,
                                        padding: "9px 13px",
                                        borderRadius: MR_THEME.radius.control,
                                        border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                        background: MR_THEME.colors.cardBg,
                                        color: MR_THEME.colors.textPrimary,
                                        cursor: "pointer",
                                        fontWeight: 850,
                                        fontSize: 12,
                                    }}
                                >
                                    Open Invoice
                                </button>
                            ) : null}

                            <button
                                type="button"
                                onClick={onSyncInvoice}
                                disabled={
                                    syncingInvoice ||
                                    anyPendingPricing ||
                                    (hasInvoice && !invoiceIsDraft)
                                }
                                title={
                                    anyPendingPricing
                                        ? "Approve pending pricing first."
                                        : hasInvoice && !invoiceIsDraft
                                            ? `Invoice is ${prettyInvoiceStatus(invoiceStatus)} and can no longer be synced.`
                                            : "Sync priced items to the invoice."
                                }
                                style={{
                                    minHeight: 38,
                                    padding: "9px 13px",
                                    borderRadius: MR_THEME.radius.control,
                                    border: `1px solid ${
                                        hasInvoice && !invoiceIsDraft
                                            ? MR_THEME.colors.borderStrong
                                            : MR_THEME.colors.primary
                                    }`,
                                    background:
                                        hasInvoice && !invoiceIsDraft
                                            ? MR_THEME.colors.cardBgSoft
                                            : MR_THEME.colors.primary,
                                    color:
                                        hasInvoice && !invoiceIsDraft
                                            ? MR_THEME.colors.textMuted
                                            : "#ffffff",
                                    cursor:
                                        syncingInvoice ||
                                        anyPendingPricing ||
                                        (hasInvoice && !invoiceIsDraft)
                                            ? "not-allowed"
                                            : "pointer",
                                    fontWeight: 900,
                                    fontSize: 12,
                                    opacity:
                                        syncingInvoice ||
                                        anyPendingPricing ||
                                        (hasInvoice && !invoiceIsDraft)
                                            ? 0.7
                                            : 1,
                                }}
                            >
                                {syncingInvoice
                                    ? "Syncing..."
                                    : hasInvoice
                                        ? "Sync Invoice"
                                        : "Create Invoice"}
                            </button>
                        </div>
                    </div>
                ) : null}
            </div>
        </header>
    );
}
