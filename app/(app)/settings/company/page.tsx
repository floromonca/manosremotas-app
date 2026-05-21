"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MR_THEME } from "@/lib/theme";
import { getPlanConfig } from "@/lib/features/entitlements";
import { supabase } from "../../../../lib/supabaseClient";
import { useAuthState } from "../../../../hooks/useAuthState";
import { useActiveCompany } from "../../../../hooks/useActiveCompany";

type CompanyForm = {
    company_name: string;
    company_email: string;
    company_phone: string;
    company_website: string;
    tax_registration: string;
    logo_url: string;
    address_line_1: string;
    address_line_2: string;
    city: string;
    state_province: string;
    postal_code: string;
    country_code: string;
    currency_code: string;
    timezone: string;
    payment_terms_days: string;
};
type CompanySubscriptionInfo = {
    plan_key: string;
    subscription_status: string;
    trial_started_at: string | null;
    trial_ends_at: string | null;
    subscription_started_at: string | null;
    subscription_ends_at: string | null;
};

const EMPTY_FORM: CompanyForm = {
    company_name: "",
    company_email: "",
    company_phone: "",
    company_website: "",
    tax_registration: "",
    logo_url: "",
    address_line_1: "",
    address_line_2: "",
    city: "",
    state_province: "",
    postal_code: "",
    country_code: "",
    currency_code: "",
    timezone: "",
    payment_terms_days: "30",
};

