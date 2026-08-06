"use client";

import React, { useState } from "react";
import { MR_THEME } from "@/lib/theme";

type WorkOrderItem = {
    item_id: string;
    description: string | null;
    quantity: number | null;
    qty_planned: number | null;
    qty_done: number | null;
    unit_price: number | null;
    taxable: boolean | null;
    pending_pricing?: boolean | null;
    pricing_status?: string | null;
    tech_note?: string | null;
    uom: string | null;
};
type EditItemDraft = {
    description: string;
    uom: string;
    qty_planned: string;
    unit_price: string;
    taxable: boolean;
};
type Props = {
    items: WorkOrderItem[];
    isAdmin: boolean;
    priceDraft: Record<string, number>;
    setPriceDraft: React.Dispatch<React.SetStateAction<Record<string, number>>>;
    savingPrice: Record<string, boolean>;
    updateQtyDone: (itemId: string, newQtyDone: number | null) => void | Promise<void>;
    updateTechNote: (itemId: string, note: string) => void | Promise<void>;
    priceItem: (itemId: string) => void | Promise<void>;
    updateWorkOrderItem: (
        itemId: string,
        payload: {
            description: string;
            uom: string | null;
            qty_planned: number | null;
            unit_price: number | null;
            taxable: boolean;
        }
    ) => void | Promise<void>;
    invoiceIsLocked: boolean;
    hasInvoice: boolean;
    invoiceStatus: string | null;
    canUpdateExecution: boolean;
    executionBlockedReason: string | null;
};

