"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";

import { supabase } from "../../../../lib/supabaseClient";
import InvoicePaymentsSection from "./components/InvoicePaymentsSection";
import IncludedWorkOrdersSection from "./components/IncludedWorkOrdersSection";
import RecordPaymentModal from "./components/RecordPaymentModal";
import InvoiceActionBar from "./components/InvoiceActionBar";
import InvoiceDetailsCard from "./components/InvoiceDetailsCard";
import AddInvoiceItemForm from "./components/AddInvoiceItemForm";
import InvoiceItemRow from "./components/InvoiceItemRow";
import InvoiceItemsSection from "./components/InvoiceItemsSection";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import PageFeedback from "@/components/ui/PageFeedback";
import { useActiveCompany } from "../../../../hooks/useActiveCompany";
import { useAuthState } from "../../../../hooks/useAuthState";
import { canManageInvoices } from "../../../../lib/security/roles";
import {
    calculateInvoiceTaxBreakdown,
    formatTaxSummaryLabel,
    preTaxLineAmount,
    taxCurrencyProfileWarning,
} from "../../../../lib/invoiceTax";


async function getDefaultTaxRate(companyId: string) {
    const FALLBACK_TAX_RATE = 0.13;

    const { data, error } = await supabase
        .from("tax_profiles")
        .select("rate")
        .eq("company_id", companyId)
        .eq("is_default", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) {
        console.log("⚠️ No pude leer tax_profiles (RLS?):", error.message);
        return FALLBACK_TAX_RATE;
    }

    const rate = Number((data as any)?.rate ?? NaN);
    if (!Number.isFinite(rate)) return FALLBACK_TAX_RATE;

    return rate > 1 ? rate / 100 : rate;
}

function todayIso() {
    return new Date().toISOString().slice(0, 10);
}

type InvoiceRow = {
    invoice_id: string;
    invoice_number: string | null;
    status: string | null;
    customer_name: string | null;
    customer_phone?: string | null;
    customer_email?: string | null;
    billing_address?: string | null;
    invoice_date?: string | null;
    due_date?: string | null;
    currency_code: string | null;
    tax_name?: string | null;
    tax_rate?: number | null;
    subtotal: number | null;
    tax_total: number | null;
    total: number | null;
    balance_due: number | null;
    deposit_required?: number | null;
    created_at: string | null;
    company_id?: string | null;
};

type InvoiceItemRow = {
    invoice_item_id: string;
    description: string | null;
    qty: number | null;
    unit_price: number | null;
    tax_rate: number | null;
    line_subtotal: number | null;
    line_tax: number | null;
    line_total: number | null;
    created_at: string | null;
    synced_from_wo?: boolean | null;
    uom?: string | null;
};


type InvoicePaymentRow = {
    payment_id: string;
    amount: number | null;
    payment_method: string | null;
    payment_date: string | null;
    notes: string | null;
    created_at: string | null;
};

type IncludedWorkOrderRow = {
    work_order_id: string;
    work_order_number: string | null;
    job_type: string | null;
    description: string | null;
    created_at: string | null;
};

type InvoicePreferences = {
    show_customer_email_on_invoice: boolean;
    show_customer_phone_on_invoice: boolean;
    compact_invoice_view: boolean;
};

const DEFAULT_INVOICE_PREFERENCES: InvoicePreferences = {
    show_customer_email_on_invoice: true,
    show_customer_phone_on_invoice: true,
    compact_invoice_view: false,
};

function money(amount: any, currencyCode?: string | null) {
    const x = Number(amount ?? 0);
    const value = Number.isFinite(x) ? x : 0;

    const currency = (currencyCode ?? "CAD").toUpperCase();
    const decimals = currency === "COP" ? 0 : 2;
    const locale = currency === "COP" ? "es-CO" : "en-CA";

    return new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
    }).format(value);
}

function normalizeStatus(status: string | null | undefined) {
    return String(status ?? "").trim().toLowerCase();
}