export default function ControlCenterCompanyPage() {
    const router = useRouter();

    const { user, authLoading } = useAuthState();
    const { companyId, companyName, companyPlan, myRole, isLoadingCompany, refreshCompany } = useActiveCompany();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploadingLogo, setUploadingLogo] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const [okMsg, setOkMsg] = useState("");
    const [role, setRole] = useState<string | null>(null);
    const [form, setForm] = useState<CompanyForm>(EMPTY_FORM);
    const [lastSavedForm, setLastSavedForm] = useState<CompanyForm>(EMPTY_FORM);
    const [showPlanComparison, setShowPlanComparison] = useState(false);
    const [subscriptionInfo, setSubscriptionInfo] = useState<CompanySubscriptionInfo | null>(null);

    const currentPlan = getPlanConfig(companyPlan);
    const formatPlanDate = (value: string | null) => {
        if (!value) return "—";

        return new Intl.DateTimeFormat("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
        }).format(new Date(value));
    };

    const getDaysRemaining = (value: string | null) => {
        if (!value) return null;

        const end = new Date(value).getTime();
        const now = Date.now();
        const diffMs = end - now;

        return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    };

    const getSubscriptionStatusLabel = (status: string | null | undefined) => {
        if (status === "trialing") return "Trialing";
        if (status === "trial_expired") return "Trial expired";
        if (status === "active") return "Active";
        if (status === "past_due") return "Past due";
        if (status === "cancelled") return "Cancelled";

        return "Unknown";
    };

    const trialDaysRemaining = getDaysRemaining(subscriptionInfo?.trial_ends_at ?? null);
    const isTrialPlan = subscriptionInfo?.plan_key === "starter";
    const isTrialExpired = subscriptionInfo?.subscription_status === "trial_expired";

    useEffect(() => {
        if (authLoading) return;

        if (!user) {
            router.replace("/auth");
            return;
        }

        if (isLoadingCompany) return;

        if (myRole !== "owner" && myRole !== "admin") {
            router.replace("/work-orders");
            return;
        }

        let cancelled = false;

        (async () => {
            setLoading(true);
            setErrorMsg("");
            setOkMsg("");

            try {
                if (!companyId) {
                    setErrorMsg("No company selected.");
                    setForm(EMPTY_FORM);
                    return;
                }

                const { data: member, error: memberErr } = await supabase
                    .from("company_members")
                    .select("role")
                    .eq("company_id", companyId)
                    .eq("user_id", user.id)
                    .maybeSingle();

                if (memberErr) throw memberErr;

                const currentRole = (member as any)?.role ?? null;
                setRole(currentRole);

                if (!currentRole || !["owner", "admin"].includes(currentRole)) {
                    setErrorMsg("Access denied. Only owner/admin can edit company settings.");
                    return;
                }

                const { data, error } = await supabase
                    .from("companies")
                    .select(
                        `
                        company_name,
                        company_email,
                        company_phone,
                        company_website,
                        tax_registration,
                        logo_url,
                        address_line_1,
                        address_line_2,
                        city,
                        state_province,
                        postal_code,
                        country_code,
                        currency_code,
                        timezone,
                        payment_terms_days,
                        plan_key,
                        subscription_status,
                        trial_started_at,
                        trial_ends_at,
                        subscription_started_at,
                        subscription_ends_at
                    `,
                    )
                    .eq("company_id", companyId)
                    .maybeSingle();

                if (error) throw error;

                const row =
                    (data as Partial<CompanyForm> & { payment_terms_days?: number | null } | null) ??
                    {};

                if (!cancelled) {
                    const nextForm = {
                        company_name: row.company_name ?? "",
                        company_email: row.company_email ?? "",
                        company_phone: row.company_phone ?? "",
                        company_website: row.company_website ?? "",
                        tax_registration: (row as any).tax_registration ?? "",
                        logo_url: row.logo_url ?? "",
                        address_line_1: row.address_line_1 ?? "",
                        address_line_2: row.address_line_2 ?? "",
                        city: row.city ?? "",
                        state_province: row.state_province ?? "",
                        postal_code: row.postal_code ?? "",
                        country_code: row.country_code ?? "",
                        currency_code: row.currency_code ?? "CAD",
                        timezone: row.timezone ?? "America/Toronto",
                        payment_terms_days: String(row.payment_terms_days ?? 30),
                    };

                    setForm(nextForm);
                    setLastSavedForm(nextForm);
                    setSubscriptionInfo({
                        plan_key: (row as any).plan_key ?? companyPlan,
                        subscription_status: (row as any).subscription_status ?? "trialing",
                        trial_started_at: (row as any).trial_started_at ?? null,
                        trial_ends_at: (row as any).trial_ends_at ?? null,
                        subscription_started_at: (row as any).subscription_started_at ?? null,
                        subscription_ends_at: (row as any).subscription_ends_at ?? null,
                    });
                }
            } catch (e: any) {
                if (!cancelled) setErrorMsg(e?.message ?? String(e));
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [authLoading, user?.id, isLoadingCompany, companyId, myRole, router, user]);

    const setField = (key: keyof CompanyForm, value: string) => {
        setOkMsg("");
        setForm((prev) => ({ ...prev, [key]: value }));
    };

    const hasUnsavedChanges = useMemo(() => {
        return JSON.stringify(form) !== JSON.stringify(lastSavedForm);
    }, [form, lastSavedForm]);
    useEffect(() => {
        if (!hasUnsavedChanges || saving) return;

        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = "";
        };

        window.addEventListener("beforeunload", handleBeforeUnload);

        return () => {
            window.removeEventListener("beforeunload", handleBeforeUnload);
        };
    }, [hasUnsavedChanges, saving]);

    const handleSave = async () => {
        if (!companyId) {
            setErrorMsg("No company selected.");
            return;
        }

        if (!role || !["owner", "admin"].includes(role)) {
            setErrorMsg("Access denied.");
            return;
        }

        if (!form.company_name.trim()) {
            setErrorMsg("Company Name is required.");
            return;
        }

        if (!form.country_code.trim()) {
            setErrorMsg("Country is required.");
            return;
        }

        if (!form.currency_code.trim()) {
            setErrorMsg("Currency is required.");
            return;
        }

        if (!form.timezone.trim()) {
            setErrorMsg("Timezone is required.");
            return;
        }

        const paymentTermsDays = Number(form.payment_terms_days);

        if (!Number.isInteger(paymentTermsDays) || paymentTermsDays < 0) {
            setErrorMsg("Payment Terms must be a whole number greater than or equal to 0.");
            return;
        }

        setSaving(true);
        setErrorMsg("");
        setOkMsg("");

        try {
            const payload = {
                company_name: form.company_name.trim(),
                company_email: form.company_email.trim() || null,
                company_phone: form.company_phone.trim() || null,
                company_website: form.company_website.trim() || null,
                tax_registration: form.tax_registration.trim() || null,
                logo_url: form.logo_url.trim() || null,
                address_line_1: form.address_line_1.trim() || null,
                address_line_2: form.address_line_2.trim() || null,
                city: form.city.trim() || null,
                state_province: form.state_province.trim() || null,
                postal_code: form.postal_code.trim() || null,
                country_code: form.country_code.trim(),
                currency_code: form.currency_code.trim(),
                timezone: form.timezone.trim(),
                payment_terms_days: paymentTermsDays,
            };

            const { error } = await supabase
                .from("companies")
                .update(payload)
                .eq("company_id", companyId);

            if (error) throw error;

            const { error: settingsError } = await supabase
                .from("company_settings")
                .upsert(
                    {
                        company_id: companyId,
                        country_code: form.country_code.trim(),
                        currency_code: form.currency_code.trim(),
                        timezone: form.timezone.trim(),
                        payment_terms_days: paymentTermsDays,
                    },
                    { onConflict: "company_id" },
                );

            if (settingsError) throw settingsError;

            const savedForm = {
                ...form,
                company_name: payload.company_name,
                company_email: payload.company_email ?? "",
                company_phone: payload.company_phone ?? "",
                company_website: payload.company_website ?? "",
                tax_registration: payload.tax_registration ?? "",
                logo_url: payload.logo_url ?? "",
                address_line_1: payload.address_line_1 ?? "",
                address_line_2: payload.address_line_2 ?? "",
                city: payload.city ?? "",
                state_province: payload.state_province ?? "",
                postal_code: payload.postal_code ?? "",
                country_code: payload.country_code,
                currency_code: payload.currency_code,
                timezone: payload.timezone,
                payment_terms_days: String(paymentTermsDays),
            };

            setForm(savedForm);
            setLastSavedForm(savedForm);

            refreshCompany();
            router.refresh();
            setOkMsg("Changes saved successfully.");
        } catch (e: any) {
            setErrorMsg(e?.message ?? String(e));
        } finally {
            setSaving(false);
        }
    };

    const handleLogoUpload = async (file: File | null) => {
        if (!file || !companyId) return;

        const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
        const maxBytes = 2 * 1024 * 1024;

        if (!allowedTypes.includes(file.type)) {
            setErrorMsg("Logo must be a PNG, JPG, or WebP image.");
            return;
        }

        if (file.size > maxBytes) {
            setErrorMsg("Logo must be 2 MB or smaller.");
            return;
        }

        setUploadingLogo(true);
        setErrorMsg("");
        setOkMsg("");

        try {
            const ext =
                file.type === "image/png"
                    ? "png"
                    : file.type === "image/webp"
                        ? "webp"
                        : "jpg";
            const safeRandomId =
                typeof window !== "undefined" &&
                    window.crypto &&
                    typeof window.crypto.randomUUID === "function"
                    ? window.crypto.randomUUID()
                    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            const filePath = `${companyId}/${safeRandomId}.${ext}`;

            const { error: uploadError } = await supabase.storage
                .from("company-logos")
                .upload(filePath, file, {
                    cacheControl: "3600",
                    upsert: false,
                });

            if (uploadError) throw uploadError;

            const { data: publicUrlData } = supabase.storage
                .from("company-logos")
                .getPublicUrl(filePath);

            const publicUrl = publicUrlData.publicUrl;

            const { error: updateError } = await supabase
                .from("companies")
                .update({ logo_url: publicUrl })
                .eq("company_id", companyId);

            if (updateError) throw updateError;

            setForm((prev) => ({ ...prev, logo_url: publicUrl }));
            setOkMsg("Logo uploaded successfully.");
        } catch (e: any) {
            setErrorMsg(e?.message ?? "Could not upload logo.");
        } finally {
            setUploadingLogo(false);
        }
    };

    const handleRemoveLogo = async () => {
        if (!companyId) return;

        setUploadingLogo(true);
        setErrorMsg("");
        setOkMsg("");

        try {
            const { error } = await supabase
                .from("companies")
                .update({ logo_url: null })
                .eq("company_id", companyId);

            if (error) throw error;

            setForm((prev) => ({ ...prev, logo_url: "" }));
            setOkMsg("Logo removed.");
        } catch (e: any) {
            setErrorMsg(e?.message ?? "Could not remove logo.");
        } finally {
            setUploadingLogo(false);
        }
    };

    return (
        <>
            <style jsx global>{`
                .mr-company-page {
                    width: 100%;
                    max-width: 1180px;
                    margin: 0 auto;
                    padding: 8px 0 32px;
                }

                .mr-company-header {
                    margin-bottom: 22px;
                    padding-bottom: 16px;
                    border-bottom: 1px solid ${MR_THEME.colors.border};
                }

                .mr-company-title {
                    font-size: 40px;
                    line-height: 1.05;
                    font-weight: 800;
                    letter-spacing: -0.03em;
                    color: ${MR_THEME.colors.textPrimary};
                    margin: 0;
                }

                .mr-company-description {
                    margin-top: 10px;
                    font-size: 16px;
                    color: ${MR_THEME.colors.textSecondary};
                    line-height: 1.6;
                    max-width: 760px;
                }

                .mr-company-form-stack {
                    display: grid;
                    gap: 20px;
                }

                .mr-company-field-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
                    gap: 16px;
                }

                .mr-company-save-card {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: 18px;
                    flex-wrap: wrap;
                    border: 1px solid ${MR_THEME.colors.border};
                    border-radius: ${MR_THEME.radius.card}px;
                    background: linear-gradient(180deg, ${MR_THEME.colors.cardBg} 0%, #fcfcfd 100%);
                    padding: 18px;
                    box-shadow: ${MR_THEME.shadows.cardSoft};
                }

                .mr-company-save-actions {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    flex-wrap: wrap;
                }

                @media (max-width: 640px) {
                    .mr-company-page {
                        padding: 0 0 28px;
                    }

                    .mr-company-header {
                        margin-bottom: 18px;
                        padding-bottom: 14px;
                    }

                    .mr-company-title {
                        font-size: 32px;
                    }

                    .mr-company-description {
                        font-size: 15px;
                    }

                    .mr-company-field-grid {
                        grid-template-columns: 1fr;
                    }

                    .mr-company-save-card {
                        padding: 16px;
                    }

                    .mr-company-save-actions {
                        width: 100%;
                    }

                    .mr-company-save-actions button {
                        width: 100%;
                    }
                }
            `}</style>

            <div className="mr-company-page">
                <div className="mr-company-header">
                    <div
                        style={{
                            fontSize: 12,
                            fontWeight: 800,
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                            color: MR_THEME.colors.textSecondary,
                            marginBottom: 10,
                        }}
                    >
                        Settings / Company
                    </div>

                    <h1 className="mr-company-title">
                        {companyName && companyName.trim() ? companyName : "Company"}
                    </h1>

                    <div className="mr-company-description">
                        Manage your business identity, address, currency, timezone, and default payment terms.
                    </div>
                </div>

                {errorMsg ? (
                    <AlertMessage tone="error">
                        <strong>Error:</strong> {errorMsg}
                    </AlertMessage>
                ) : null}

                {okMsg ? <AlertMessage tone="success">{okMsg}</AlertMessage> : null}
                {hasUnsavedChanges && !saving ? (
                    <div
                        style={{
                            marginBottom: 18,
                            padding: "12px 14px",
                            border: "1px solid #fde68a",
                            background: "#fffbeb",
                            borderRadius: MR_THEME.radius.control,
                            color: "#92400e",
                            fontSize: 14,
                            fontWeight: 800,
                            lineHeight: 1.5,
                        }}
                    >
                        You have unsaved changes. Save before moving to another settings section.
                    </div>
                ) : null}

                {loading ? (
                    <LoadingCard>Loading company settings...</LoadingCard>
                ) : role && !["owner", "admin"].includes(role) ? (
                    <LoadingCard>Access denied.</LoadingCard>
                ) : (
                    <div className="mr-company-form-stack">
                        <SectionCard
                            title="Plan & Subscription"
                            description="See your current plan, included limits, and upgrade options in one place."
                        >
                            <div
                                style={{
                                    display: "grid",
                                    gap: 16,
                                }}
                            >
                                <div
                                    style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "flex-start",
                                        gap: 16,
                                        flexWrap: "wrap",
                                    }}
                                >
                                    <div>
                                        <div
                                            style={{
                                                display: "inline-flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                minHeight: 28,
                                                padding: "0 10px",
                                                borderRadius: MR_THEME.radius.pill,
                                                background: MR_THEME.colors.primarySoft,
                                                color: MR_THEME.colors.primary,
                                                fontSize: 12,
                                                fontWeight: 900,
                                                marginBottom: 10,
                                            }}
                                        >
                                            Current plan
                                        </div>

                                        <div
                                            style={{
                                                fontSize: 30,
                                                fontWeight: 900,
                                                color: MR_THEME.colors.textPrimary,
                                                letterSpacing: "-0.03em",
                                                lineHeight: 1.1,
                                            }}
                                        >
                                            {currentPlan.name}
                                        </div>

                                        <div
                                            style={{
                                                marginTop: 8,
                                                fontSize: 14,
                                                color: MR_THEME.colors.textSecondary,
                                                lineHeight: 1.5,
                                                maxWidth: 680,
                                                fontWeight: 600,
                                            }}
                                        >
                                            Your plan defines what your company can use today and what can be unlocked as your team grows.
                                        </div>
                                        <div
                                            style={{
                                                marginTop: 12,
                                                display: "flex",
                                                flexWrap: "wrap",
                                                gap: 8,
                                                alignItems: "center",
                                            }}
                                        >
                                            <span
                                                style={{
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    justifyContent: "center",
                                                    minHeight: 28,
                                                    padding: "0 10px",
                                                    borderRadius: MR_THEME.radius.pill,
                                                    background: isTrialExpired ? "#fee2e2" : "#dcfce7",
                                                    color: isTrialExpired ? "#991b1b" : "#166534",
                                                    fontSize: 12,
                                                    fontWeight: 900,
                                                }}
                                            >
                                                {getSubscriptionStatusLabel(subscriptionInfo?.subscription_status)}
                                            </span>

                                            {isTrialPlan ? (
                                                <span
                                                    style={{
                                                        fontSize: 13,
                                                        fontWeight: 800,
                                                        color: isTrialExpired ? "#991b1b" : MR_THEME.colors.textSecondary,
                                                    }}
                                                >
                                                    {isTrialExpired
                                                        ? `Trial ended ${formatPlanDate(subscriptionInfo?.trial_ends_at ?? null)}`
                                                        : `Trial ends ${formatPlanDate(subscriptionInfo?.trial_ends_at ?? null)}${trialDaysRemaining !== null ? ` · ${trialDaysRemaining} days remaining` : ""
                                                        }`}
                                                </span>
                                            ) : subscriptionInfo?.subscription_started_at ? (
                                                <span
                                                    style={{
                                                        fontSize: 13,
                                                        fontWeight: 800,
                                                        color: MR_THEME.colors.textSecondary,
                                                    }}
                                                >
                                                    Started {formatPlanDate(subscriptionInfo.subscription_started_at)}
                                                </span>
                                            ) : null}
                                        </div>
                                        {isTrialExpired ? (
                                            <div
                                                style={{
                                                    marginTop: 14,
                                                    border: "1px solid #fecaca",
                                                    background: "#fef2f2",
                                                    borderRadius: MR_THEME.radius.card,
                                                    padding: 14,
                                                    color: "#991b1b",
                                                    display: "grid",
                                                    gap: 6,
                                                }}
                                            >
                                                <div
                                                    style={{
                                                        fontSize: 14,
                                                        fontWeight: 900,
                                                    }}
                                                >
                                                    Your Starter Trial has ended.
                                                </div>

                                                <div
                                                    style={{
                                                        fontSize: 13,
                                                        lineHeight: 1.5,
                                                        fontWeight: 600,
                                                    }}
                                                >
                                                    You can still access your company information, but your account should be upgraded to continue using ManosRemotas with a paid plan.
                                                </div>
                                            </div>
                                        ) : null}
                                    </div>

                                    <a
                                        href="mailto:info@manosremotas.com?subject=ManosRemotas%20plan%20upgrade%20request"
                                        style={{
                                            display: "inline-flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            minHeight: 42,
                                            padding: "0 16px",
                                            borderRadius: MR_THEME.radius.control,
                                            background: MR_THEME.colors.primary,
                                            color: "#ffffff",
                                            fontSize: 13,
                                            fontWeight: 900,
                                            textDecoration: "none",
                                            whiteSpace: "nowrap",
                                            boxShadow: "0 8px 18px rgba(37, 99, 235, 0.18)",
                                        }}
                                    >
                                        Request upgrade
                                    </a>
                                </div>

                                <div
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                                        gap: 12,
                                    }}
                                >
                                    {[
                                        ["Users included", currentPlan.usersIncluded],
                                        ["Photos per Work Order", currentPlan.maxPhotosPerWorkOrder],
                                        ["Storage included", `${currentPlan.storageGb} GB`],
                                        ["Monthly price", `$${currentPlan.monthlyPrice} USD`],
                                    ].map(([label, value]) => (
                                        <div
                                            key={label}
                                            style={{
                                                border: `1px solid ${MR_THEME.colors.border}`,
                                                borderRadius: MR_THEME.radius.card,
                                                background: MR_THEME.colors.cardBgSoft,
                                                padding: 14,
                                            }}
                                        >
                                            <div
                                                style={{
                                                    fontSize: 12,
                                                    fontWeight: 900,
                                                    letterSpacing: "0.05em",
                                                    textTransform: "uppercase",
                                                    color: MR_THEME.colors.textSecondary,
                                                    marginBottom: 8,
                                                }}
                                            >
                                                {label}
                                            </div>

                                            <div
                                                style={{
                                                    fontSize: 20,
                                                    fontWeight: 900,
                                                    color: MR_THEME.colors.textPrimary,
                                                }}
                                            >
                                                {value}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <div
                                    style={{
                                        borderTop: `1px solid ${MR_THEME.colors.border}`,
                                        paddingTop: 14,
                                        display: "grid",
                                        gap: 14,
                                    }}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setShowPlanComparison((current) => !current)}
                                        style={{
                                            justifySelf: "start",
                                            display: "inline-flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            minHeight: 42,
                                            padding: "0 14px",
                                            borderRadius: MR_THEME.radius.control,
                                            border: `1px solid ${showPlanComparison ? MR_THEME.colors.primary : MR_THEME.colors.borderStrong
                                                }`,
                                            background: showPlanComparison
                                                ? "linear-gradient(180deg, #eff6ff 0%, #dbeafe 100%)"
                                                : "linear-gradient(180deg, #f8fbff 0%, #eef4ff 100%)",
                                            color: showPlanComparison
                                                ? MR_THEME.colors.primary
                                                : MR_THEME.colors.textPrimary,
                                            fontSize: 13,
                                            fontWeight: 900,
                                            cursor: "pointer",
                                            boxShadow: showPlanComparison
                                                ? "0 8px 20px rgba(37, 99, 235, 0.12)"
                                                : "0 4px 14px rgba(37, 99, 235, 0.08)",
                                            transition: "all 160ms ease",
                                        }}
                                    >
                                        {showPlanComparison ? "Hide plan comparison ▲" : "View plan comparison ▼"}
                                    </button>

                                    {showPlanComparison ? (
                                        <div
                                            style={{
                                                display: "grid",
                                                gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                                                gap: 12,
                                            }}
                                        >
                                            {[
                                                {
                                                    key: "starter",
                                                    name: "Starter Trial",
                                                    price: "$0 USD / month",
                                                    summary: "Test the basic workflow before choosing a paid plan.",
                                                    features: [
                                                        "Work Orders",
                                                        "Customers",
                                                        "My Day",
                                                        "Team basics",
                                                        "Invoicing during trial",
                                                        "3 photos per Work Order",
                                                        "1 GB storage included",
                                                    ],
                                                },
                                                {
                                                    key: "pro",
                                                    name: "Pro",
                                                    price: "$49 USD / month",
                                                    summary: "Run daily field operations with service pricing, invoices, and more evidence.",
                                                    features: [
                                                        "Everything in Starter",
                                                        "Service Catalog",
                                                        "CSV service import",
                                                        "Reusable service pricing",
                                                        "6 photos per Work Order",
                                                        "5 GB storage included",
                                                    ],
                                                },
                                                {
                                                    key: "business",
                                                    name: "Business",
                                                    price: "$129 USD / month",
                                                    summary: "Add professional reports, payroll visibility, and stronger operational control.",
                                                    features: [
                                                        "Everything in Pro",
                                                        "Professional Work Reports™",
                                                        "PDF work completion reports",
                                                        "Payroll visibility",
                                                        "20 photos per Work Order",
                                                        "15 GB storage included",
                                                        "Advanced operational reporting",
                                                    ],
                                                },
                                            ].map((plan) => {
                                                const isCurrent = plan.key === currentPlan.key;

                                                return (
                                                    <article
                                                        key={plan.key}
                                                        style={{
                                                            border: isCurrent
                                                                ? `1px solid ${MR_THEME.colors.primary}`
                                                                : `1px solid ${MR_THEME.colors.border}`,
                                                            borderRadius: MR_THEME.radius.card,
                                                            background: isCurrent
                                                                ? "linear-gradient(180deg, #eff6ff 0%, #ffffff 100%)"
                                                                : MR_THEME.colors.cardBg,
                                                            padding: 14,
                                                            boxShadow: isCurrent
                                                                ? "0 10px 24px rgba(37, 99, 235, 0.12)"
                                                                : MR_THEME.shadows.cardSoft,
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                display: "flex",
                                                                justifyContent: "space-between",
                                                                alignItems: "flex-start",
                                                                gap: 10,
                                                                marginBottom: 8,
                                                            }}
                                                        >
                                                            <div>
                                                                <div
                                                                    style={{
                                                                        fontSize: 17,
                                                                        fontWeight: 900,
                                                                        color: MR_THEME.colors.textPrimary,
                                                                        letterSpacing: "-0.02em",
                                                                    }}
                                                                >
                                                                    {plan.name}
                                                                </div>

                                                                <div
                                                                    style={{
                                                                        marginTop: 4,
                                                                        fontSize: 13,
                                                                        fontWeight: 900,
                                                                        color: MR_THEME.colors.primary,
                                                                    }}
                                                                >
                                                                    {plan.price}
                                                                </div>
                                                            </div>

                                                            {isCurrent ? (
                                                                <span
                                                                    style={{
                                                                        display: "inline-flex",
                                                                        alignItems: "center",
                                                                        justifyContent: "center",
                                                                        minHeight: 26,
                                                                        padding: "0 9px",
                                                                        borderRadius: MR_THEME.radius.pill,
                                                                        background: MR_THEME.colors.primary,
                                                                        color: "#ffffff",
                                                                        fontSize: 11,
                                                                        fontWeight: 900,
                                                                        whiteSpace: "nowrap",
                                                                    }}
                                                                >
                                                                    Current
                                                                </span>
                                                            ) : null}
                                                        </div>

                                                        <div
                                                            style={{
                                                                fontSize: 13,
                                                                lineHeight: 1.45,
                                                                color: MR_THEME.colors.textSecondary,
                                                                fontWeight: 500,
                                                                marginBottom: 12,
                                                            }}
                                                        >
                                                            {plan.summary}
                                                        </div>

                                                        <ul
                                                            style={{
                                                                margin: 0,
                                                                padding: 0,
                                                                listStyle: "none",
                                                                display: "grid",
                                                                gap: 7,
                                                            }}
                                                        >
                                                            {plan.features.map((feature) => (
                                                                <li
                                                                    key={feature}
                                                                    style={{
                                                                        display: "flex",
                                                                        gap: 8,
                                                                        alignItems: "flex-start",
                                                                        color: MR_THEME.colors.textSecondary,
                                                                        fontSize: 13,
                                                                        lineHeight: 1.4,
                                                                    }}
                                                                >
                                                                    <span
                                                                        style={{
                                                                            color: MR_THEME.colors.success,
                                                                            fontWeight: 900,
                                                                        }}
                                                                    >
                                                                        ✓
                                                                    </span>
                                                                    <span>{feature}</span>
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    </article>
                                                );
                                            })}
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        </SectionCard>
                        <SectionCard
                            title="Company Information"
                            description="Basic business identity and public contact details."
                        >
                            <LogoUploader
                                logoUrl={form.logo_url}
                                uploading={uploadingLogo}
                                onUpload={handleLogoUpload}
                                onRemove={handleRemoveLogo}
                            />

                            <TwoColumnGrid>
                                <Field
                                    label="Company Name"
                                    value={form.company_name}
                                    onChange={(v) => setField("company_name", v)}
                                />
                                <Field
                                    label="Email"
                                    value={form.company_email}
                                    onChange={(v) => setField("company_email", v)}
                                />
                                <Field
                                    label="Phone"
                                    value={form.company_phone}
                                    onChange={(v) => setField("company_phone", v)}
                                />
                                <Field
                                    label="Website"
                                    value={form.company_website}
                                    onChange={(v) => setField("company_website", v)}
                                />
                                <Field
                                    label="Tax Registration Number"
                                    value={form.tax_registration}
                                    onChange={(v) => setField("tax_registration", v)}
                                    helper="For Canada, enter the GST/HST number if registered. For the United States, enter the applicable Tax ID or Sales Tax Permit number if used by your business."
                                />
                            </TwoColumnGrid>
                        </SectionCard>

                        <SectionCard
                            title="Address"
                            description="Company location used for documents, identity, and regional defaults."
                        >
                            <TwoColumnGrid>
                                <Field
                                    label="Address Line 1"
                                    value={form.address_line_1}
                                    onChange={(v) => setField("address_line_1", v)}
                                />
                                <Field
                                    label="Address Line 2"
                                    value={form.address_line_2}
                                    onChange={(v) => setField("address_line_2", v)}
                                />
                                <Field
                                    label="City"
                                    value={form.city}
                                    onChange={(v) => setField("city", v)}
                                />
                                <Field
                                    label="State / Province"
                                    value={form.state_province}
                                    onChange={(v) => setField("state_province", v)}
                                />
                                <Field
                                    label="Postal Code"
                                    value={form.postal_code}
                                    onChange={(v) => setField("postal_code", v)}
                                />
                                <Field
                                    label="Country"
                                    value={form.country_code}
                                    onChange={(v) => setField("country_code", v)}
                                />
                            </TwoColumnGrid>
                        </SectionCard>

                        <SectionCard
                            title="Regional Settings"
                            description="Defaults used for invoices, work orders, and company-level behavior."
                        >
                            <TwoColumnGrid>
                                <SelectField
                                    label="Currency"
                                    helper="Default currency used for invoices."
                                    value={form.currency_code}
                                    onChange={(v) => setField("currency_code", v)}
                                    options={[
                                        { value: "CAD", label: "Canadian Dollar (CAD)" },
                                        { value: "USD", label: "US Dollar (USD)" },
                                        { value: "COP", label: "Colombian Peso (COP)" },
                                    ]}
                                />

                                <SelectField
                                    label="Timezone"
                                    helper="Used for invoices, work orders, and reports."
                                    value={form.timezone}
                                    onChange={(v) => setField("timezone", v)}
                                    options={[
                                        { value: "America/Toronto", label: "Toronto (Canada Eastern Time)" },
                                        { value: "America/New_York", label: "New York (US Eastern Time)" },
                                        { value: "America/Bogota", label: "Bogotá (Colombia Time)" },
                                    ]}
                                />

                                <Field
                                    label="Payment Terms (days)"
                                    type="number"
                                    min={0}
                                    step={1}
                                    value={form.payment_terms_days}
                                    onChange={(v) => setField("payment_terms_days", v)}
                                    helper="Default number of days used to calculate invoice due date."
                                />
                            </TwoColumnGrid>
                        </SectionCard>

                        <div className="mr-company-save-card">
                            <div style={{ minWidth: 240, flex: 1 }}>
                                <div
                                    style={{
                                        fontSize: 12,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.08em",
                                        color: MR_THEME.colors.textSecondary,
                                        fontWeight: 800,
                                        marginBottom: 8,
                                    }}
                                >
                                    Save company settings
                                </div>

                                <div
                                    style={{
                                        fontSize: 20,
                                        fontWeight: 800,
                                        lineHeight: 1.15,
                                        color: MR_THEME.colors.textPrimary,
                                        letterSpacing: "-0.02em",
                                        marginBottom: 8,
                                    }}
                                >
                                    Apply your company defaults
                                </div>

                                <div
                                    style={{
                                        fontSize: 14,
                                        color: MR_THEME.colors.textSecondary,
                                        lineHeight: 1.6,
                                        maxWidth: 720,
                                    }}
                                >
                                    Save your company information, regional defaults, and payment terms before moving to Billing, Taxes, or Preferences.
                                </div>
                            </div>

                            <div className="mr-company-save-actions">
                                <div
                                    style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        padding: "8px 12px",
                                        borderRadius: 999,
                                        border: `1px solid ${MR_THEME.colors.border}`,
                                        background: MR_THEME.colors.cardBgSoft,
                                        color: MR_THEME.colors.textSecondary,
                                        fontSize: 13,
                                        fontWeight: 800,
                                        whiteSpace: "nowrap",
                                    }}
                                >
                                    Company defaults
                                </div>

                                <button
                                    type="button"
                                    onClick={handleSave}
                                    disabled={saving}
                                    style={{
                                        height: 44,
                                        padding: "0 18px",
                                        borderRadius: MR_THEME.radius.control,
                                        border: `1px solid ${saving ? MR_THEME.colors.border : MR_THEME.colors.primary}`,
                                        background: saving ? MR_THEME.colors.cardBgSoft : MR_THEME.colors.primary,
                                        color: saving ? MR_THEME.colors.textSecondary : "#ffffff",
                                        cursor: saving ? "not-allowed" : "pointer",
                                        fontWeight: 800,
                                        fontSize: 14,
                                        boxShadow: saving ? "none" : MR_THEME.shadows.cardSoft,
                                    }}
                                >
                                    {saving ? "Saving..." : "Save Changes"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}

function AlertMessage({
    tone,
    children,
}: {
    tone: "error" | "success";
    children: React.ReactNode;
}) {
    const isError = tone === "error";

    return (
        <div
            style={{
                marginBottom: 18,
                padding: "12px 14px",
                border: `1px solid ${isError ? "#fecaca" : "#bbf7d0"}`,
                background: isError ? "#fff5f5" : "#f0fdf4",
                borderRadius: MR_THEME.radius.control,
                color: isError ? "#991b1b" : "#166534",
                fontSize: 14,
            }}
        >
            {children}
        </div>
    );
}

function LoadingCard({ children }: { children: React.ReactNode }) {
    return (
        <div
            style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.card,
                background: MR_THEME.colors.cardBg,
                padding: 20,
                color: MR_THEME.colors.textSecondary,
                boxShadow: MR_THEME.shadows.cardSoft,
            }}
        >
            {children}
        </div>
    );
}

function SectionCard({
    title,
    description,
    children,
}: {
    title: string;
    description?: string;
    children: React.ReactNode;
}) {
    return (
        <section
            style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.card,
                background: MR_THEME.colors.cardBg,
                padding: 22,
                boxShadow: MR_THEME.shadows.cardSoft,
            }}
        >
            <div style={{ marginBottom: 18 }}>
                <div
                    style={{
                        fontSize: 22,
                        fontWeight: 800,
                        color: MR_THEME.colors.textPrimary,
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
                            color: MR_THEME.colors.textSecondary,
                            lineHeight: 1.55,
                        }}
                    >
                        {description}
                    </div>
                ) : null}
            </div>

            {children}
        </section>
    );
}

function TwoColumnGrid({ children }: { children: React.ReactNode }) {
    return <div className="mr-company-field-grid">{children}</div>;
}

function LogoUploader({
    logoUrl,
    uploading,
    onUpload,
    onRemove,
}: {
    logoUrl: string;
    uploading: boolean;
    onUpload: (file: File | null) => void;
    onRemove: () => void;
}) {
    return (
        <div
            style={{
                display: "grid",
                gridTemplateColumns: "96px minmax(0, 1fr)",
                gap: 16,
                alignItems: "center",
                padding: 14,
                marginBottom: 18,
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.control,
                background: MR_THEME.colors.cardBgSoft,
            }}
        >
            <div
                style={{
                    width: 96,
                    height: 72,
                    borderRadius: MR_THEME.radius.control,
                    border: `1px solid ${MR_THEME.colors.borderStrong}`,
                    background: "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                }}
            >
                {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={logoUrl}
                        alt="Company logo"
                        style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "contain",
                        }}
                    />
                ) : (
                    <span
                        style={{
                            fontSize: 12,
                            color: MR_THEME.colors.textSecondary,
                            fontWeight: 800,
                            textTransform: "uppercase",
                            letterSpacing: "0.06em",
                        }}
                    >
                        Logo
                    </span>
                )}
            </div>

            <div style={{ minWidth: 0 }}>
                <div
                    style={{
                        fontSize: 13,
                        fontWeight: 800,
                        color: MR_THEME.colors.textPrimary,
                        marginBottom: 4,
                    }}
                >
                    Company logo
                </div>

                <div
                    style={{
                        fontSize: 12,
                        color: MR_THEME.colors.textSecondary,
                        lineHeight: 1.45,
                        marginBottom: 10,
                    }}
                >
                    Used on invoice HTML, PDF, and customer-facing documents.
                </div>

                <div
                    style={{
                        display: "flex",
                        gap: 10,
                        flexWrap: "wrap",
                        alignItems: "center",
                    }}
                >
                    <label
                        style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            minHeight: 40,
                            padding: "0 14px",
                            borderRadius: MR_THEME.radius.control,
                            border: `1px solid ${MR_THEME.colors.primary}`,
                            background: uploading ? MR_THEME.colors.cardBgSoft : MR_THEME.colors.primary,
                            color: uploading ? MR_THEME.colors.textSecondary : "#ffffff",
                            cursor: uploading ? "not-allowed" : "pointer",
                            fontWeight: 800,
                            fontSize: 13,
                        }}
                    >
                        {uploading ? "Uploading..." : logoUrl ? "Replace logo" : "Upload logo"}
                        <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={uploading}
                            onChange={(event) => {
                                const file = event.target.files?.[0] ?? null;
                                onUpload(file);
                                event.currentTarget.value = "";
                            }}
                            style={{ display: "none" }}
                        />
                    </label>

                    {logoUrl ? (
                        <button
                            type="button"
                            onClick={onRemove}
                            disabled={uploading}
                            style={{
                                minHeight: 40,
                                padding: "0 14px",
                                borderRadius: MR_THEME.radius.control,
                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                background: "#ffffff",
                                color: MR_THEME.colors.textPrimary,
                                cursor: uploading ? "not-allowed" : "pointer",
                                fontWeight: 800,
                                fontSize: 13,
                            }}
                        >
                            Remove
                        </button>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

function Field({
    label,
    value,
    onChange,
    helper,
    type = "text",
    min,
    step,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    helper?: string;
    type?: string;
    min?: number;
    step?: number;
}) {
    return (
        <label style={{ display: "grid", gap: 8, minWidth: 0 }}>
            <span
                style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: MR_THEME.colors.textSecondary,
                }}
            >
                {label}
            </span>

            <input
                type={type}
                min={min}
                step={step}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                style={{
                    width: "100%",
                    minWidth: 0,
                    height: 44,
                    borderRadius: MR_THEME.radius.control,
                    border: `1px solid ${MR_THEME.colors.borderStrong}`,
                    padding: "0 14px",
                    outline: "none",
                    background: MR_THEME.colors.cardBg,
                    fontSize: 14,
                    color: MR_THEME.colors.textPrimary,
                    boxSizing: "border-box",
                }}
            />

            {helper ? (
                <span
                    style={{
                        fontSize: 12,
                        color: MR_THEME.colors.textSecondary,
                        lineHeight: 1.45,
                    }}
                >
                    {helper}
                </span>
            ) : null}
        </label>
    );
}

function SelectField({
    label,
    value,
    onChange,
    helper,
    options,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    helper?: string;
    options: { value: string; label: string }[];
}) {
    return (
        <label style={{ display: "grid", gap: 8, minWidth: 0 }}>
            <span
                style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: MR_THEME.colors.textSecondary,
                }}
            >
                {label}
            </span>

            <select
                value={value}
                onChange={(e) => onChange(e.target.value)}
                style={{
                    width: "100%",
                    minWidth: 0,
                    height: 44,
                    borderRadius: MR_THEME.radius.control,
                    border: `1px solid ${MR_THEME.colors.borderStrong}`,
                    padding: "0 14px",
                    outline: "none",
                    background: MR_THEME.colors.cardBg,
                    fontSize: 14,
                    color: MR_THEME.colors.textPrimary,
                    boxSizing: "border-box",
                }}
            >
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>

            {helper ? (
                <span
                    style={{
                        fontSize: 12,
                        color: MR_THEME.colors.textSecondary,
                        lineHeight: 1.45,
                    }}
                >
                    {helper}
                </span>
            ) : null}
        </label>
    );
}