function money(value: number) {
    return new Intl.NumberFormat("en-CA", {
        style: "currency",
        currency: "CAD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(Number(value ?? 0));
}

export default function WorkOrderItemsTable({
    items,
    isAdmin,
    priceDraft,
    setPriceDraft,
    savingPrice,
    updateQtyDone,
    updateTechNote,
    priceItem,
    updateWorkOrderItem,
    invoiceIsLocked,
    hasInvoice,
    invoiceStatus,
    canUpdateExecution,
    executionBlockedReason,
}: Props) {
    const executionDisabled =
        invoiceIsLocked ||
        (!isAdmin && !canUpdateExecution);
    const [openNoteItemId, setOpenNoteItemId] = React.useState<string | null>(null);
    const [editingItemId, setEditingItemId] = React.useState<string | null>(null);
    const [editDraft, setEditDraft] = React.useState<EditItemDraft | null>(null);
    const [savingEditItemId, setSavingEditItemId] = React.useState<string | null>(null);
    const [localQtyDone, setLocalQtyDone] = useState<Record<string, string>>({});
    const [isMobile, setIsMobile] = React.useState(false);
    React.useEffect(() => {
        const checkMobile = () => {
            setIsMobile(window.innerWidth < 768);
        };

        checkMobile();
        window.addEventListener("resize", checkMobile);

        return () => window.removeEventListener("resize", checkMobile);
    }, []);
    function startEditItem(item: WorkOrderItem) {
        if (invoiceIsLocked) {
            alert("This work order is already invoiced and billing items are read-only.");
            return;
        }

        if (!isAdmin) {
            alert("Only admin users can edit work order items.");
            return;
        }

        setEditingItemId(item.item_id);
        setEditDraft({
            description: item.description ?? "",
            uom: item.uom ?? "",
            qty_planned:
                item.qty_planned === null || item.qty_planned === undefined
                    ? ""
                    : String(item.qty_planned),
            unit_price:
                item.unit_price === null || item.unit_price === undefined
                    ? "0"
                    : String(item.unit_price),
            taxable: Boolean(item.taxable),
        });
    }

    function cancelEditItem() {
        setEditingItemId(null);
        setEditDraft(null);
    }

    async function saveEditItem(itemId: string) {
        if (!editDraft) return;

        const description = editDraft.description.trim();

        if (!description) {
            alert("Item description is required.");
            return;
        }

        const qtyPlanned =
            editDraft.qty_planned.trim() === "" ? null : Number(editDraft.qty_planned);

        if (qtyPlanned !== null && (!Number.isFinite(qtyPlanned) || qtyPlanned <= 0)) {
            alert("Planned quantity must be greater than 0.");
            return;
        }

        const unitPrice =
            editDraft.unit_price.trim() === "" ? 0 : Number(editDraft.unit_price);

        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
            alert("Unit price must be 0 or greater.");
            return;
        }

        try {
            setSavingEditItemId(itemId);

            await updateWorkOrderItem(itemId, {
                description,
                uom: editDraft.uom.trim() === "" ? null : editDraft.uom.trim(),
                qty_planned: qtyPlanned,
                unit_price: unitPrice,
                taxable: editDraft.taxable,
            });

            setEditingItemId(null);
            setEditDraft(null);
        } finally {
            setSavingEditItemId(null);
        }
    }
    if (items.length === 0) {
        return (
            <div style={{
                marginTop: 10,
                padding: 18,
                borderRadius: 14,
                border: "1px dashed #d1d5db",
                background: "#fafafa",
                color: "#6b7280",
            }}
            >
                No items yet.
            </div>
        );
    }

    const grandTotal = items.reduce((acc, it) => {
        const hasPlanned = it.qty_planned !== null && it.qty_planned !== undefined;
        const qtyPlanned = hasPlanned ? Number(it.qty_planned ?? 0) : null;
        const qtyDone = it.qty_done === null || it.qty_done === undefined ? null : Number(it.qty_done);
        const qtyToPrice = Number(qtyDone ?? qtyPlanned ?? 0);
        const unit = Number(it.unit_price ?? 0);
        return acc + qtyToPrice * unit;
    }, 0);

    if (isMobile) {
        return (
            <div style={{ display: "grid", gap: 12 }}>
                {items.map((it) => {
                    const hasPlanned =
                        it.qty_planned !== null && it.qty_planned !== undefined;

                    const qtyPlanned = hasPlanned ? Number(it.qty_planned ?? 0) : null;
                    const qtyDone =
                        it.qty_done === null || it.qty_done === undefined
                            ? null
                            : Number(it.qty_done);

                    const isPendingPricing =
                        it.pricing_status === "pending_pricing" ||
                        it.pending_pricing === true;

                    const tipo = hasPlanned ? "Planned" : "Extra";

                    return (
                        <div
                            key={it.item_id}
                            style={{
                                padding: MR_THEME.layout.compactCardPadding,
                                borderRadius: MR_THEME.radius.card,
                                border: `1px solid ${MR_THEME.colors.border}`,
                                background: MR_THEME.colors.cardBg,
                                display: "grid",
                                gap: MR_THEME.spacing.sm,
                            }}
                        >
                            {/* Header */}
                            <div
                                style={{
                                    ...MR_THEME.typography.cardTitle,
                                    color: MR_THEME.colors.textPrimary,
                                }}
                            >
                                {it.description ?? "—"} {it.uom ? <span style={{ color: "#64748b" }}>({it.uom})</span> : null}
                            </div>

                            {/* Quantities */}
                            <div
                                style={{
                                    display: "grid",
                                    gap: 6,
                                }}
                            >
                                {/* Planned */}
                                <div
                                    style={{
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: MR_THEME.colors.textSecondary,
                                    }}
                                >
                                    Planned:{" "}
                                    <span style={{ color: MR_THEME.colors.textPrimary }}>
                                        {hasPlanned ? qtyPlanned : "—"}
                                    </span>
                                </div>

                                {/* Completed */}
                                <div
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 4,
                                    }}
                                >
                                    <div
                                        style={{
                                            fontSize: 12,
                                            fontWeight: 600,
                                            color: MR_THEME.colors.textMuted,
                                            minWidth: 68,
                                        }}
                                    >
                                        Completed
                                    </div>

                                    {isAdmin ? (
                                        <div
                                            style={{
                                                fontSize: 15,
                                                fontWeight: 800,
                                                color: MR_THEME.colors.textPrimary,
                                            }}
                                        >
                                            {qtyDone ?? 0}
                                        </div>
                                    ) : (
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            disabled={
                                                executionDisabled
                                            }
                                            pattern="[0-9]*"
                                            value={localQtyDone[it.item_id] ?? (qtyDone ?? "").toString()}
                                            placeholder="0"
                                            style={{
                                                width: 105,
                                                padding: "6px 10px",
                                                borderRadius: 10,
                                                border: `1.5px solid ${MR_THEME.colors.primary}`,
                                                fontWeight: 700,
                                                fontSize: 15,
                                                textAlign: "center",
                                                background:
                                                    executionDisabled
                                                        ? MR_THEME.colors.cardBgSoft
                                                        : MR_THEME.colors.cardBg,
                                                color: executionDisabled
                                                    ? MR_THEME.colors.textMuted
                                                    : "#0f172a",
                                                WebkitTextFillColor:
                                                    executionDisabled
                                                        ? MR_THEME.colors.textMuted
                                                        : "#0f172a",
                                                cursor:
                                                    executionDisabled
                                                        ? "not-allowed"
                                                        : "text",
                                                opacity:
                                                    executionDisabled
                                                        ? 0.7
                                                        : 1,
                                            }}
                                            onChange={(e) => {
                                                setLocalQtyDone((prev) => ({
                                                    ...prev,
                                                    [it.item_id]: e.target.value.replace(/[^\d]/g, ""),
                                                }));
                                            }}
                                            onBlur={async () => {
                                                const raw = localQtyDone[it.item_id];
                                                const n =
                                                    raw === "" || raw === undefined ? null : Number(raw);

                                                await updateQtyDone(it.item_id, n);

                                                setLocalQtyDone((prev) => {
                                                    const copy = { ...prev };
                                                    delete copy[it.item_id];
                                                    return copy;
                                                });
                                            }}
                                        />
                                    )}
                                </div>
                            </div>

                            {/* Type + Status + Note */}
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    marginTop: 2,
                                }}
                            >
                                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                                    <span
                                        style={{
                                            padding: "4px 8px",
                                            borderRadius: MR_THEME.radius.pill,
                                            fontSize: 11,
                                            fontWeight: 800,
                                            border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                            background:
                                                tipo === "Extra"
                                                    ? MR_THEME.colors.primarySoft
                                                    : MR_THEME.colors.cardBgSoft,
                                            color:
                                                tipo === "Extra"
                                                    ? MR_THEME.colors.primary
                                                    : MR_THEME.colors.textPrimary,
                                        }}
                                    >
                                        {tipo}
                                    </span>

                                    <span
                                        style={{
                                            padding: "4px 8px",
                                            borderRadius: MR_THEME.radius.pill,
                                            fontSize: 11,
                                            fontWeight: 800,
                                            border: `1px solid ${isPendingPricing
                                                ? MR_THEME.colors.warning
                                                : MR_THEME.colors.success
                                                }`,
                                            background: isPendingPricing ? "#fff7ed" : "#ecfdf5",
                                            color: isPendingPricing ? "#9a3412" : "#166534",
                                        }}
                                    >
                                        {isPendingPricing ? "Pending pricing" : "Approved"}
                                    </span>
                                </div>

                                <div
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 10,
                                        flexWrap: "wrap",
                                        justifyContent: "flex-end",
                                    }}
                                >
                                    {isAdmin ? (
                                        <button
                                            type="button"
                                            disabled={invoiceIsLocked}
                                            style={{
                                                border: "none",
                                                background: "transparent",
                                                padding: 0,
                                                color: invoiceIsLocked ? MR_THEME.colors.textMuted : MR_THEME.colors.primary,
                                                fontSize: 13,
                                                fontWeight: 800,
                                                cursor: invoiceIsLocked ? "not-allowed" : "pointer",
                                                whiteSpace: "nowrap",
                                            }}
                                            onClick={() => startEditItem(it)}
                                        >
                                            Edit item
                                        </button>
                                    ) : null}

                                    <button
                                        type="button"
                                        disabled={
                                            executionDisabled
                                        }
                                        title={
                                            executionDisabled
                                                ? executionBlockedReason ??
                                                  "Work execution is currently locked."
                                                : undefined
                                        }
                                        style={{
                                            border: "none",
                                            background: "transparent",
                                            padding: 0,
                                            color: executionDisabled
                                                ? MR_THEME.colors.textMuted
                                                : MR_THEME.colors.primary,
                                            fontSize: 13,
                                            fontWeight: 700,
                                            cursor: executionDisabled
                                                ? "not-allowed"
                                                : "pointer",
                                            opacity: executionDisabled
                                                ? 0.65
                                                : 1,
                                            whiteSpace: "nowrap",
                                        }}
                                        onClick={() =>
                                            setOpenNoteItemId(
                                                openNoteItemId === it.item_id ? null : it.item_id
                                            )
                                        }
                                    >
                                        {it.tech_note ? "Edit note" : "+ Add note"}
                                    </button>
                                </div>
                            </div>
                            {editingItemId === it.item_id && editDraft ? (
                                <div
                                    style={{
                                        display: "grid",
                                        gap: 8,
                                        padding: 10,
                                        borderRadius: 14,
                                        border: `1px solid ${MR_THEME.colors.border}`,
                                        background: MR_THEME.colors.cardBgSoft,
                                    }}
                                >
                                    <div
                                        style={{
                                            fontSize: 12,
                                            fontWeight: 900,
                                            color: MR_THEME.colors.textPrimary,
                                        }}
                                    >
                                        Edit item
                                    </div>

                                    <input
                                        type="text"
                                        value={editDraft.description}
                                        placeholder="Description"
                                        onChange={(e) =>
                                            setEditDraft((current) =>
                                                current ? { ...current, description: e.target.value } : current
                                            )
                                        }
                                        style={{
                                            width: "100%",
                                            padding: "9px 10px",
                                            borderRadius: 10,
                                            border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                            color: MR_THEME.colors.textPrimary,
                                            background: MR_THEME.colors.cardBg,
                                            fontSize: 13,
                                            fontWeight: 700,
                                            boxSizing: "border-box",
                                        }}
                                    />

                                    <div
                                        style={{
                                            display: "grid",
                                            gridTemplateColumns: "1fr 1fr",
                                            gap: 8,
                                        }}
                                    >
                                        <input
                                            type="text"
                                            value={editDraft.uom}
                                            placeholder="UOM"
                                            onChange={(e) =>
                                                setEditDraft((current) =>
                                                    current ? { ...current, uom: e.target.value } : current
                                                )
                                            }
                                            style={{
                                                width: "100%",
                                                padding: "9px 10px",
                                                borderRadius: 10,
                                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                color: MR_THEME.colors.textPrimary,
                                                background: MR_THEME.colors.cardBg,
                                                fontSize: 13,
                                                fontWeight: 700,
                                                boxSizing: "border-box",
                                            }}
                                        />

                                        <input
                                            type="number"
                                            value={editDraft.qty_planned}
                                            placeholder="Qty"
                                            onChange={(e) =>
                                                setEditDraft((current) =>
                                                    current ? { ...current, qty_planned: e.target.value } : current
                                                )
                                            }
                                            style={{
                                                width: "100%",
                                                padding: "9px 10px",
                                                borderRadius: 10,
                                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                color: MR_THEME.colors.textPrimary,
                                                background: MR_THEME.colors.cardBg,
                                                fontSize: 13,
                                                fontWeight: 700,
                                                boxSizing: "border-box",
                                            }}
                                        />
                                    </div>

                                    {isAdmin ? (
                                        <div
                                            style={{
                                                display: "grid",
                                                gridTemplateColumns: "1fr 1fr",
                                                gap: 8,
                                                alignItems: "center",
                                            }}
                                        >
                                            <input
                                                type="number"
                                                value={editDraft.unit_price}
                                                placeholder="Unit price"
                                                onChange={(e) =>
                                                    setEditDraft((current) =>
                                                        current ? { ...current, unit_price: e.target.value } : current
                                                    )
                                                }
                                                style={{
                                                    width: "100%",
                                                    padding: "9px 10px",
                                                    borderRadius: 10,
                                                    border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                    color: MR_THEME.colors.textPrimary,
                                                    background: MR_THEME.colors.cardBg,
                                                    fontSize: 13,
                                                    fontWeight: 700,
                                                    boxSizing: "border-box",
                                                }}
                                            />

                                            <label
                                                style={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: 8,
                                                    fontSize: 13,
                                                    fontWeight: 800,
                                                    color: MR_THEME.colors.textPrimary,
                                                }}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={editDraft.taxable}
                                                    onChange={(e) =>
                                                        setEditDraft((current) =>
                                                            current ? { ...current, taxable: e.target.checked } : current
                                                        )
                                                    }
                                                />
                                                Taxable
                                            </label>
                                        </div>
                                    ) : null}

                                    <div
                                        style={{
                                            display: "flex",
                                            gap: 8,
                                            flexWrap: "wrap",
                                        }}
                                    >
                                        <button
                                            type="button"
                                            disabled={savingEditItemId === it.item_id}
                                            onClick={() => saveEditItem(it.item_id)}
                                            style={{
                                                flex: "1 1 120px",
                                                padding: "9px 12px",
                                                borderRadius: 10,
                                                border: `1px solid ${MR_THEME.colors.primary}`,
                                                background: MR_THEME.colors.primary,
                                                color: "#ffffff",
                                                fontWeight: 900,
                                                cursor: savingEditItemId === it.item_id ? "not-allowed" : "pointer",
                                                opacity: savingEditItemId === it.item_id ? 0.7 : 1,
                                            }}
                                        >
                                            {savingEditItemId === it.item_id ? "Saving..." : "Save"}
                                        </button>

                                        <button
                                            type="button"
                                            onClick={cancelEditItem}
                                            style={{
                                                flex: "1 1 120px",
                                                padding: "9px 12px",
                                                borderRadius: 10,
                                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                background: MR_THEME.colors.cardBg,
                                                color: MR_THEME.colors.textPrimary,
                                                fontWeight: 900,
                                                cursor: "pointer",
                                            }}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </div>
                            ) : null}
                            {/* Pricing */}
                            {isAdmin ? (
                                <div
                                    style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "center",
                                        marginTop: 6,
                                        paddingTop: 6,
                                        borderTop: `1px solid ${MR_THEME.colors.border}`,
                                        fontSize: 12,
                                    }}
                                >
                                    <div
                                        style={{
                                            color: MR_THEME.colors.textMuted,
                                            fontWeight: 600,
                                            fontSize: 12,
                                        }}
                                    >
                                        Unit: ${Number(it.unit_price ?? 0).toFixed(2)}
                                    </div>

                                    <div
                                        style={{
                                            display: "flex",
                                            alignItems: "baseline",
                                            gap: 5,
                                            fontWeight: 900,
                                            color: MR_THEME.colors.primary,
                                            fontSize: 14,
                                        }}
                                    >
                                        <span
                                            style={{
                                                fontSize: 11,
                                                color: MR_THEME.colors.textMuted,
                                                fontWeight: 800,
                                            }}
                                        >
                                            Total
                                        </span>
                                        ${(
                                            (qtyDone ?? qtyPlanned ?? 0) *
                                            Number(it.unit_price ?? 0)
                                        ).toFixed(2)}
                                    </div>
                                </div>
                            ) : null}
                            {isPendingPricing && isAdmin && (
                                <div
                                    style={{
                                        display: "flex",
                                        gap: 8,
                                        alignItems: "center",
                                        flexWrap: "wrap",
                                        marginTop: 6,
                                    }}
                                >
                                    <input
                                        type="number"
                                        disabled={invoiceIsLocked}
                                        value={priceDraft[it.item_id] ?? ""}
                                        placeholder="Set price"
                                        style={{
                                            width: 120,
                                            padding: "10px 12px",
                                            borderRadius: 10,
                                            border: `1px solid ${MR_THEME.colors.borderStrong}`,

                                            background: invoiceIsLocked
                                                ? MR_THEME.colors.cardBgSoft
                                                : "white",

                                            cursor: invoiceIsLocked ? "not-allowed" : "text",
                                            opacity: invoiceIsLocked ? 0.7 : 1,

                                            color: MR_THEME.colors.textPrimary,
                                            fontWeight: 700,
                                            fontSize: 14,
                                            outline: "none",
                                        }}
                                        onChange={(e) =>
                                            setPriceDraft((s) => ({
                                                ...s,
                                                [it.item_id]:
                                                    e.target.value === "" ? 0 : Number(e.target.value),
                                            }))
                                        }
                                    />

                                    <button
                                        type="button"
                                        disabled={
                                            invoiceIsLocked ||
                                            savingPrice[it.item_id] ||
                                            Number(priceDraft[it.item_id] ?? 0) <= 0
                                        }
                                        onClick={() => {
                                            if (invoiceIsLocked) {
                                                alert("This work order is already invoiced.");
                                                return;
                                            }

                                            const v = Number(priceDraft[it.item_id] ?? 0);
                                            if (!Number.isFinite(v) || v <= 0) {
                                                alert("Enter a valid price before setting it.");
                                                return;
                                            }

                                            priceItem(it.item_id);
                                        }}
                                        style={{
                                            padding: "8px 12px",
                                            borderRadius: 10,
                                            border: `1px solid ${MR_THEME.colors.primary}`,
                                            background: MR_THEME.colors.primary,
                                            color: "white",
                                            fontWeight: 800,
                                            cursor: savingPrice[it.item_id] ? "not-allowed" : "pointer",
                                            opacity: savingPrice[it.item_id] ? 0.6 : 1,
                                        }}
                                    >
                                        {savingPrice[it.item_id] ? "..." : "Set $"}
                                    </button>
                                </div>
                            )}
                            {/* Tech note */}
                            {openNoteItemId === it.item_id ? (
                                <textarea
                                    defaultValue={it.tech_note ?? ""}
                                    placeholder="Tech note..."
                                    onBlur={(e) => {
                                        updateTechNote(it.item_id, e.target.value);
                                        setOpenNoteItemId(null);
                                    }}
                                    style={{
                                        width: "100%",
                                        minHeight: 44,
                                        padding: "8px 10px",
                                        borderRadius: 10,
                                        border: "1px solid #d1d5db",
                                        fontSize: 12,
                                        lineHeight: 1.4,
                                        resize: "vertical",
                                        boxSizing: "border-box",

                                        // 🔥 FIX
                                        color: MR_THEME.colors.textPrimary,
                                        background: MR_THEME.colors.cardBg,
                                    }}
                                />
                            ) : (
                                <>
                                    {it.tech_note ? (
                                        <div
                                            style={{
                                                fontSize: 11,
                                                color: MR_THEME.colors.textSecondary,
                                                background: MR_THEME.colors.cardBgSoft,
                                                border: `1px solid ${MR_THEME.colors.border}`,
                                                borderRadius: MR_THEME.radius.control,
                                                padding: "6px 8px",
                                            }}
                                        >
                                            {it.tech_note}
                                        </div>
                                    ) : null}
                                </>
                            )}
                        </div>
                    );
                })}
            </div>
        );
    }

    return (
        <div
            style={{
                marginTop: 10,
                overflowX: "auto",
                borderRadius: 16,
                border: "1px solid #e5e7eb",
                background: "#ffffff",
            }}
        >
            {invoiceIsLocked ? (
                <div
                    style={{
                        marginBottom: 12,
                        padding: 10,
                        borderRadius: 10,
                        background: "#fef2f2",
                        border: "1px solid #fecaca",
                        color: "#991b1b",
                        fontSize: 13,
                        fontWeight: 700,
                        lineHeight: 1.45,
                    }}
                >
                    This work order is already invoiced and billing items are read-only.
                </div>
            ) : null}

            <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                    <tr
                        style={{
                            textAlign: "left",
                            borderBottom: "1px solid #e5e7eb",
                            background: "#f9fafb",
                        }}
                    >
                        <th style={{ padding: "10px 8px", fontSize: 12, color: "#374151" }}>Description</th>
                        <th style={{ padding: "10px 8px", fontSize: 12, color: "#374151" }}>Type</th>
                        <th style={{ padding: "10px 8px", fontSize: 12, color: "#374151" }}>Status</th>
                        <th style={{ padding: "10px 8px", fontSize: 12, color: "#374151" }}>Planned</th>
                        <th style={{ padding: "10px 8px", fontSize: 12, color: "#374151" }}>Completed</th>
                        {isAdmin ? (
                            <th
                                style={{
                                    padding: "10px 8px",
                                    fontSize: 12,
                                    color: "#374151",
                                    textAlign: "right",
                                    paddingRight: 20,
                                }}
                            >
                                Value
                            </th>
                        ) : null}
                        <th style={{ padding: "10px 8px", fontSize: 12, color: "#374151" }}>Taxable</th>
                        {isAdmin ? (
                            <th
                                style={{
                                    padding: "10px 8px",
                                    fontSize: 12,
                                    color: "#374151",
                                    textAlign: "right",
                                    paddingRight: 20,
                                }}
                            >
                                Total
                            </th>
                        ) : null}
                        {isAdmin ? (
                            <th
                                style={{
                                    padding: "10px 8px",
                                    fontSize: 12,
                                    color: "#374151",
                                    textAlign: "right",
                                    paddingRight: 20,
                                }}
                            >
                                Actions
                            </th>
                        ) : null}
                    </tr>
                </thead>

                <tbody>
                    {items.map((it) => {
                        const hasPlanned = it.qty_planned !== null && it.qty_planned !== undefined;
                        const qtyPlanned = hasPlanned ? Number(it.qty_planned ?? 0) : null;
                        const qtyDone = it.qty_done === null || it.qty_done === undefined ? null : Number(it.qty_done);
                        const qtyToPrice = Number(qtyDone ?? qtyPlanned ?? 0);
                        const unit = Number(it.unit_price ?? 0);
                        const lineTotal = qtyToPrice * unit;
                        const isPendingPricing =
                            it.pricing_status === "pending_pricing" || it.pending_pricing === true;
                        const tipo = hasPlanned ? "Planned" : "Extra";

                        return (
                            <React.Fragment key={it.item_id}>
                                <tr style={{ borderBottom: "1px solid #f3f4f6" }}>
                                    <td style={{ padding: "10px 8px", color: "#111827", fontWeight: 700 }}>
                                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                            <span>{it.description ?? "—"}</span>

                                            {it.uom ? (
                                                <span
                                                    style={{
                                                        fontSize: 12,
                                                        color: MR_THEME.colors.textMuted,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                    }}
                                                >
                                                    {it.uom}
                                                </span>
                                            ) : null}
                                        </div>
                                    </td>

                                    <td style={{ padding: "14px 12px" }}>
                                        <span
                                            style={{
                                                display: "inline-block",
                                                padding: "4px 8px",
                                                borderRadius: 999,
                                                fontSize: 11,
                                                fontWeight: 900,
                                                border: "1px solid #d1d5db",
                                                background: tipo === "Extra" ? "#eff6ff" : "#fafafa",
                                                color: "#111827",
                                                whiteSpace: "nowrap",
                                            }}
                                        >
                                            {tipo}
                                        </span>
                                    </td>

                                    <td style={{ padding: "14px 12px" }}>
                                        <span
                                            style={{
                                                display: "inline-block",
                                                padding: "4px 8px",
                                                borderRadius: 999,
                                                fontSize: 11,
                                                fontWeight: 900,
                                                border: "1px solid",
                                                borderColor: isPendingPricing ? "#f5c542" : "#22c55e",
                                                background: isPendingPricing ? "#fff7e6" : "#ecfdf5",
                                                color: isPendingPricing ? "#8a5a00" : "#065f46",
                                                whiteSpace: "nowrap",
                                            }}
                                            title={
                                                isPendingPricing
                                                    ? "Este item necesita aprobación de precio"
                                                    : "Precio aprobado"
                                            }
                                        >
                                            {isPendingPricing ? "Pending pricing" : "Approved"}
                                        </span>
                                    </td>

                                    <td style={{ padding: "10px 8px", fontFamily: "monospace", color: "#374151" }}>
                                        {hasPlanned ? qtyPlanned : "—"}
                                    </td>

                                    <td style={{ padding: "10px 8px", fontFamily: "monospace", color: "#374151" }}>
                                        {isAdmin ? (
                                            <span>{qtyDone ?? 0}</span>
                                        ) : (
                                            <input
                                                type="number"
                                                disabled={
                                                    executionDisabled
                                                }
                                                value={localQtyDone[it.item_id] ?? (qtyDone ?? "").toString()}
                                                placeholder="0"
                                                style={{
                                                    width: 110,
                                                    padding: "8px 10px",
                                                    borderRadius: 10,
                                                    border: "1px solid #d1d5db",

                                                    // 🔥 FIX
                                                    color: MR_THEME.colors.textPrimary,
                                                    background: MR_THEME.colors.cardBg,
                                                }}
                                                onChange={(e) => {
                                                    setLocalQtyDone((prev) => ({
                                                        ...prev,
                                                        [it.item_id]: e.target.value,
                                                    }));
                                                }}
                                                onBlur={async () => {
                                                    const raw = localQtyDone[it.item_id];
                                                    const n = raw === "" || raw === undefined ? null : Number(raw);

                                                    await updateQtyDone(it.item_id, n);

                                                    setLocalQtyDone((prev) => {
                                                        const copy = { ...prev };
                                                        delete copy[it.item_id];
                                                        return copy;
                                                    });
                                                }}
                                            />
                                        )}
                                    </td>

                                    {isAdmin ? (
                                        <td
                                            style={{
                                                padding: "10px 8px",
                                                fontFamily: "monospace",
                                                color: "#111827",
                                                textAlign: "right",
                                                paddingRight: 20,
                                            }}
                                        >
                                            {isPendingPricing ? (
                                                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                                    <input
                                                        type="number"
                                                        disabled={invoiceIsLocked}
                                                        value={priceDraft[it.item_id] ?? ""}
                                                        placeholder="Precio"
                                                        style={{
                                                            width: 110,
                                                            padding: "8px 10px",
                                                            borderRadius: 10,
                                                            border: "1px solid #d1d5db",

                                                            // 🔥 FIX
                                                            color: MR_THEME.colors.textPrimary,
                                                            background: MR_THEME.colors.cardBg,
                                                        }}
                                                        onChange={(e) =>
                                                            setPriceDraft((s) => ({
                                                                ...s,
                                                                [it.item_id]:
                                                                    e.target.value === "" ? 0 : Number(e.target.value),
                                                            }))
                                                        }
                                                    />
                                                    <button
                                                        type="button"
                                                        disabled={
                                                            invoiceIsLocked ||
                                                            savingPrice[it.item_id] ||
                                                            Number(priceDraft[it.item_id] ?? 0) <= 0
                                                        }
                                                        onClick={() => {
                                                            if (invoiceIsLocked) {
                                                                alert("This work order is already invoiced and billing items are read-only.");
                                                                return;
                                                            }
                                                            const v = Number(priceDraft[it.item_id] ?? 0);
                                                            if (!Number.isFinite(v) || v <= 0) {
                                                                alert("Debes colocar un precio mayor a 0 antes de Set $");
                                                                return;
                                                            }
                                                            priceItem(it.item_id);
                                                        }}
                                                        style={{
                                                            padding: "8px 12px",
                                                            borderRadius: 10,
                                                            border: "1px solid #111827",
                                                            background: "#111827",
                                                            color: "white",
                                                            cursor: savingPrice[it.item_id] ? "not-allowed" : "pointer",
                                                            fontWeight: 800,
                                                            opacity: savingPrice[it.item_id] ? 0.6 : 1,
                                                        }}
                                                    >
                                                        {savingPrice[it.item_id] ? "..." : "Set $"}
                                                    </button>
                                                </div>
                                            ) : (
                                                <span style={{ fontWeight: 700 }}>{money(unit)}</span>
                                            )}
                                        </td>
                                    ) : null}

                                    <td style={{ padding: "10px 8px", fontSize: 18 }}>
                                        {it.taxable ? "✅" : "—"}
                                    </td>

                                    {isAdmin ? (
                                        <td
                                            style={{
                                                padding: "10px 8px",
                                                textAlign: "right",
                                                paddingRight: 20,
                                                fontWeight: 600,
                                            }}
                                        >
                                            {money(lineTotal)}
                                        </td>
                                    ) : null}
                                    {isAdmin ? (
                                        <td
                                            style={{
                                                padding: "10px 8px",
                                                textAlign: "right",
                                                paddingRight: 20,
                                            }}
                                        >
                                            <button
                                                type="button"
                                                disabled={invoiceIsLocked}
                                                onClick={() => startEditItem(it)}
                                                style={{
                                                    padding: "8px 10px",
                                                    borderRadius: 10,
                                                    border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                    background: invoiceIsLocked
                                                        ? MR_THEME.colors.cardBgSoft
                                                        : MR_THEME.colors.cardBg,
                                                    color: invoiceIsLocked
                                                        ? MR_THEME.colors.textMuted
                                                        : MR_THEME.colors.primary,
                                                    fontSize: 12,
                                                    fontWeight: 900,
                                                    cursor: invoiceIsLocked ? "not-allowed" : "pointer",
                                                    whiteSpace: "nowrap",
                                                }}
                                            >
                                                Edit item
                                            </button>
                                        </td>
                                    ) : null}
                                </tr>

                                <tr>
                                    <td
                                        colSpan={isAdmin ? 9 : 6}
                                        style={{
                                            padding: "0 8px 12px",
                                            borderBottom: "1px solid #f3f4f6",
                                            background: "#ffffff",
                                        }}
                                    >
                                        {editingItemId === it.item_id && editDraft ? (
                                            <div
                                                style={{
                                                    display: "grid",
                                                    gap: 10,
                                                    padding: 12,
                                                    borderRadius: 14,
                                                    border: `1px solid ${MR_THEME.colors.border}`,
                                                    background: MR_THEME.colors.cardBgSoft,
                                                    marginBottom: 10,
                                                }}
                                            >
                                                <div
                                                    style={{
                                                        fontSize: 13,
                                                        fontWeight: 900,
                                                        color: MR_THEME.colors.textPrimary,
                                                    }}
                                                >
                                                    Edit item
                                                </div>

                                                <div
                                                    style={{
                                                        display: "grid",
                                                        gridTemplateColumns: "minmax(220px, 1.4fr) 120px 120px 140px 120px",
                                                        gap: 10,
                                                        alignItems: "center",
                                                    }}
                                                >
                                                    <input
                                                        type="text"
                                                        value={editDraft.description}
                                                        placeholder="Description"
                                                        onChange={(e) =>
                                                            setEditDraft((current) =>
                                                                current ? { ...current, description: e.target.value } : current
                                                            )
                                                        }
                                                        style={{
                                                            width: "100%",
                                                            padding: "9px 10px",
                                                            borderRadius: 10,
                                                            border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                            color: MR_THEME.colors.textPrimary,
                                                            background: MR_THEME.colors.cardBg,
                                                            fontSize: 13,
                                                            fontWeight: 700,
                                                            boxSizing: "border-box",
                                                        }}
                                                    />

                                                    <input
                                                        type="text"
                                                        value={editDraft.uom}
                                                        placeholder="UOM"
                                                        onChange={(e) =>
                                                            setEditDraft((current) =>
                                                                current ? { ...current, uom: e.target.value } : current
                                                            )
                                                        }
                                                        style={{
                                                            width: "100%",
                                                            padding: "9px 10px",
                                                            borderRadius: 10,
                                                            border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                            color: MR_THEME.colors.textPrimary,
                                                            background: MR_THEME.colors.cardBg,
                                                            fontSize: 13,
                                                            fontWeight: 700,
                                                            boxSizing: "border-box",
                                                        }}
                                                    />

                                                    <input
                                                        type="number"
                                                        value={editDraft.qty_planned}
                                                        placeholder="Qty"
                                                        onChange={(e) =>
                                                            setEditDraft((current) =>
                                                                current ? { ...current, qty_planned: e.target.value } : current
                                                            )
                                                        }
                                                        style={{
                                                            width: "100%",
                                                            padding: "9px 10px",
                                                            borderRadius: 10,
                                                            border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                            color: MR_THEME.colors.textPrimary,
                                                            background: MR_THEME.colors.cardBg,
                                                            fontSize: 13,
                                                            fontWeight: 700,
                                                            boxSizing: "border-box",
                                                        }}
                                                    />

                                                    <input
                                                        type="number"
                                                        value={editDraft.unit_price}
                                                        placeholder="Unit price"
                                                        onChange={(e) =>
                                                            setEditDraft((current) =>
                                                                current ? { ...current, unit_price: e.target.value } : current
                                                            )
                                                        }
                                                        style={{
                                                            width: "100%",
                                                            padding: "9px 10px",
                                                            borderRadius: 10,
                                                            border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                            color: MR_THEME.colors.textPrimary,
                                                            background: MR_THEME.colors.cardBg,
                                                            fontSize: 13,
                                                            fontWeight: 700,
                                                            boxSizing: "border-box",
                                                        }}
                                                    />

                                                    <label
                                                        style={{
                                                            display: "flex",
                                                            alignItems: "center",
                                                            gap: 8,
                                                            fontSize: 13,
                                                            fontWeight: 800,
                                                            color: MR_THEME.colors.textPrimary,
                                                        }}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={editDraft.taxable}
                                                            onChange={(e) =>
                                                                setEditDraft((current) =>
                                                                    current ? { ...current, taxable: e.target.checked } : current
                                                                )
                                                            }
                                                        />
                                                        Taxable
                                                    </label>
                                                </div>

                                                <div
                                                    style={{
                                                        display: "flex",
                                                        gap: 8,
                                                        justifyContent: "flex-end",
                                                    }}
                                                >
                                                    <button
                                                        type="button"
                                                        disabled={savingEditItemId === it.item_id}
                                                        onClick={() => saveEditItem(it.item_id)}
                                                        style={{
                                                            padding: "9px 14px",
                                                            borderRadius: 10,
                                                            border: `1px solid ${MR_THEME.colors.primary}`,
                                                            background: MR_THEME.colors.primary,
                                                            color: "#ffffff",
                                                            fontWeight: 900,
                                                            cursor: savingEditItemId === it.item_id ? "not-allowed" : "pointer",
                                                            opacity: savingEditItemId === it.item_id ? 0.7 : 1,
                                                        }}
                                                    >
                                                        {savingEditItemId === it.item_id ? "Saving..." : "Save item"}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={cancelEditItem}
                                                        style={{
                                                            padding: "9px 14px",
                                                            borderRadius: 10,
                                                            border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                                            background: MR_THEME.colors.cardBg,
                                                            color: MR_THEME.colors.textPrimary,
                                                            fontWeight: 900,
                                                            cursor: "pointer",
                                                        }}
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            </div>
                                        ) : null}
                                        {openNoteItemId === it.item_id ? (
                                            <textarea
                                                disabled={
                                                    executionDisabled
                                                }
                                                defaultValue={it.tech_note ?? ""}
                                                placeholder="Tech note: describe what happened, what was done, or what is pending..."
                                                onBlur={(e) => {
                                                    updateTechNote(it.item_id, e.target.value);
                                                    setOpenNoteItemId(null);
                                                }}
                                                onKeyDown={(e) => {
                                                    if (e.key === "Enter" && !e.shiftKey) {
                                                        e.preventDefault();
                                                        const val = (e.target as HTMLTextAreaElement).value;
                                                        updateTechNote(it.item_id, val);
                                                        setOpenNoteItemId(null);
                                                    }
                                                }}
                                                style={{
                                                    width: "100%",
                                                    minHeight: 44,
                                                    padding: "8px 10px",
                                                    borderRadius: 10,
                                                    border: "1px solid #d1d5db",
                                                    fontSize: 12,
                                                    lineHeight: 1.4,
                                                    resize: "vertical",
                                                    boxSizing: "border-box",

                                                    // 🔥 FIX
                                                    color: MR_THEME.colors.textPrimary,
                                                    background: MR_THEME.colors.cardBg,
                                                }}
                                            />
                                        ) : (
                                            <div style={{ display: "grid", gap: 6 }}>
                                                {it.tech_note ? (
                                                    <div
                                                        style={{
                                                            fontSize: 11,
                                                            color: MR_THEME.colors.textSecondary,
                                                            lineHeight: 1.35,
                                                            background: MR_THEME.colors.cardBgSoft,
                                                            border: `1px solid ${MR_THEME.colors.border}`,
                                                            borderRadius: MR_THEME.radius.control,
                                                            padding: "6px 8px",
                                                        }}
                                                    >
                                                        {it.tech_note}
                                                    </div>
                                                ) : null}
                                                <button
                                                    type="button"
                                                    disabled={
                                                        executionDisabled
                                                    }
                                                    title={
                                                        executionDisabled
                                                            ? executionBlockedReason ??
                                                              "Work execution is currently locked."
                                                            : undefined
                                                    }
                                                    onClick={() =>
                                                        setOpenNoteItemId(
                                                            it.item_id
                                                        )
                                                    }
                                                    style={{
                                                        background: "transparent",
                                                        border: "none",
                                                        padding: 0,
                                                        fontSize: 12,
                                                        fontWeight: 700,
                                                        color:
                                                            executionDisabled
                                                                ? MR_THEME.colors.textMuted
                                                                : MR_THEME.colors.primary,
                                                        cursor:
                                                            executionDisabled
                                                                ? "not-allowed"
                                                                : "pointer",
                                                        opacity:
                                                            executionDisabled
                                                                ? 0.6
                                                                : 1,
                                                        alignSelf: "flex-start",
                                                        marginTop: 2,
                                                    }}
                                                >
                                                    {it.tech_note ? "Edit note" : "+ Add note"}
                                                </button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            </React.Fragment>
                        );
                    })}
                </tbody >
            </table>

            {isAdmin ? (
                <div
                    style={{
                        display: "flex",
                        justifyContent: "end",
                        padding: "16px 18px",
                        background: "#fafafa",
                        borderTop: "1px solid #e5e7eb",
                    }}
                >
                    <div
                        style={{
                            padding: "10px 14px",
                            borderRadius: 12,
                            background: "#111827",
                            color: "white",
                            fontWeight: 900,
                            fontSize: 16,
                            boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
                        }}
                    >
                        Total: {money(grandTotal)}
                    </div>
                </div>
            ) : null}
        </div>
    );
}