"use client";

import React, { useEffect, useState } from "react";
import { supabase } from "../../../../lib/supabaseClient";
import { useActiveCompany } from "../../../../hooks/useActiveCompany";
import ConfirmDialog from "@/components/ui/ConfirmDialog";

type Tax = {
    tax_profile_id: string;
    company_id: string;
    tax_name: string;
    rate: number;
    is_default: boolean;
};

const smallButtonStyle: React.CSSProperties = {
    height: 36,
    padding: "0 12px",
    borderRadius: 10,
    border: "1px solid #d1d5db",
    background: "#ffffff",
    color: "#111827",
    cursor: "pointer",
    fontWeight: 800,
    fontSize: 13,
};

export default function TaxesPage() {
    const { companyId, companyName } = useActiveCompany();

    const [taxes, setTaxes] = useState<Tax[]>([]);
    const [loading, setLoading] = useState(true);

    const [showForm, setShowForm] = useState(false);
    const [editingTax, setEditingTax] = useState<Tax | null>(null);
    const [taxName, setTaxName] = useState("");
    const [taxRate, setTaxRate] = useState("");
    const [saving, setSaving] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const [okMsg, setOkMsg] = useState("");
    const [pendingTaxAction, setPendingTaxAction] = useState<{
        type: "set_default" | "delete";
        tax: Tax;
    } | null>(null);

    const loadTaxes = async () => {
        if (!companyId) {
            setLoading(false);
            return;
        }

        setLoading(true);
        setErrorMsg("");

        try {
            const { data, error } = await supabase
                .from("tax_profiles")
                .select("tax_profile_id, company_id, tax_name, rate, is_default")
                .eq("company_id", companyId)
                .order("tax_name");

            if (error) throw error;

            setTaxes((data as Tax[]) ?? []);
        } catch (e: any) {
            setErrorMsg(e?.message ?? String(e));
            setTaxes([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!companyId) return;
        loadTaxes();
    }, [companyId]);

    const resetForm = () => {
        setEditingTax(null);
        setTaxName("");
        setTaxRate("");
    };

    const normalizedRate = (rate: number) => (rate > 1 ? rate / 100 : rate);

    const syncDefaultTax = async (tax: { tax_name: string | null; rate: number }) => {
        if (!companyId) return;

        const defaultTaxRate = normalizedRate(Number(tax.rate));

        const { error: companyError } = await supabase
            .from("companies")
            .update({ tax_rate_default: defaultTaxRate })
            .eq("company_id", companyId);

        if (companyError) throw companyError;

        const { error: settingsError } = await supabase
            .from("company_settings")
            .upsert(
                {
                    company_id: companyId,
                    tax_name: tax.tax_name,
                    default_tax_rate: defaultTaxRate,
                },
                { onConflict: "company_id" },
            );

        if (settingsError) throw settingsError;
    };

    const startCreate = () => {
        resetForm();
        setShowForm(true);
        setErrorMsg("");
        setOkMsg("");
    };

    const startEdit = (tax: Tax) => {
        setEditingTax(tax);
        setTaxName(tax.tax_name);
        setTaxRate(String(tax.rate));
        setShowForm(true);
        setErrorMsg("");
        setOkMsg("");
    };

    const handleSave = async () => {
        if (!companyId) {
            setErrorMsg("No company selected.");
            return;
        }

        const cleanName = taxName.trim();
        const cleanRate = taxRate.trim().replace(/%$/, "").trim();
        const parsedRate = Number(cleanRate);

        if (!cleanName) {
            setErrorMsg("Tax Name is required.");
            return;
        }

        if (Number.isNaN(parsedRate)) {
            setErrorMsg("Rate must be a valid number.");
            return;
        }

        if (parsedRate < 0) {
            setErrorMsg("Rate cannot be negative.");
            return;
        }

        setSaving(true);
        setErrorMsg("");
        setOkMsg("");

        try {
            const isFirstTax = taxes.length === 0;

            if (editingTax) {
                const { error } = await supabase
                    .from("tax_profiles")
                    .update({
                        tax_name: cleanName,
                        rate: parsedRate,
                    })
                    .eq("tax_profile_id", editingTax.tax_profile_id)
                    .eq("company_id", companyId);

                if (error) throw error;

                if (editingTax.is_default) {
                    await syncDefaultTax({ tax_name: cleanName, rate: parsedRate });
                }
            } else {
                const { error } = await supabase.from("tax_profiles").insert({
                    company_id: companyId,
                    tax_name: cleanName,
                    rate: parsedRate,
                    is_default: isFirstTax,
                });

                if (error) throw error;

                if (isFirstTax) {
                    await syncDefaultTax({ tax_name: cleanName, rate: parsedRate });
                }
            }

            resetForm();
            setShowForm(false);
            setOkMsg(editingTax ? "Tax updated successfully." : "Tax created successfully.");

            await loadTaxes();
        } catch (e: any) {
            setErrorMsg(e?.message ?? String(e));
        } finally {
            setSaving(false);
        }
    };

    const handleSetDefault = async (tax: Tax) => {
        if (!companyId || tax.is_default) return;

        setSaving(true);
        setErrorMsg("");
        setOkMsg("");

        try {
            const { error: clearError } = await supabase
                .from("tax_profiles")
                .update({ is_default: false })
                .eq("company_id", companyId);

            if (clearError) throw clearError;

            const { error: defaultError } = await supabase
                .from("tax_profiles")
                .update({ is_default: true })
                .eq("tax_profile_id", tax.tax_profile_id)
                .eq("company_id", companyId);

            if (defaultError) throw defaultError;

            await syncDefaultTax(tax);
            setOkMsg("Default tax updated successfully.");
            setPendingTaxAction(null);
            await loadTaxes();
        } catch (e: any) {
            setErrorMsg(e?.message ?? String(e));
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (tax: Tax) => {
        if (!companyId) return;

        setSaving(true);
        setErrorMsg("");
        setOkMsg("");

        try {
            const { error } = await supabase
                .from("tax_profiles")
                .delete()
                .eq("tax_profile_id", tax.tax_profile_id)
                .eq("company_id", companyId);

            if (error) throw error;

            if (tax.is_default) {
                const nextDefault = taxes.find((row) => row.tax_profile_id !== tax.tax_profile_id) ?? null;

                if (nextDefault) {
                    const { error: nextError } = await supabase
                        .from("tax_profiles")
                        .update({ is_default: true })
                        .eq("tax_profile_id", nextDefault.tax_profile_id)
                        .eq("company_id", companyId);

                    if (nextError) throw nextError;
                    await syncDefaultTax(nextDefault);
                } else {
                    await syncDefaultTax({ tax_name: null, rate: 0 });
                }
            }

            resetForm();
            setShowForm(false);
            setOkMsg("Tax deleted successfully.");
            setPendingTaxAction(null);
            await loadTaxes();
        } catch (e: any) {
            setErrorMsg(e?.message ?? String(e));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div
            style={{
                width: "100%",
                maxWidth: 1180,
                margin: "0 auto",
                padding: "8px 0 32px 0",
            }}
        >
            <div
                style={{
                    marginBottom: 22,
                    paddingBottom: 16,
                    borderBottom: "1px solid #e5e7eb",
                }}
            >
                <div
                    style={{
                        fontSize: 12,
                        fontWeight: 700,
                        letterSpacing: "0.06em",
                        textTransform: "uppercase",
                        color: "#6b7280",
                        marginBottom: 10,
                    }}
                >
                    Settings / Taxes
                </div>

                <h1
                    style={{
                        fontSize: 40,
                        lineHeight: 1.05,
                        fontWeight: 800,
                        letterSpacing: "-0.03em",
                        color: "#111827",
                        margin: 0,
                    }}
                >
                    Taxes
                </h1>

                <div
                    style={{
                        marginTop: 10,
                        fontSize: 16,
                        color: "#6b7280",
                        lineHeight: 1.6,
                        maxWidth: 760,
                    }}
                >
                    Manage the tax profiles used in invoices and services for{" "}
                    {companyName?.trim() ? companyName : "your company"}.
                </div>
            </div>
            {errorMsg ? (
                <div
                    style={{
                        marginBottom: 18,
                        padding: "12px 14px",
                        border: "1px solid #fecaca",
                        background: "#fff5f5",
                        borderRadius: 12,
                        color: "#991b1b",
                        fontSize: 14,
                    }}
                >
                    <strong>Error:</strong> {errorMsg}
                </div>
            ) : null}

            {okMsg ? (
                <div
                    style={{
                        marginBottom: 18,
                        padding: "12px 14px",
                        border: "1px solid #bbf7d0",
                        background: "#f0fdf4",
                        borderRadius: 12,
                        color: "#166534",
                        fontSize: 14,
                    }}
                >
                    {okMsg}
                </div>
            ) : null}

            <div style={{ display: "grid", gap: 20 }}>
                <SectionCard
                    title="Tax Profiles"
                    description="Create and manage the tax profiles available for invoices and service items. Use profiles such as HST, GST, PST, IVA, or Sales Tax depending on the country and tax rules used by your company."
                    action={
                        <button
                            type="button"
                            onClick={() => {
                                if (showForm) {
                                    resetForm();
                                    setShowForm(false);
                                } else {
                                    startCreate();
                                }
                                setErrorMsg("");
                                setOkMsg("");
                            }}
                            style={{
                                height: 40,
                                padding: "0 14px",
                                borderRadius: 10,
                                border: "1px solid #d1d5db",
                                background: showForm ? "#f9fafb" : "#111827",
                                color: showForm ? "#111827" : "#ffffff",
                                cursor: "pointer",
                                fontWeight: 700,
                                fontSize: 14,
                            }}
                        >
                            {showForm ? "Close" : "Add Tax"}
                        </button>
                    }
                >
                    <div
                        style={{
                            marginBottom: 18,
                            border: "1px solid #dbe3ef",
                            borderRadius: 14,
                            background: "#f8fafc",
                            padding: 16,
                        }}
                    >
                        <div
                            style={{
                                fontSize: 12,
                                textTransform: "uppercase",
                                letterSpacing: "0.08em",
                                color: "#64748b",
                                fontWeight: 800,
                                marginBottom: 8,
                            }}
                        >
                            Tax configuration
                        </div>

                        <div
                            style={{
                                fontSize: 18,
                                fontWeight: 800,
                                color: "#111827",
                                lineHeight: 1.2,
                                marginBottom: 8,
                            }}
                        >
                            Multi-country tax profiles
                        </div>

                        <div
                            style={{
                                fontSize: 14,
                                color: "#6b7280",
                                lineHeight: 1.6,
                                maxWidth: 900,
                            }}
                        >
                            Configure tax profiles that match your operating country and billing model. For example:
                            Canada may use GST, HST, or PST; Colombia may use IVA; and the United States may use Sales Tax.
                            Mark the default profile carefully because it can affect invoices and service items.
                        </div>
                    </div>

                    {showForm ? (
                        <div
                            style={{
                                marginBottom: 18,
                                border: "1px solid #e5e7eb",
                                borderRadius: 14,
                                background: "#f9fafb",
                                padding: 18,
                            }}
                        >
                            <div
                                style={{
                                    fontSize: 18,
                                    fontWeight: 700,
                                    color: "#111827",
                                    marginBottom: 6,
                                }}
                            >
                                {editingTax ? "Edit Tax" : "New Tax"}
                            </div>

                            <div
                                style={{
                                    fontSize: 14,
                                    color: "#6b7280",
                                    lineHeight: 1.5,
                                    marginBottom: 16,
                                }}
                            >
                                Add a tax profile such as HST, GST, PST, or IVA.
                            </div>

                            <div
                                style={{
                                    display: "grid",
                                    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                                    gap: 16,
                                }}
                            >
                                <Field
                                    label="Tax Name"
                                    value={taxName}
                                    onChange={setTaxName}
                                    placeholder="e.g. HST, GST, IVA"
                                />

                                <Field
                                    label="Rate %"
                                    value={taxRate}
                                    onChange={(value) => {
                                        setTaxRate(value);
                                        if (errorMsg) setErrorMsg("");
                                    }}
                                    placeholder="e.g. 13 or 13%"
                                />
                            </div>

                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "flex-end",
                                    marginTop: 16,
                                }}
                            >
                                <button
                                    type="button"
                                    onClick={handleSave}
                                    disabled={saving}
                                    style={{
                                        height: 42,
                                        padding: "0 18px",
                                        borderRadius: 10,
                                        border: "1px solid #d1d5db",
                                        background: saving ? "#f3f4f6" : "#111827",
                                        color: saving ? "#6b7280" : "#ffffff",
                                        cursor: saving ? "not-allowed" : "pointer",
                                        fontWeight: 700,
                                        fontSize: 14,
                                    }}
                                >
                                    {saving ? "Saving..." : editingTax ? "Save Tax" : "Create Tax"}
                                </button>
                            </div>
                        </div>
                    ) : null}

                    {loading ? (
                        <EmptyStateBox message="Loading tax profiles..." />
                    ) : taxes.length === 0 ? (
                        <EmptyStateBox message="No taxes configured yet." />
                    ) : (
                        <div
                            style={{
                                display: "grid",
                                gap: 12,
                            }}
                        >
                            {taxes.map((tax) => (
                                <div
                                    key={tax.tax_profile_id}
                                    style={{
                                        border: "1px solid #e5e7eb",
                                        borderRadius: 16,
                                        padding: 18,
                                        background: "linear-gradient(180deg, #ffffff 0%, #fcfcfd 100%)",
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "center",
                                        gap: 18,
                                        flexWrap: "wrap",
                                        boxShadow: "0 1px 2px rgba(16,24,40,0.04)",
                                    }}
                                >
                                    <div style={{ minWidth: 260, flex: 1 }}>
                                        <div
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                gap: 8,
                                                flexWrap: "wrap",
                                                marginBottom: 8,
                                            }}
                                        >
                                            <div
                                                style={{
                                                    fontSize: 20,
                                                    fontWeight: 800,
                                                    color: "#111827",
                                                    lineHeight: 1.2,
                                                }}
                                            >
                                                {tax.tax_name}
                                            </div>

                                            {tax.is_default ? (
                                                <span
                                                    style={{
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        padding: "6px 10px",
                                                        borderRadius: 999,
                                                        border: "1px solid #bbf7d0",
                                                        background: "#f0fdf4",
                                                        color: "#166534",
                                                        fontSize: 12,
                                                        fontWeight: 800,
                                                        whiteSpace: "nowrap",
                                                    }}
                                                >
                                                    Default
                                                </span>
                                            ) : null}
                                        </div>

                                        <div
                                            style={{
                                                fontSize: 14,
                                                color: "#6b7280",
                                                lineHeight: 1.6,
                                                maxWidth: 760,
                                            }}
                                        >
                                            Tax profile available for invoices and service items.
                                        </div>
                                    </div>

                                    <div
                                        style={{
                                            minWidth: 110,
                                            textAlign: "right",
                                        }}
                                    >
                                        <div
                                            style={{
                                                fontSize: 12,
                                                textTransform: "uppercase",
                                                letterSpacing: "0.08em",
                                                color: "#64748b",
                                                fontWeight: 800,
                                                marginBottom: 6,
                                            }}
                                        >
                                            Rate
                                        </div>

                                        <div
                                            style={{
                                                fontSize: 34,
                                                fontWeight: 900,
                                                color: "#111827",
                                                lineHeight: 1,
                                                letterSpacing: "-0.03em",
                                            }}
                                        >
                                            {tax.rate}%
                                        </div>
                                    </div>

                                    <div
                                        style={{
                                            display: "flex",
                                            gap: 8,
                                            flexWrap: "wrap",
                                            justifyContent: "flex-end",
                                        }}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => startEdit(tax)}
                                            disabled={saving}
                                            style={smallButtonStyle}
                                        >
                                            Edit
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPendingTaxAction({
                                                    type: "set_default",
                                                    tax,
                                                })
                                            }
                                            disabled={saving || tax.is_default}
                                            style={{
                                                ...smallButtonStyle,
                                                opacity: saving || tax.is_default ? 0.55 : 1,
                                                cursor: saving || tax.is_default ? "not-allowed" : "pointer",
                                            }}
                                        >
                                            Set Default
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPendingTaxAction({
                                                    type: "delete",
                                                    tax,
                                                })
                                            }
                                            disabled={saving}
                                            style={{
                                                ...smallButtonStyle,
                                                borderColor: "#fecaca",
                                                color: "#991b1b",
                                            }}
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </SectionCard>
            </div>

            <ConfirmDialog
                open={pendingTaxAction !== null}
                title={
                    pendingTaxAction?.type === "delete"
                        ? "Delete Tax Profile?"
                        : "Set Default Tax?"
                }
                message={
                    pendingTaxAction?.type === "delete"
                        ? `Delete "${pendingTaxAction.tax.tax_name}"? ${
                              pendingTaxAction.tax.is_default
                                  ? "Because it is currently the default tax profile, another available profile will become the default if one exists."
                                  : "This tax profile will be permanently removed."
                          }`
                        : pendingTaxAction
                            ? `Set "${pendingTaxAction.tax.tax_name}" as the default tax profile for this company?`
                            : ""
                }
                confirmLabel={
                    pendingTaxAction?.type === "delete"
                        ? "Delete Tax"
                        : "Set as Default"
                }
                variant={
                    pendingTaxAction?.type === "delete"
                        ? "danger"
                        : "default"
                }
                showIrreversibleWarning={
                    pendingTaxAction?.type === "delete"
                }
                busy={saving}
                onCancel={() => {
                    if (saving) return;
                    setPendingTaxAction(null);
                }}
                onConfirm={() => {
                    if (!pendingTaxAction || saving) return;

                    if (pendingTaxAction.type === "delete") {
                        void handleDelete(pendingTaxAction.tax);
                    } else {
                        void handleSetDefault(pendingTaxAction.tax);
                    }
                }}
            />
        </div>
    );
}

function SectionCard({
    title,
    description,
    action,
    children,
}: {
    title: string;
    description?: string;
    action?: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <section
            style={{
                border: "1px solid #e5e7eb",
                borderRadius: 16,
                background: "#ffffff",
                padding: 22,
                boxShadow: "0 1px 2px rgba(16, 24, 40, 0.04)",
            }}
        >
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 16,
                    marginBottom: 18,
                }}
            >
                <div>
                    <div
                        style={{
                            fontSize: 22,
                            fontWeight: 700,
                            color: "#111827",
                            marginBottom: description ? 6 : 0,
                            letterSpacing: "-0.02em",
                        }}
                    >
                        {title}
                    </div>

                    {description ? (
                        <div
                            style={{
                                fontSize: 14,
                                color: "#6b7280",
                                lineHeight: 1.55,
                                maxWidth: 720,
                            }}
                        >
                            {description}
                        </div>
                    ) : null}
                </div>

                {action ? <div>{action}</div> : null}
            </div>

            {children}
        </section>
    );
}

function Field({
    label,
    value,
    onChange,
    placeholder,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
}) {
    return (
        <label style={{ display: "grid", gap: 8 }}>
            <span
                style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: "#374151",
                }}
            >
                {label}
            </span>

            <input
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                style={{
                    height: 44,
                    borderRadius: 10,
                    border: "1px solid #d1d5db",
                    padding: "0 14px",
                    outline: "none",
                    background: "#ffffff",
                    fontSize: 14,
                    color: "#111827",
                    width: "100%",
                }}
            />
        </label>
    );
}

function EmptyStateBox({ message }: { message: string }) {
    return (
        <div
            style={{
                border: "1px dashed #d1d5db",
                borderRadius: 14,
                background: "#fafafa",
                padding: 24,
                color: "#6b7280",
                fontSize: 14,
            }}
        >
            {message}
        </div>
    );
}