function statusBadgeStyle(status: string | null | undefined): React.CSSProperties {
    const s = normalizeStatus(status);

    if (s === "draft") {
        return {
            background: "#e5e7eb",
            color: "#374151",
            border: "1px solid #d1d5db",
        };
    }

    if (s === "sent") {
        return {
            background: "#dbeafe",
            color: "#1d4ed8",
            border: "1px solid #bfdbfe",
        };
    }

    if (s === "partially_paid") {
        return {
            background: "#fef3c7",
            color: "#b45309",
            border: "1px solid #fde68a",
        };
    }

    if (s === "paid") {
        return {
            background: "#dcfce7",
            color: "#166534",
            border: "1px solid #bbf7d0",
        };
    }

    if (s === "overdue") {
        return {
            background: "#fee2e2",
            color: "#b91c1c",
            border: "1px solid #fecaca",
        };
    }

    return {
        background: "#f3f4f6",
        color: "#111827",
        border: "1px solid #e5e7eb",
    };
}

function prettyStatus(status: string | null | undefined) {
    const s = normalizeStatus(status);
    if (!s) return "—";
    return s.replaceAll("_", " ").toUpperCase();
}

export default function InvoicePage() {
    const params = useParams();
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, authLoading } = useAuthState();
    const { companyId, myRole, isLoadingCompany } = useActiveCompany();

    const invoiceId = (params as any)?.invoiceId as string;
    const fromWorkOrder = searchParams.get("fromWorkOrder");

    const [inv, setInv] = useState<InvoiceRow | null>(null);
    const [items, setItems] = useState<InvoiceItemRow[]>([]);
    const [payments, setPayments] = useState<InvoicePaymentRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState("");
    const [pageSuccess, setPageSuccess] = useState("");

    const [billingEmail, setBillingEmail] = useState("");
    const [savingBillingEmail, setSavingBillingEmail] = useState(false);

    const [desc, setDesc] = useState("");
    const [qty, setQty] = useState<number>(1);
    const [unitPrice, setUnitPrice] = useState<number>(0);
    const [taxable, setTaxable] = useState(true);
    const [saving, setSaving] = useState(false);
    const [pendingInvoiceItemDeleteId, setPendingInvoiceItemDeleteId] = useState<string | null>(null);
    const [deletingInvoiceItem, setDeletingInvoiceItem] = useState(false);

    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [paymentAmount, setPaymentAmount] = useState<number>(0);
    const [paymentMethod, setPaymentMethod] = useState("cash");
    const [paymentDate, setPaymentDate] = useState(todayIso());
    const [paymentNotes, setPaymentNotes] = useState("");
    const [savingPayment, setSavingPayment] = useState(false);

    const [sendingInvoice, setSendingInvoice] = useState(false);
    const [includedWorkOrders, setIncludedWorkOrders] = useState<IncludedWorkOrderRow[]>([]);
    const [invoicePreferences, setInvoicePreferences] = useState<InvoicePreferences>(
        DEFAULT_INVOICE_PREFERENCES
    );


    useEffect(() => {
        if (authLoading) return;

        if (!user) {
            router.replace("/auth");
            return;
        }

        if (isLoadingCompany) return;

        if (!canManageInvoices(myRole)) {
            router.replace("/work-orders");
            return;
        }
    }, [authLoading, user?.id, isLoadingCompany, myRole, router]);

    const loadAll = useCallback(async () => {
        if (!companyId || !invoiceId) {
            setInv(null);
            setItems([]);
            setPayments([]);
            setIncludedWorkOrders([]);
            setInvoicePreferences(DEFAULT_INVOICE_PREFERENCES);
            setErr("");
            setLoading(false);
            return;
        }

        setLoading(true);
        setErr("");

        try {
            const { data: invData, error: invErr } = await supabase
                .from("invoices")
                .select(
                    "invoice_id, company_id, invoice_number, status, customer_name, customer_phone, customer_email, billing_address, invoice_date, due_date, currency_code, tax_name, tax_rate, subtotal, tax_total, total, balance_due, deposit_required, created_at"
                )
                .eq("company_id", companyId)
                .eq("invoice_id", invoiceId)
                .single();

            if (invErr) throw invErr;

            const { data: itemData, error: itemErr } = await supabase
                .from("invoice_items")
                .select(
                    "invoice_item_id, description, qty, unit_price, tax_rate, line_subtotal, line_tax, line_total, synced_from_wo, uom, created_at"
                )
                .eq("invoice_id", invoiceId)
                .order("created_at", { ascending: true });


            if (itemErr) throw itemErr;

            const { data: paymentData, error: paymentErr } = await supabase
                .from("invoice_payments")
                .select("payment_id, amount, payment_method, payment_date, notes, created_at")
                .eq("invoice_id", invoiceId)
                .order("payment_date", { ascending: true })
                .order("created_at", { ascending: true });

            if (paymentErr) throw paymentErr;

            const { data: iwoData, error: iwoErr } = await supabase
                .from("invoice_work_orders")
                .select(`
        work_order_id,
        work_orders (
            work_order_id,
            work_order_number,
            job_type,
            description,
            created_at
        )
    `)
                .eq("invoice_id", invoiceId);

            if (iwoErr) throw iwoErr;

            const nextInv = (invData as any) ?? null;

            const { data: preferenceData, error: preferenceErr } = await supabase
                .from("company_settings")
                .select("show_customer_email_on_invoice, show_customer_phone_on_invoice, compact_invoice_view")
                .eq("company_id", companyId)
                .maybeSingle();

            if (preferenceErr) throw preferenceErr;

            const normalizedIncludedWOs: IncludedWorkOrderRow[] = ((iwoData as any[]) ?? []).map((row: any) => {
                const wo = Array.isArray(row.work_orders) ? row.work_orders[0] : row.work_orders;

                return {
                    work_order_id: wo?.work_order_id ?? row.work_order_id,
                    work_order_number: wo?.work_order_number ?? null,
                    job_type: wo?.job_type ?? null,
                    description: wo?.description ?? null,
                    created_at: wo?.created_at ?? null,
                };

            });

            setInv(nextInv);
            setBillingEmail(String(nextInv?.customer_email ?? ""));
            setItems((itemData as any) ?? []);
            setPayments((paymentData as any) ?? []);
            setIncludedWorkOrders(normalizedIncludedWOs);
            setInvoicePreferences({
                show_customer_email_on_invoice:
                    preferenceData?.show_customer_email_on_invoice ??
                    DEFAULT_INVOICE_PREFERENCES.show_customer_email_on_invoice,
                show_customer_phone_on_invoice:
                    preferenceData?.show_customer_phone_on_invoice ??
                    DEFAULT_INVOICE_PREFERENCES.show_customer_phone_on_invoice,
                compact_invoice_view:
                    preferenceData?.compact_invoice_view ??
                    DEFAULT_INVOICE_PREFERENCES.compact_invoice_view,
            });

        } catch (e: any) {
            setErr(e?.message ?? "Error cargando invoice");
            setInv(null);
            setItems([]);
            setPayments([]);
            setIncludedWorkOrders([]);
            setInvoicePreferences(DEFAULT_INVOICE_PREFERENCES);
        } finally {
            setLoading(false);
        }
    }, [companyId, invoiceId]);

    useEffect(() => {
        if (!companyId) return;
        if (!canManageInvoices(myRole)) return;
        loadAll();
    }, [loadAll, companyId, myRole]);

    useEffect(() => {
        if (!companyId || !invoiceId) return;

        const ch = supabase
            .channel(`invoice:${invoiceId}`)
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "invoice_items",
                    filter: `invoice_id=eq.${invoiceId}`,
                },
                async () => {
                    await loadAll();
                }
            )
            .on(
                "postgres_changes",
                {
                    event: "UPDATE",
                    schema: "public",
                    table: "invoices",
                    filter: `invoice_id=eq.${invoiceId}`,
                },
                async () => {
                    await loadAll();
                }
            )
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "invoice_payments",
                    filter: `invoice_id=eq.${invoiceId}`,
                },
                async () => {
                    await loadAll();
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(ch);
        };
    }, [companyId, invoiceId, loadAll]);

    const invoiceStatus = normalizeStatus(inv?.status);

    const isDraft = useMemo(() => {
        return invoiceStatus === "draft";
    }, [invoiceStatus]);
    const canResend = useMemo(() => {
        return invoiceStatus === "sent" || invoiceStatus === "partial" || invoiceStatus === "partially_paid";
    }, [invoiceStatus]);

    const totals = useMemo(() => {
        const rows = (items as any[]) ?? [];

        const subtotalFromLines = rows.reduce(
            (acc, it) => acc + preTaxLineAmount(it.qty, it.unit_price, it.line_subtotal),
            0
        );
        const taxFromLines = rows.reduce(
            (acc, it) => {
                const fallbackTax =
                    preTaxLineAmount(it.qty, it.unit_price, it.line_subtotal) *
                    Number(it.tax_rate ?? 0);
                return acc + Number(it.line_tax ?? fallbackTax);
            },
            0
        );
        const totalFromLines = subtotalFromLines + taxFromLines;

        const hasStoredSubtotal = inv?.subtotal != null;
        const hasStoredTax = inv?.tax_total != null;
        const hasStoredTotal = inv?.total != null;

        const subtotal = hasStoredSubtotal
            ? Number(inv?.subtotal)
            : subtotalFromLines;

        const tax = hasStoredTax
            ? Number(inv?.tax_total)
            : taxFromLines;

        const total = hasStoredTotal
            ? Number(inv?.total)
            : (totalFromLines || subtotal + tax);

        const depositRequired = Number(inv?.deposit_required ?? 0);

        const balance =
            inv?.balance_due != null
                ? Number(inv.balance_due)
                : Math.max(0, total - depositRequired);

        return {
            subtotal,
            tax,
            total,
            balance,
            derivedFromLines: !hasStoredSubtotal || !hasStoredTax || !hasStoredTotal,
        };
    }, [inv, items]);

    const taxBreakdown = useMemo(() => {
        return calculateInvoiceTaxBreakdown(items);
    }, [items]);

    const depositRequired = Number(inv?.deposit_required ?? 0);

    const paymentsTotal = useMemo(() => {
        return payments.reduce((acc, p) => acc + Number(p.amount ?? 0), 0);
    }, [payments]);

    const taxSummaryLabel = useMemo(
        () => formatTaxSummaryLabel(inv?.tax_name, inv?.tax_rate),
        [inv?.tax_name, inv?.tax_rate],
    );

    const taxCurrencyWarning = useMemo(
        () => taxCurrencyProfileWarning(inv?.currency_code, inv?.tax_name),
        [inv?.currency_code, inv?.tax_name],
    );

    const currentBalance = Number(inv?.balance_due ?? totals.balance ?? 0);
    const canRecordPayment = !!inv?.invoice_id && currentBalance > 0;

    const resetPaymentForm = useCallback(() => {
        setPaymentAmount(0);
        setPaymentMethod("cash");
        setPaymentDate(todayIso());
        setPaymentNotes("");
    }, []);

    const openPaymentModal = useCallback(() => {
        if (!canRecordPayment) return;
        resetPaymentForm();
        setShowPaymentModal(true);
    }, [canRecordPayment, resetPaymentForm]);

    const closePaymentModal = useCallback(() => {
        setShowPaymentModal(false);
        setSendingInvoice(false);
        resetPaymentForm();
    }, [resetPaymentForm]);

    const addItem = useCallback(async () => {
        if (!invoiceId) return;

        const status = normalizeStatus(inv?.status);
        if (status !== "draft") {
            setPageSuccess("");
            setErr("This invoice is not in Draft. Items cannot be added.");
            return;
        }

        if (!desc.trim()) {
            setPageSuccess("");
            setErr("Description is required.");
            return;
        }

        setSaving(true);
        try {
            const companyId = inv?.company_id as string | undefined;

            if (!inv?.company_id || !companyId) {
                throw new Error("Invoice sin company_id (no puedo agregar items)");
            }

            const taxRate = taxable ? await getDefaultTaxRate(companyId) : 0;

            const { error } = await supabase.from("invoice_items").insert({
                company_id: companyId,
                invoice_id: invoiceId,
                description: desc,
                qty: qty ?? 1,
                unit_price: unitPrice ?? 0,
                tax_rate: taxRate,
            });

            if (error) throw error;

            setDesc("");
            setQty(1);
            setUnitPrice(0);
            setTaxable(true);

            await loadAll();
        } catch (e: any) {
            setPageSuccess("");
            setErr("Could not add item: " + (e?.message ?? e));
        } finally {
            setSaving(false);
        }
    }, [invoiceId, desc, qty, unitPrice, taxable, inv, loadAll]);

    const sendInvoice = useCallback(async () => {
        if (!invoiceId) return;

        if (!inv?.invoice_id) {
            setPageSuccess("");
            setErr("Invoice is not available.");
            return;
        }

        const status = normalizeStatus(inv.status);

        if (!["draft", "sent", "partial", "partially_paid"].includes(status)) {
            setPageSuccess("");
            setErr("This invoice cannot be sent in its current status.");
            return;
        }

        setSendingInvoice(true);

        try {
            const res = await fetch(`/api/invoices/${invoiceId}/send`, {
                method: "POST",
            });

            let payload: any = null;
            try {
                payload = await res.json();
            } catch {
                payload = null;
            }

            if (!res.ok) {
                throw new Error(payload?.error || payload?.message || "No se pudo enviar la invoice");
            }

            setErr("");
            setPageSuccess("Invoice email sent.");
            await loadAll();
            router.refresh();
        } catch (e: any) {
            setPageSuccess("");
            setErr(e?.message ?? "Error sending invoice");
        } finally {
            setSendingInvoice(false);
        }
    }, [invoiceId, inv, loadAll, router]);
    const saveBillingEmail = useCallback(async () => {
        if (!inv?.invoice_id) {
            setPageSuccess("");
            setErr("Invoice is not available.");
            return;
        }

        const nextEmail = billingEmail.trim();

        if (!nextEmail) {
            setPageSuccess("");
            setErr("Billing email is required.");
            return;
        }

        setSavingBillingEmail(true);

        try {
            const { error } = await supabase
                .from("invoices")
                .update({
                    customer_email: nextEmail,
                })
                .eq("invoice_id", inv.invoice_id);

            if (error) {
                setPageSuccess("");
                setErr("Could not save billing email: " + error.message);
                return;
            }

            await loadAll();
            router.refresh();
            setErr("");
            setPageSuccess("Billing email updated.");
        } finally {
            setSavingBillingEmail(false);
        }
    }, [inv, billingEmail, loadAll, router]);
    const savePayment = useCallback(async () => {
        if (savingPayment) return;

        if (!inv?.invoice_id || !inv?.company_id) return;

        const amount = Number(paymentAmount);

        if (!Number.isFinite(amount) || amount <= 0) {
            setPageSuccess("");
            setErr("Invalid payment amount.");
            return;
        }

        if (!paymentDate) {
            setPageSuccess("");
            setErr("Payment date is required.");
            return;
        }

        if (currentBalance <= 0) {
            setPageSuccess("");
            setErr("This invoice is already fully paid.");
            return;
        }

        if (amount > currentBalance) {
            setPageSuccess("");
            setErr(`Payment cannot exceed current balance (${money(currentBalance, inv.currency_code)}).`);
            return;
        }

        setSavingPayment(true);
        try {
            const { error } = await supabase.from("invoice_payments").insert({
                invoice_id: inv.invoice_id,
                company_id: inv.company_id,
                amount,
                payment_method: paymentMethod,
                payment_date: paymentDate,
                notes: paymentNotes.trim() || null,
            });

            if (error) {
                setPageSuccess("");
                setErr("Error saving payment: " + error.message);
                return;
            }

            closePaymentModal();

            // reset del form
            setPaymentAmount(0);
            setPaymentMethod("cash");
            setPaymentDate("");
            setPaymentNotes("");

            await loadAll();
            router.refresh();
        } finally {
            setSavingPayment(false);
        }
    }, [
        inv,
        paymentAmount,
        paymentMethod,
        paymentDate,
        paymentNotes,
        currentBalance,
        closePaymentModal,
        loadAll,
        router,
        savingPayment,
    ]);
    const handleUpdateInvoiceItem = useCallback(
        async (invoiceItemId: string, fields: any) => {
            const { error } = await supabase
                .from("invoice_items")
                .update(fields)
                .eq("invoice_item_id", invoiceItemId);

            if (error) {
                setPageSuccess("");
                setErr("Error updating item: " + error.message);
                return;
            }

            await loadAll();
        },
        [loadAll]
    );

    const handleDeleteInvoiceItem = useCallback(
        async (invoiceItemId: string) => {
            setPendingInvoiceItemDeleteId(invoiceItemId);
        },
        []
    );

    const confirmDeleteInvoiceItem = useCallback(async () => {
        if (!pendingInvoiceItemDeleteId || deletingInvoiceItem) return;

        setDeletingInvoiceItem(true);

        try {
            const { error } = await supabase
                .from("invoice_items")
                .delete()
                .eq("invoice_item_id", pendingInvoiceItemDeleteId);

            if (error) {
                setPageSuccess("");
                setErr("Error deleting item: " + error.message);
                return;
            }

            setPendingInvoiceItemDeleteId(null);
            await loadAll();
        } finally {
            setDeletingInvoiceItem(false);
        }
    }, [pendingInvoiceItemDeleteId, deletingInvoiceItem, loadAll]);

    return (
        <div
            className="invoicePageShell"
            style={{
                minHeight: "100%",
                background: "#f8fafc",
                padding: invoicePreferences.compact_invoice_view ? "18px 18px 32px" : "28px 24px 44px",
                overflowX: "hidden",
            }}
        >

            <div style={{ maxWidth: 1180, margin: "0 auto" }}>
                <div
                    style={{
                        display: "grid",
                        gap: invoicePreferences.compact_invoice_view ? 12 : 18,
                    }}
                >
                    <div
                        style={{
                            border: "1px solid #e5e7eb",
                            borderRadius: 20,
                            background: "linear-gradient(180deg, #ffffff 0%, #fcfcfd 100%)",
                            boxShadow: "0 1px 2px rgba(16,24,40,0.04)",
                            padding: invoicePreferences.compact_invoice_view ? 14 : 20,
                        }}
                    >
                        <div
                            className="invoiceHeroHeader"
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                                gap: 18,
                                flexWrap: "wrap",
                            }}
                        >
                            <div
                                className="invoiceHeroInfo"
                                style={{
                                    minWidth: 0,
                                    flex: "1 1 280px",
                                }}
                            >

                                <div
                                    style={{
                                        fontSize: 12,
                                        textTransform: "uppercase",
                                        letterSpacing: 1.2,
                                        color: "#6b7280",
                                        fontWeight: 800,
                                        marginBottom: 8,
                                    }}
                                >
                                    Invoice
                                </div>

                                <div
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 10,
                                        flexWrap: "wrap",
                                        marginBottom: 8,
                                    }}
                                >
                                    <div
                                        style={{
                                            fontSize: 28,
                                            lineHeight: 1.1,
                                            fontWeight: 900,
                                            color: "#111827",
                                        }}
                                    >
                                        {inv?.invoice_number?.trim() || "Invoice Detail"}
                                    </div>

                                    {inv?.status ? (
                                        <span
                                            style={{
                                                ...statusBadgeStyle(inv.status),
                                                display: "inline-flex",
                                                alignItems: "center",
                                                height: 30,
                                                padding: "0 10px",
                                                borderRadius: 999,
                                                fontSize: 12,
                                                fontWeight: 900,
                                                letterSpacing: 0.3,
                                            }}
                                        >
                                            {prettyStatus(inv.status)}
                                        </span>
                                    ) : null}
                                </div>

                                <div
                                    style={{
                                        color: "#4b5563",
                                        fontSize: 14,
                                        lineHeight: 1.7,
                                        display: "grid",
                                        gap: 4,
                                    }}
                                >
                                    <div>
                                        <span style={{ fontWeight: 800, color: "#111827" }}>Customer:</span>{" "}
                                        {inv?.customer_name || "—"}
                                    </div>
                                    <div>
                                        <span style={{ fontWeight: 800, color: "#111827" }}>Invoice date:</span>{" "}
                                        {inv?.invoice_date || "—"}
                                    </div>
                                    <div>
                                        <span style={{ fontWeight: 800, color: "#111827" }}>Due date:</span>{" "}
                                        {inv?.due_date || "—"}
                                    </div>
                                </div>
                            </div>

                            <div
                                className="invoiceHeroActions"
                                style={{
                                    display: "flex",
                                    justifyContent: "flex-end",
                                    flex: "0 1 520px",
                                    minWidth: 0,
                                    maxWidth: "100%",
                                }}
                            >
                                <InvoiceActionBar

                                    invoiceId={invoiceId}
                                    invoiceNumber={inv?.invoice_number}
                                    customerName={inv?.customer_name}
                                    fromWorkOrder={fromWorkOrder}
                                    hasInvoice={!!inv}
                                    isDraft={isDraft}
                                    canResend={canResend}
                                    sendingInvoice={sendingInvoice}
                                    canRecordPayment={canRecordPayment}
                                    onSendInvoice={sendInvoice}
                                    onRecordPayment={openPaymentModal}
                                    onBack={() => {
                                        if (fromWorkOrder) {
                                            router.push(`/work-orders/${fromWorkOrder}`);
                                            return;
                                        }
                                        router.back();
                                    }}
                                />
                            </div>
                        </div>
                    </div>

                    {loading ? (
                        <div
                            style={{
                                padding: 16,
                                borderRadius: 16,
                                border: "1px solid #e5e7eb",
                                background: "#ffffff",
                                color: "#6b7280",
                                boxShadow: "0 1px 2px rgba(16,24,40,0.04)",
                            }}
                        >
                            Loading invoice...
                        </div>
                    ) : null}

                    {err ? (
                        <div
                            style={{
                                padding: 14,
                                borderRadius: 14,
                                border: "1px solid #fecaca",
                                background: "#fff7f7",
                                color: "#b91c1c",
                                fontWeight: 800,
                                boxShadow: "0 1px 2px rgba(16,24,40,0.04)",
                            }}
                        >
                            {err}
                        </div>
                    ) : null}

                    <PageFeedback type="success" message={pageSuccess} />
                    {inv ? (
                        <InvoiceDetailsCard
                            inv={inv}
                            billingEmail={billingEmail}
                            savingBillingEmail={savingBillingEmail}
                            isDraft={isDraft}
                            showCustomerEmail={invoicePreferences.show_customer_email_on_invoice}
                            showCustomerPhone={invoicePreferences.show_customer_phone_on_invoice}
                            compactView={invoicePreferences.compact_invoice_view}
                            totals={totals}
                            taxBreakdown={taxBreakdown}
                            taxLabel={taxSummaryLabel}
                            taxCurrencyWarning={taxCurrencyWarning}
                            depositRequired={depositRequired}
                            paymentsTotal={paymentsTotal}
                            onChangeBillingEmail={setBillingEmail}
                            onSaveBillingEmail={saveBillingEmail}
                            money={money}
                            prettyStatus={prettyStatus}
                            statusBadgeStyle={statusBadgeStyle}
                        />
                    ) : null}

                    <InvoicePaymentsSection
                        payments={payments}
                        currencyCode={inv?.currency_code}
                        money={money}
                    />

                    <IncludedWorkOrdersSection
                        workOrders={includedWorkOrders}
                        onOpenWorkOrder={(workOrderId) => router.push(`/work-orders/${workOrderId}`)}
                    />

                    <InvoiceItemsSection
                        items={items}
                        currencyCode={inv?.currency_code}
                        desc={desc}
                        qty={qty}
                        unitPrice={unitPrice}
                        taxable={taxable}
                        isDraft={isDraft}
                        saving={saving}
                        onChangeDesc={setDesc}
                        onChangeQty={setQty}
                        onChangeUnitPrice={setUnitPrice}
                        onChangeTaxable={setTaxable}
                        onAddItem={addItem}
                        money={money}
                        onUpdateItem={handleUpdateInvoiceItem}
                        onDeleteItem={handleDeleteInvoiceItem}
                    />
                </div>

                <style jsx>{`
    @media (max-width: 720px) {
        .invoicePageShell {
            padding: 16px !important;
            overflow-x: hidden;
        }

        .invoiceHeroHeader {
            display: grid !important;
            grid-template-columns: 1fr !important;
        }

        .invoiceHeroInfo {
            width: 100%;
            min-width: 0 !important;
        }

        .invoiceHeroActions {
            width: 100%;
            max-width: 100%;
            justify-content: stretch !important;
        }
    }
`}</style>

                <ConfirmDialog
                    open={pendingInvoiceItemDeleteId !== null}
                    title="Delete Invoice Item?"
                    message="This manual invoice item will be permanently removed from the invoice."
                    confirmLabel="Delete Item"
                    variant="danger"
                    busy={deletingInvoiceItem}
                    onCancel={() => {
                        if (deletingInvoiceItem) return;
                        setPendingInvoiceItemDeleteId(null);
                    }}
                    onConfirm={() => {
                        void confirmDeleteInvoiceItem();
                    }}
                />

                <RecordPaymentModal

                    open={showPaymentModal}
                    savingPayment={savingPayment}
                    currentBalance={currentBalance}
                    currencyCode={inv?.currency_code}
                    paymentAmount={paymentAmount}
                    paymentMethod={paymentMethod}
                    paymentDate={paymentDate}
                    paymentNotes={paymentNotes}
                    money={money}
                    onChangeAmount={setPaymentAmount}
                    onChangeMethod={setPaymentMethod}
                    onChangeDate={setPaymentDate}
                    onChangeNotes={setPaymentNotes}
                    onCancel={closePaymentModal}
                    onSave={savePayment}
                />
            </div>
        </div>
    );
}
