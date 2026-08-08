"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useActiveCompany } from "../../../../hooks/useActiveCompany";
import { useAuthState } from "../../../../hooks/useAuthState";
import { MR_THEME } from "../../../../lib/theme";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import PageFeedback from "@/components/ui/PageFeedback";
import {
  convertEstimateToWorkOrder,
  fetchEstimateById,
  deleteEstimateItem,
  fetchLatestEstimateCustomerResponse,
  insertEstimateItem,
  recalculateEstimateTotals,
  updateEstimateItem,
  updateEstimateStatus,
  type EstimateCustomerResponseRow,
  type EstimatePriority,
  type EstimateWorkOrderConversionResult,
  type EstimateRow,
  type EstimateStatus,
} from "../../../../lib/supabase/estimates";
import { supabase } from "../../../../lib/supabaseClient";
import { buildEstimatePdfFileName } from "../../../../lib/estimateFileNames";
import {
  fetchServiceCatalogItems,
  type ServiceCatalogItem,
} from "../../../../lib/supabase/serviceCatalog";

const ESTIMATE_ACCESS_ROLES = ["owner", "admin", "office_staff", "viewer"];
const ESTIMATE_WRITE_ROLES = ["owner", "admin", "office_staff"];

function formatDateTime(value: string | null) {
  if (!value) return "—";

  try {
    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return "—";
  }
}

function formatDate(value: string | null) {
  if (!value) return "—";

  try {
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

    const date = dateOnlyMatch
      ? new Date(
          Number(dateOnlyMatch[1]),
          Number(dateOnlyMatch[2]) - 1,
          Number(dateOnlyMatch[3]),
        )
      : new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "short",
      day: "2-digit",
    }).format(date);
  } catch {
    return "—";
  }
}

function formatMoney(value: number | null | undefined) {
  const amount = typeof value === "number" && Number.isFinite(value) ? value : 0;

  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
  }).format(amount);
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").toUpperCase();
}

function priorityLabel(priority: EstimatePriority | string) {
  return priority.toUpperCase();
}

function parseMoneyInput(value: string) {
  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeNumberInput(value: string, options?: { max?: number }) {
  const trimmed = value.trim();

  if (!trimmed) return "";

  const cleaned = trimmed.replace(/[^0-9.]/g, "");
  const firstDotIndex = cleaned.indexOf(".");
  const normalizedDots =
    firstDotIndex === -1
      ? cleaned
      : cleaned.slice(0, firstDotIndex + 1) +
        cleaned.slice(firstDotIndex + 1).replaceAll(".", "");

  const [wholeRaw, decimalRaw] = normalizedDots.split(".");
  const whole = wholeRaw.replace(/^0+(?=\d)/, "") || "0";
  const normalized =
    decimalRaw !== undefined ? `${whole}.${decimalRaw}` : whole;

  const parsed = Number(normalized);

  if (!Number.isFinite(parsed)) return "0";

  if (typeof options?.max === "number" && parsed > options.max) {
    return String(options.max);
  }

  return normalized;
}

type EstimateApproverMember = {
  user_id: string;
  full_name: string | null;
  role: string;
};

function estimateRoleLabel(role: string) {
  if (role === "owner") return "Owner";
  if (role === "admin") return "Admin";
  if (role === "office_staff") return "Office staff";
  if (role === "viewer") return "Viewer";
  return role.replaceAll("_", " ");
}

export default function EstimateDetailPage() {
  const router = useRouter();
  const params = useParams();

  const estimateId =
    typeof params?.estimateId === "string"
      ? params.estimateId
      : Array.isArray(params?.estimateId)
        ? params.estimateId[0]
        : "";

  const { user, authLoading } = useAuthState();
  const { companyId, companyName, myRole, isLoadingCompany } = useActiveCompany();

  const [estimate, setEstimate] = useState<EstimateRow | null>(null);
  const [customerResponse, setCustomerResponse] =
    useState<EstimateCustomerResponseRow | null>(null);
  const [approvedByMember, setApprovedByMember] =
    useState<EstimateApproverMember | null>(null);
  const [loading, setLoading] = useState(false);
  const [pageError, setPageError] = useState("");
  const [pageSuccess, setPageSuccess] = useState("");
  const [savingStatus, setSavingStatus] = useState<EstimateStatus | null>(null);
  const [sendingEstimate, setSendingEstimate] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [creatingWorkOrder, setCreatingWorkOrder] = useState(false);
  const [isCompactDesktop, setIsCompactDesktop] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  const [newItemDescription, setNewItemDescription] = useState("");
  const [newItemQuantity, setNewItemQuantity] = useState("1");
  const [newItemUnit, setNewItemUnit] = useState("each");
  const [newItemUnitPrice, setNewItemUnitPrice] = useState("0");
  const [newItemTaxRate, setNewItemTaxRate] = useState("0");
  const [defaultTaxRatePercent, setDefaultTaxRatePercent] = useState("0");
  const [newItemNotes, setNewItemNotes] = useState("");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  const [pendingDeleteItemId, setPendingDeleteItemId] = useState<string | null>(null);
  const [pendingDeleteItemDescription, setPendingDeleteItemDescription] =
    useState("");
  const [catalogItems, setCatalogItems] = useState<ServiceCatalogItem[]>([]);
  const [showCatalogSuggestions, setShowCatalogSuggestions] = useState(false);
  const catalogWrapperRef = useRef<HTMLDivElement | null>(null);
  const itemFormRef = useRef<HTMLElement | null>(null);
  const itemDescriptionInputRef = useRef<HTMLInputElement | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");

  const canAccessEstimates = useMemo(() => {
    return !!myRole && ESTIMATE_ACCESS_ROLES.includes(myRole);
  }, [myRole]);

  const canUpdateEstimates = useMemo(() => {
    return !!myRole && ESTIMATE_WRITE_ROLES.includes(myRole);
  }, [myRole]);

  const estimateItems = useMemo(() => {
    return [...(estimate?.estimate_items || [])].sort(
      (a, b) => (a.item_order || 0) - (b.item_order || 0),
    );
  }, [estimate?.estimate_items]);

  const isConvertedToWorkOrder = estimate?.status === "converted_to_work_order";

  const canMarkSent = estimate?.status === "draft";
  const canEmailEstimate =
    estimate?.status === "draft" ||
    estimate?.status === "sent" ||
    estimate?.status === "changes_requested";
  const canApproveOrReject = estimate?.status === "sent";
  const canEditItems =
    estimate?.status === "draft" ||
    estimate?.status === "changes_requested";
  const canConvertToWorkOrder =
    estimate?.status === "approved" && !estimate.converted_work_order_id;

  const nextItemOrder = estimateItems.length + 1;

  const catalogSuggestions = useMemo(() => {
    const query = newItemDescription.trim().toLowerCase();

    if (!query) return [];

    return catalogItems
      .filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          (item.description || "").toLowerCase().includes(query),
      )
      .slice(0, 6);
  }, [catalogItems, newItemDescription]);

  const loadEstimate = useCallback(async () => {
    if (!estimateId) return;

    setLoading(true);
    setPageError("");
    setPageSuccess("");

    try {
      const [
        estimateResult,
        customerResponseResult,
      ] = await Promise.all([
        fetchEstimateById(estimateId),
        fetchLatestEstimateCustomerResponse(estimateId),
      ]);

      if (estimateResult.error) {
        throw estimateResult.error;
      }

      if (customerResponseResult.error) {
        throw customerResponseResult.error;
      }

      const typedEstimate =
        estimateResult.data as unknown as EstimateRow;

      const typedCustomerResponse =
        (customerResponseResult.data ||
          null) as EstimateCustomerResponseRow | null;

      setEstimate(typedEstimate);
      setCustomerResponse(typedCustomerResponse);
      setRejectionReason(typedEstimate.rejection_reason || "");

      if (typedEstimate.approved_by && companyId) {
        const { data: approver, error: approverError } = await supabase
          .from("company_members")
          .select("user_id, full_name, role")
          .eq("company_id", companyId)
          .eq("user_id", typedEstimate.approved_by)
          .maybeSingle();

        if (approverError) {
          console.warn(
            "Could not resolve Estimate approver:",
            approverError,
          );
          setApprovedByMember(null);
        } else {
          setApprovedByMember(
            (approver as EstimateApproverMember | null) || null,
          );
        }
      } else {
        setApprovedByMember(null);
      }
    } catch (error: any) {
      console.error("Error loading estimate:", error);
      setPageSuccess("");
      setPageError(error.message || "Error loading estimate");
      setEstimate(null);
      setCustomerResponse(null);
      setApprovedByMember(null);
    } finally {
      setLoading(false);
    }
  }, [estimateId, companyId]);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      router.replace("/auth");
      return;
    }

    if (isLoadingCompany) return;

    if (!canAccessEstimates) {
      router.replace("/work-orders");
      return;
    }
  }, [authLoading, user, isLoadingCompany, canAccessEstimates, router]);

  useEffect(() => {
    if (!estimateId) return;
    if (!canAccessEstimates) return;

    queueMicrotask(() => {
      void loadEstimate();
    });
  }, [estimateId, canAccessEstimates, loadEstimate]);

  useEffect(() => {
    const checkViewport = () => {
      setIsCompactDesktop(window.innerWidth >= 900);
      setIsMobile(window.innerWidth < 768);
    };

    checkViewport();
    window.addEventListener("resize", checkViewport);

    return () => {
      window.removeEventListener("resize", checkViewport);
    };
  }, []);

  useEffect(() => {
    if (!companyId) {
      setDefaultTaxRatePercent("0");
      return;
    }

    let cancelled = false;
    const activeCompanyId = companyId;

    async function loadDefaultTaxRate() {
      try {
        const { data: taxProfile, error: taxProfileError } = await supabase
          .from("tax_profiles")
          .select("rate")
          .eq("company_id", activeCompanyId)
          .eq("is_default", true)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (taxProfileError) throw taxProfileError;

        let percent = 0;

        if (taxProfile) {
          const rawRate = Number(taxProfile.rate ?? 0);

          if (Number.isFinite(rawRate) && rawRate >= 0) {
            percent = rawRate <= 1 ? rawRate * 100 : rawRate;
          }
        } else {
          const { data: company, error: companyError } = await supabase
            .from("companies")
            .select("tax_rate_default")
            .eq("company_id", activeCompanyId)
            .maybeSingle();

          if (companyError) throw companyError;

          const rawRate = Number(company?.tax_rate_default ?? 0);

          if (Number.isFinite(rawRate) && rawRate >= 0) {
            percent = rawRate <= 1 ? rawRate * 100 : rawRate;
          }
        }

        percent = Math.min(Math.max(percent, 0), 100);
        const formatted = String(Number(percent.toFixed(4)));

        if (!cancelled) {
          setDefaultTaxRatePercent(formatted);

          if (!editingItemId) {
            setNewItemTaxRate(formatted);
          }
        }
      } catch (error) {
        console.error("Error loading default tax rate:", error);

        if (!cancelled) {
          setDefaultTaxRatePercent("0");
        }
      }
    }

    void loadDefaultTaxRate();

    return () => {
      cancelled = true;
    };
  }, [companyId, editingItemId]);

  useEffect(() => {
    if (!companyId) {
      setCatalogItems([]);
      return;
    }

    let cancelled = false;
    const activeCompanyId = companyId;

    async function loadServiceCatalog() {
      try {
        const items = await fetchServiceCatalogItems(activeCompanyId);

        if (!cancelled) {
          setCatalogItems(items.filter((item) => item.active));
        }
      } catch (error) {
        console.error("Error loading service catalog:", error);

        if (!cancelled) {
          setCatalogItems([]);
        }
      }
    }

    void loadServiceCatalog();

    return () => {
      cancelled = true;
    };
  }, [companyId]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        catalogWrapperRef.current &&
        !catalogWrapperRef.current.contains(event.target as Node)
      ) {
        setShowCatalogSuggestions(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  async function handleDownloadPdf() {
    if (!estimate) return;

    setDownloadingPdf(true);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        throw new Error(
          "Your session could not be verified. Sign in again and retry.",
        );
      }

      const response = await fetch(
        `/api/estimates/${encodeURIComponent(estimate.estimate_id)}/pdf`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          cache: "no-store",
        },
      );

      if (!response.ok) {
        const message = await response.text();

        throw new Error(
          message || "The Estimate PDF could not be generated.",
        );
      }

      const pdfBlob = await response.blob();
      const objectUrl = URL.createObjectURL(pdfBlob);
      const fileName = buildEstimatePdfFileName({
        estimateNumber:
          estimate.estimate_number || estimate.title || "Estimate",
        customerName:
          estimate.customer_name || estimate.customers?.name || null,
      });

      const downloadLink = document.createElement("a");
      downloadLink.href = objectUrl;
      downloadLink.download = fileName;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();

      window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 1000);
    } catch (error: any) {
      console.error("Error downloading Estimate PDF:", error);
      setPageSuccess("");
      setPageError(error.message || "Error downloading Estimate PDF");
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function handleSendEstimate() {
    if (!estimate) return;

    if (!canEmailEstimate) {
      setPageSuccess("");
      setPageError("Only Draft, Sent, or Changes Requested Estimates can be emailed.");
      return;
    }

    setSendingEstimate(true);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        throw new Error(
          "Your session could not be verified. Sign in again and retry.",
        );
      }

      const response = await fetch(
        `/api/estimates/${encodeURIComponent(estimate.estimate_id)}/send`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        },
      );

      const result = await response.json().catch(() => null);

      if (!response.ok || !result?.ok) {
        throw new Error(
          result?.error || "The Estimate email could not be sent.",
        );
      }

      await loadEstimate();

      setPageError("");
      setPageSuccess(result.message || "Estimate sent successfully");
    } catch (error: any) {
      console.error("Error sending Estimate:", error);
      setPageSuccess("");
      setPageError(error.message || "Error sending Estimate");
    } finally {
      setSendingEstimate(false);
    }
  }

  async function handleStatusUpdate(status: EstimateStatus) {
    if (!estimate) return;

    if (status === "sent" && estimate.status !== "draft") {
      setPageSuccess("");
      setPageError("Only draft estimates can be marked as sent.");
      return;
    }

    if (
      (status === "approved" || status === "rejected") &&
      estimate.status !== "sent"
    ) {
      setPageSuccess("");
      setPageError("Only sent estimates can be approved or rejected.");
      return;
    }

    if (status === "rejected" && !rejectionReason.trim()) {
      setPageSuccess("");
      setPageError("Add a rejection reason before rejecting the estimate.");
      return;
    }

    setSavingStatus(status);

    try {
      const { data, error } = await updateEstimateStatus(
        estimate.estimate_id,
        status,
        {
          sent_by: user?.id || null,
          approved_by: user?.id || null,
          rejected_by: user?.id || null,
          rejection_reason: status === "rejected" ? rejectionReason.trim() : null,
        },
      );

      if (error) throw error;

      setEstimate(data as unknown as EstimateRow);
    } catch (error: any) {
      console.error("Error updating estimate status:", error);
      setPageSuccess("");
      setPageError(error.message || "Error updating estimate status");
    } finally {
      setSavingStatus(null);
    }
  }

  function resetItemForm() {
    setEditingItemId(null);
    setNewItemDescription("");
    setShowCatalogSuggestions(false);
    setNewItemQuantity("1");
    setNewItemUnit("each");
    setNewItemUnitPrice("0");
    setNewItemTaxRate(defaultTaxRatePercent);
    setNewItemNotes("");
  }

  function handleStartEditItem(item: (typeof estimateItems)[number]) {
    setEditingItemId(item.estimate_item_id);
    setNewItemDescription(item.description);
    setNewItemQuantity(String(item.quantity));
    setNewItemUnit(item.unit || "each");
    setNewItemUnitPrice(String(item.unit_price));
    setNewItemTaxRate(String(item.tax_rate));
    setNewItemNotes(item.notes || "");
    setShowCatalogSuggestions(false);

    window.requestAnimationFrame(() => {
      itemFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });

      window.setTimeout(() => {
        itemDescriptionInputRef.current?.focus();
      }, 350);
    });
  }

  function handleDeleteItem(
    item: (typeof estimateItems)[number],
  ) {
    if (!estimate || !canEditItems) return;

    setPendingDeleteItemId(item.estimate_item_id);
    setPendingDeleteItemDescription(item.description);
  }

  async function handleConfirmDeleteItem() {
    if (!estimate || !pendingDeleteItemId || !canEditItems) return;

    const itemId = pendingDeleteItemId;

    setDeletingItemId(itemId);

    try {
      const { error } = await deleteEstimateItem(itemId);

      if (error) throw error;

      const { error: recalcError } =
        await recalculateEstimateTotals(estimate.estimate_id);

      if (recalcError) throw recalcError;

      if (editingItemId === itemId) {
        resetItemForm();
      }

      setPendingDeleteItemId(null);
      setPendingDeleteItemDescription("");

      await loadEstimate();
    } catch (error: any) {
      console.error("Error deleting estimate item:", error);
      setPageSuccess("");
      setPageError(error.message || "Error deleting estimate item");
    } finally {
      setDeletingItemId(null);
    }
  }

  async function handleAddItem() {
    if (!estimate) return;

    if (
      estimate.status !== "draft" &&
      estimate.status !== "changes_requested"
    ) {
      setPageSuccess("");
      setPageError("Items can only be edited while the Estimate is in Draft or Changes Requested status.");
      return;
    }

    if (!newItemDescription.trim()) {
      setPageSuccess("");
      setPageError("Item description is required");
      return;
    }

    setSavingItem(true);

    try {
      const itemPayload = {
        description: newItemDescription,
        quantity: parseMoneyInput(newItemQuantity),
        unit: newItemUnit || "each",
        unit_price: parseMoneyInput(newItemUnitPrice),
        tax_rate: parseMoneyInput(newItemTaxRate),
        notes: newItemNotes || null,
      };

      const { error } = editingItemId
        ? await updateEstimateItem(
            editingItemId,
            itemPayload,
          )
        : await insertEstimateItem({
            estimate_id: estimate.estimate_id,
            item_order: nextItemOrder,
            ...itemPayload,
          });

      if (error) throw error;

      const { error: recalcError } = await recalculateEstimateTotals(
        estimate.estimate_id,
      );

      if (recalcError) throw recalcError;

      resetItemForm();

      await loadEstimate();
    } catch (error: any) {
      console.error("Error saving estimate item:", error);
      setPageSuccess("");
      setPageError(error.message || "Error saving estimate item");
    } finally {
      setSavingItem(false);
    }
  }

  async function handleCreateWorkOrderFromEstimate() {
    if (!estimate) return;

    if (estimate.converted_work_order_id) {
      router.push(
        `/work-orders/${encodeURIComponent(
          estimate.converted_work_order_id,
        )}`,
      );
      return;
    }

    if (estimate.status !== "approved") {
      setPageSuccess("");
      setPageError("Only approved estimates can be converted to Work Orders.");
      return;
    }

    setCreatingWorkOrder(true);

    try {
      const { data, error } =
        await convertEstimateToWorkOrder(
          estimate.estimate_id,
        );

      if (error) throw error;

      const result =
        data as EstimateWorkOrderConversionResult | null;

      if (!result?.work_order_id) {
        throw new Error(
          "Estimate was converted but no Work Order ID was returned.",
        );
      }

      setEstimate((current) =>
        current
          ? {
              ...current,
              status: "converted_to_work_order",
              converted_work_order_id: result.work_order_id,
              converted_at: result.converted_at,
            }
          : current,
      );

      router.push(
        `/work-orders/${encodeURIComponent(
          result.work_order_id,
        )}`,
      );
    } catch (error: any) {
      console.error(
        "Error creating Work Order from estimate:",
        error,
      );
      setPageSuccess("");
      setPageError(error.message || "Error creating Work Order from estimate");
    } finally {
      setCreatingWorkOrder(false);
    }
  }

  if (authLoading || isLoadingCompany) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: MR_THEME.colors.appBg,
          padding: "24px",
        }}
      >
        <div style={{ color: MR_THEME.colors.textSecondary }}>Loading estimate...</div>
      </main>
    );
  }

  if (!estimate && !loading) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: MR_THEME.colors.appBg,
          padding: "24px",
        }}
      >
        <div
          style={{
            maxWidth: 980,
            margin: "0 auto",
            background: MR_THEME.colors.cardBg,
            border: `1px solid ${MR_THEME.colors.border}`,
            borderRadius: MR_THEME.radius.card,
            padding: 18,
          }}
        >
          <Link href="/estimates" style={{ color: MR_THEME.colors.primary, fontWeight: 850 }}>
            ← Back to estimates
          </Link>
          <h1 style={{ color: MR_THEME.colors.textPrimary }}>Estimate not found</h1>
        </div>
      </main>
    );
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        background: MR_THEME.colors.appBg,
        padding: isCompactDesktop ? "16px 20px 32px" : "24px",
      }}
    >
      <div
        style={{
          maxWidth: 1180,
          margin: "0 auto",
          display: "grid",
          gap: 16,
        }}
      >
        <PageFeedback type="error" message={pageError} />
        <PageFeedback type="success" message={pageSuccess} />
        <section
          style={{
            background: MR_THEME.colors.cardBg,
            border: `1px solid ${MR_THEME.colors.border}`,
            borderRadius: MR_THEME.radius.card,
            padding: 18,
            boxShadow: MR_THEME.shadows.card,
            display: "grid",
            gap: 14,
          }}
        >
          <div>
            <Link
              href="/estimates"
              style={{
                color: MR_THEME.colors.primary,
                fontWeight: 850,
                textDecoration: "none",
              }}
            >
              ← Back to estimates
            </Link>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              gap: 14,
              alignItems: "flex-start",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 900,
                  letterSpacing: 1,
                  textTransform: "uppercase",
                  color: MR_THEME.colors.textMuted,
                  marginBottom: 4,
                }}
              >
                Estimate detail
              </div>
              <h1
                style={{
                  margin: 0,
                  color: MR_THEME.colors.textPrimary,
                  fontSize: 28,
                  lineHeight: "34px",
                }}
              >
                {estimate?.title || "Estimate"}
              </h1>
              <p
                style={{
                  margin: "8px 0 0",
                  color: MR_THEME.colors.textSecondary,
                  maxWidth: 760,
                  lineHeight: "22px",
                }}
              >
                {estimate?.description || "No description provided."}
              </p>
              <div
                style={{
                  marginTop: 10,
                  color: MR_THEME.colors.textMuted,
                  fontSize: 13,
                }}
              >
                Active company: <strong>{companyName || "—"}</strong>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gap: 8,
                minWidth: 220,
              }}
            >
              <div
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  padding: "10px 12px",
                  background: MR_THEME.colors.cardBgSoft,
                }}
              >
                <div style={{ fontSize: 12, color: MR_THEME.colors.textMuted, fontWeight: 900 }}>
                  Status
                </div>
                <div style={{ color: MR_THEME.colors.textPrimary, fontWeight: 900 }}>
                  {statusLabel(estimate?.status || "draft")}
                </div>
              </div>

              {estimate?.status === "approved" ? (
                <div
                  style={{
                    border: "1px solid #86EFAC",
                    borderRadius: MR_THEME.radius.control,
                    padding: "10px 12px",
                    background: "#F0FDF4",
                    display: "grid",
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      color: "#166534",
                      fontWeight: 900,
                    }}
                  >
                    Approved by
                  </div>

                  {customerResponse?.action === "approved" ? (
                    <>
                      <div
                        style={{
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 900,
                          overflowWrap: "anywhere",
                        }}
                      >
                        {customerResponse.responder_name}
                      </div>

                      <div
                        style={{
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 12,
                          overflowWrap: "anywhere",
                        }}
                      >
                        Customer · {customerResponse.responder_email}
                      </div>

                      <div
                        style={{
                          color: MR_THEME.colors.textMuted,
                          fontSize: 11,
                        }}
                      >
                        {formatDateTime(customerResponse.responded_at)}
                        {" · Via Customer Review Portal"}
                      </div>
                    </>
                  ) : (
                    <>
                      <div
                        style={{
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 900,
                        }}
                      >
                        {approvedByMember?.full_name ||
                          "Company team member"}
                      </div>

                      <div
                        style={{
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 12,
                        }}
                      >
                        {approvedByMember
                          ? estimateRoleLabel(approvedByMember.role)
                          : "Internal approval"}
                      </div>

                      <div
                        style={{
                          color: MR_THEME.colors.textMuted,
                          fontSize: 11,
                        }}
                      >
                        {formatDateTime(estimate.approved_at)}
                        {" · Via ManosRemotas"}
                      </div>
                    </>
                  )}
                </div>
              ) : null}

              <div
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  padding: "10px 12px",
                  background: MR_THEME.colors.cardBgSoft,
                }}
              >
                <div style={{ fontSize: 12, color: MR_THEME.colors.textMuted, fontWeight: 900 }}>
                  Total
                </div>
                <div style={{ color: MR_THEME.colors.textPrimary, fontWeight: 950, fontSize: 20 }}>
                  {formatMoney(estimate?.total_amount)}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          style={{
            display: "grid",
            gridTemplateColumns: isCompactDesktop ? "1.2fr 0.8fr" : "1fr",
            gap: 16,
          }}
        >
          <div
            style={{
              background: MR_THEME.colors.cardBg,
              border: `1px solid ${MR_THEME.colors.border}`,
              borderRadius: MR_THEME.radius.card,
              padding: 18,
              boxShadow: MR_THEME.shadows.card,
            }}
          >
            <h2
              style={{
                margin: 0,
                color: MR_THEME.colors.textPrimary,
                fontSize: 20,
              }}
            >
              Customer and site
            </h2>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: isCompactDesktop ? "1fr 1fr" : "1fr",
                gap: 12,
                marginTop: 14,
              }}
            >
              {[
                ["Customer", estimate?.customer_name || estimate?.customers?.name || "—"],
                ["Email", estimate?.customer_email || estimate?.customers?.email || "—"],
                ["Phone", estimate?.customer_phone || estimate?.customers?.phone || "—"],
                ["Priority", priorityLabel(estimate?.priority || "medium")],
                ["Site", estimate?.site_label || estimate?.locations?.label || "—"],
                ["Address", estimate?.service_address || estimate?.locations?.address || "—"],
                ["Valid until", formatDate(estimate?.valid_until || null)],
                ["Created", formatDateTime(estimate?.created_at || null)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  style={{
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.control,
                    padding: "10px 12px",
                    background: MR_THEME.colors.cardBgSoft,
                  }}
                >
                  <div style={{ fontSize: 12, color: MR_THEME.colors.textMuted, fontWeight: 900 }}>
                    {label}
                  </div>
                  <div style={{ color: MR_THEME.colors.textPrimary, fontWeight: 750 }}>
                    {value}
                  </div>
                </div>
              ))}
            </div>

            {estimate?.internal_notes ? (
              <div
                style={{
                  marginTop: 14,
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  padding: "12px",
                  background: MR_THEME.colors.cardBgSoft,
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    color: MR_THEME.colors.textMuted,
                    fontWeight: 900,
                    textTransform: "uppercase",
                    letterSpacing: 0.5,
                  }}
                >
                  {estimate.source_customer_request_id
                    ? "Provider notes from Customer Request"
                    : "Internal notes"}
                </div>
                <div
                  style={{
                    marginTop: 5,
                    color: MR_THEME.colors.textPrimary,
                    lineHeight: "21px",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {estimate.internal_notes}
                </div>
              </div>
            ) : null}
          </div>

          <div
            style={{
              display: "grid",
              gap: 16,
            }}
          >
            {customerResponse ? (
              <section
                style={{
                  background: MR_THEME.colors.cardBg,
                  border: `1px solid ${
                    customerResponse.action === "approved"
                      ? "#86efac"
                      : customerResponse.action ===
                          "changes_requested"
                        ? "#93c5fd"
                        : "#fca5a5"
                  }`,
                  borderRadius: MR_THEME.radius.card,
                  padding: 18,
                  boxShadow: MR_THEME.shadows.card,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div
                      style={{
                        color: MR_THEME.colors.textMuted,
                        fontSize: 11,
                        fontWeight: 900,
                        letterSpacing: 0.8,
                        textTransform: "uppercase",
                      }}
                    >
                      Customer response
                    </div>

                    <h2
                      style={{
                        margin: "5px 0 0",
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 20,
                      }}
                    >
                      {customerResponse.action === "approved"
                        ? "Estimate approved"
                        : customerResponse.action ===
                            "changes_requested"
                          ? "Changes requested"
                          : "Estimate declined"}
                    </h2>
                  </div>

                  <div
                    style={{
                      borderRadius: 999,
                      padding: "6px 10px",
                      background:
                        customerResponse.action === "approved"
                          ? "#dcfce7"
                          : customerResponse.action ===
                              "changes_requested"
                            ? "#dbeafe"
                            : "#fee2e2",
                      color:
                        customerResponse.action === "approved"
                          ? "#166534"
                          : customerResponse.action ===
                              "changes_requested"
                            ? "#1d4ed8"
                            : "#991b1b",
                      fontSize: 12,
                      fontWeight: 900,
                    }}
                  >
                    Revision {customerResponse.revision_number}
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      isCompactDesktop ? "1fr 1fr" : "1fr",
                    gap: 10,
                    marginTop: 14,
                  }}
                >
                  {[
                    ["Responded by", customerResponse.responder_name],
                    ["Email", customerResponse.responder_email],
                    [
                      "Submitted",
                      formatDateTime(customerResponse.responded_at),
                    ],
                    [
                      "Resulting status",
                      statusLabel(
                        customerResponse.resulting_status,
                      ),
                    ],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      style={{
                        border: `1px solid ${MR_THEME.colors.border}`,
                        borderRadius: MR_THEME.radius.control,
                        padding: "10px 12px",
                        background: MR_THEME.colors.cardBgSoft,
                      }}
                    >
                      <div
                        style={{
                          color: MR_THEME.colors.textMuted,
                          fontSize: 12,
                          fontWeight: 900,
                        }}
                      >
                        {label}
                      </div>

                      <div
                        style={{
                          marginTop: 3,
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 750,
                          overflowWrap: "anywhere",
                        }}
                      >
                        {value}
                      </div>
                    </div>
                  ))}
                </div>

                {customerResponse.comment ? (
                  <div
                    style={{
                      marginTop: 12,
                      border: `1px solid ${MR_THEME.colors.border}`,
                      borderRadius: MR_THEME.radius.control,
                      padding: "12px",
                      background: MR_THEME.colors.cardBgSoft,
                    }}
                  >
                    <div
                      style={{
                        color: MR_THEME.colors.textMuted,
                        fontSize: 12,
                        fontWeight: 900,
                        textTransform: "uppercase",
                        letterSpacing: 0.5,
                      }}
                    >
                      Customer comment
                    </div>

                    <div
                      style={{
                        marginTop: 6,
                        color: MR_THEME.colors.textPrimary,
                        lineHeight: "21px",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {customerResponse.comment}
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}

            <div
              style={{
                background: MR_THEME.colors.cardBg,
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.card,
                padding: 18,
                boxShadow: MR_THEME.shadows.card,
                display: "grid",
                gap: 12,
              }}
            >
              <h2
                style={{
                  margin: 0,
                  color: MR_THEME.colors.textPrimary,
                  fontSize: 20,
                }}
              >
                Estimate actions
              </h2>

            {isConvertedToWorkOrder ? (
              <div
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  background: MR_THEME.colors.cardBgSoft,
                  padding: "12px",
                  color: MR_THEME.colors.textSecondary,
                  lineHeight: "21px",
                  fontWeight: 750,
                }}
              >
                This estimate has already been converted to a Work Order. Financial scope is preserved here,
                and execution now continues in the Work Order.
              </div>
            ) : estimate?.status === "changes_requested" ? (
              <div
                style={{
                  border: "1px solid #93c5fd",
                  borderRadius: MR_THEME.radius.control,
                  background: "#eff6ff",
                  padding: "12px",
                  color: "#1e3a8a",
                  lineHeight: "21px",
                  fontWeight: 750,
                }}
              >
                Review the customer comment, revise the scope or pricing as
                needed, then send a new Estimate revision for customer review.
              </div>
            ) : (
              <p
                style={{
                  margin: 0,
                  color: MR_THEME.colors.textSecondary,
                  lineHeight: "21px",
                }}
              >
                Send the Estimate for customer review. After approval, it can
                be converted into a normal Work Order.
              </p>
            )}

            {canApproveOrReject && (
              <div
                style={{
                  display: "grid",
                  gap: 10,
                  padding: 12,
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  background: MR_THEME.colors.cardBgSoft,
                }}
              >
                <div>
                  <div
                    style={{
                      color: MR_THEME.colors.textPrimary,
                      fontSize: 13,
                      fontWeight: 900,
                    }}
                  >
                    Administrative response
                  </div>

                  <div
                    style={{
                      marginTop: 4,
                      color: MR_THEME.colors.textSecondary,
                      fontSize: 12,
                      lineHeight: "18px",
                    }}
                  >
                    Use these actions only when the customer responded outside
                    the secure review portal, such as by phone or direct email.
                  </div>
                </div>

                <textarea
                  value={rejectionReason}
                  onChange={(event) =>
                    setRejectionReason(event.target.value)
                  }
                  placeholder="Reason required only when recording a rejection."
                  rows={3}
                  disabled={!canUpdateEstimates}
                  style={{
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.control,
                    padding: "10px 12px",
                    background: MR_THEME.colors.cardBg,
                    color: MR_THEME.colors.textPrimary,
                    resize: "vertical",
                  }}
                />
              </div>
            )}

            <div style={{ display: "grid", gap: 8 }}>
              <button
                type="button"
                onClick={() => void handleDownloadPdf()}
                disabled={!estimate || downloadingPdf}
                style={{
                  border: `1px solid ${MR_THEME.colors.textPrimary}`,
                  borderRadius: MR_THEME.radius.control,
                  background: MR_THEME.colors.textPrimary,
                  color: "white",
                  fontWeight: 900,
                  padding: "10px 14px",
                  cursor:
                    !estimate || downloadingPdf
                      ? "not-allowed"
                      : "pointer",
                  opacity: !estimate || downloadingPdf ? 0.7 : 1,
                }}
              >
                {downloadingPdf ? "Preparing PDF..." : "Download PDF"}
              </button>

              {!isConvertedToWorkOrder && (
                <>
                  {canEmailEstimate && (
                    <button
                      type="button"
                      onClick={() => void handleSendEstimate()}
                      disabled={
                        !canUpdateEstimates ||
                        sendingEstimate ||
                        savingStatus !== null
                      }
                      style={{
                        border: "none",
                        borderRadius: MR_THEME.radius.control,
                        background: MR_THEME.colors.primary,
                        color: "white",
                        fontWeight: 900,
                        padding: "10px 14px",
                        cursor:
                          !canUpdateEstimates ||
                          sendingEstimate ||
                          savingStatus !== null
                            ? "not-allowed"
                            : "pointer",
                        opacity:
                          !canUpdateEstimates ||
                          sendingEstimate ||
                          savingStatus !== null
                            ? 0.7
                            : 1,
                      }}
                    >
                      {sendingEstimate
                        ? "Sending Estimate..."
                        : estimate?.status === "changes_requested"
                          ? "Send Revised Estimate"
                          : estimate?.status === "sent"
                            ? "Resend Estimate"
                            : "Send Estimate"}
                    </button>
                  )}

                  {canMarkSent && (
                    <button
                      type="button"
                      onClick={() => void handleStatusUpdate("sent")}
                      disabled={
                        !canUpdateEstimates ||
                        savingStatus !== null ||
                        sendingEstimate
                      }
                      style={{
                        border: "none",
                        borderRadius: MR_THEME.radius.control,
                        background: MR_THEME.colors.primary,
                        color: "white",
                        fontWeight: 900,
                        padding: "10px 14px",
                        cursor:
                          !canUpdateEstimates ||
                          savingStatus !== null ||
                          sendingEstimate
                            ? "not-allowed"
                            : "pointer",
                        opacity:
                          !canUpdateEstimates ||
                          savingStatus !== null ||
                          sendingEstimate
                            ? 0.7
                            : 1,
                      }}
                    >
                      {savingStatus === "sent"
                        ? "Updating..."
                        : "Mark as Sent"}
                    </button>
                  )}

                  {canApproveOrReject && (
                    <>
                  <button
                    type="button"
                    onClick={() => void handleStatusUpdate("approved")}
                    disabled={!canUpdateEstimates || !canApproveOrReject || savingStatus !== null}
                    style={{
                      borderRadius: MR_THEME.radius.control,
                      background: MR_THEME.colors.cardBg,
                      color: MR_THEME.colors.success,
                      border: `1px solid ${MR_THEME.colors.success}`,
                      fontWeight: 900,
                      padding: "10px 14px",
                      cursor: !canUpdateEstimates || !canApproveOrReject || savingStatus ? "not-allowed" : "pointer",
                      opacity: !canUpdateEstimates || !canApproveOrReject || savingStatus ? 0.7 : 1,
                    }}
                  >
                    {savingStatus === "approved"
                      ? "Recording approval..."
                      : "Record Approval"}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleStatusUpdate("rejected")}
                    disabled={!canUpdateEstimates || !canApproveOrReject || savingStatus !== null}
                    style={{
                      borderRadius: MR_THEME.radius.control,
                      background: MR_THEME.colors.cardBg,
                      color: MR_THEME.colors.danger,
                      border: `1px solid ${MR_THEME.colors.danger}`,
                      fontWeight: 900,
                      padding: "10px 14px",
                      cursor: !canUpdateEstimates || !canApproveOrReject || savingStatus ? "not-allowed" : "pointer",
                      opacity: !canUpdateEstimates || !canApproveOrReject || savingStatus ? 0.7 : 1,
                    }}
                  >
                    {savingStatus === "rejected"
                      ? "Recording rejection..."
                      : "Record Rejection"}
                  </button>
                    </>
                  )}
                </>
              )}

              {estimate?.converted_work_order_id ? (
                <button
                  type="button"
                  onClick={() =>
                    router.push(
                      `/work-orders/${encodeURIComponent(estimate.converted_work_order_id || "")}`,
                    )
                  }
                  style={{
                    border: "none",
                    borderRadius: MR_THEME.radius.control,
                    background: MR_THEME.colors.primary,
                    color: "white",
                    fontWeight: 900,
                    padding: "10px 14px",
                    cursor: "pointer",
                  }}
                >
                  Open Work Order
                </button>
              ) : canConvertToWorkOrder ? (
                <button
                  type="button"
                  onClick={handleCreateWorkOrderFromEstimate}
                  disabled={!canUpdateEstimates || creatingWorkOrder}
                  style={{
                    border: "none",
                    borderRadius: MR_THEME.radius.control,
                    background: MR_THEME.colors.primary,
                    color: "white",
                    fontWeight: 900,
                    padding: "10px 14px",
                    cursor:
                      !canUpdateEstimates || creatingWorkOrder
                        ? "not-allowed"
                        : "pointer",
                    opacity:
                      !canUpdateEstimates || creatingWorkOrder
                        ? 0.7
                        : 1,
                  }}
                >
                  {creatingWorkOrder ? "Creating Work Order..." : "Create Work Order"}
                </button>
              ) : !isConvertedToWorkOrder ? (
                <div
                  style={{
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.control,
                    background: MR_THEME.colors.cardBgSoft,
                    color: MR_THEME.colors.textSecondary,
                    padding: "11px 12px",
                    lineHeight: "20px",
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  Create Work Order becomes available after the Estimate is approved.
                </div>
              ) : null}
            </div>
          </div>
        </div>
        </section>

        {canEditItems ? (
        <section
          ref={itemFormRef}
          style={{
            scrollMarginTop: 88,
            background: MR_THEME.colors.cardBg,
            border: `1px solid ${MR_THEME.colors.border}`,
            borderRadius: MR_THEME.radius.card,
            padding: 18,
            boxShadow: MR_THEME.shadows.card,
            display: "grid",
            gap: 14,
          }}
        >
          <div>
            <h2
              style={{
                margin: 0,
                color: MR_THEME.colors.textPrimary,
                fontSize: 20,
              }}
            >
              {editingItemId ? "Edit estimate item" : "Add estimate item"}
            </h2>
            <p
              style={{
                margin: "6px 0 0",
                color: MR_THEME.colors.textSecondary,
                fontSize: 14,
              }}
            >
              {canEditItems
                ? estimate?.status === "changes_requested"
                  ? "Revise the scope and pricing requested by the customer. Totals are recalculated after each item."
                  : "Add scope and price items. Totals are recalculated after each item."
                : "Items are locked unless the Estimate is in Draft or Changes Requested status."}
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: isCompactDesktop ? "2fr 0.6fr 0.7fr 0.8fr 0.7fr" : "1fr",
              gap: 12,
            }}
          >
            <div
              ref={catalogWrapperRef}
              style={{
                display: "grid",
                gap: 6,
                position: "relative",
              }}
            >
              <label style={{ display: "grid", gap: 6 }}>
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: MR_THEME.colors.textPrimary,
                  }}
                >
                  Description
                </span>
                <input
                  ref={itemDescriptionInputRef}
                  value={newItemDescription}
                  onChange={(event) => {
                    setNewItemDescription(event.target.value);
                    setShowCatalogSuggestions(true);
                  }}
                  onFocus={() => setShowCatalogSuggestions(true)}
                  placeholder="Search catalog or enter a custom item"
                  disabled={!canUpdateEstimates || !canEditItems}
                  autoComplete="off"
                  style={{
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.control,
                    padding: "10px 12px",
                    background: MR_THEME.colors.cardBg,
                    color: MR_THEME.colors.textPrimary,
                  }}
                />
              </label>

              {showCatalogSuggestions && catalogSuggestions.length > 0 ? (
                <div
                  style={{
                    position: "absolute",
                    zIndex: 30,
                    top: "calc(100% + 4px)",
                    left: 0,
                    right: 0,
                    maxHeight: 240,
                    overflowY: "auto",
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.control,
                    background: MR_THEME.colors.cardBg,
                    boxShadow: MR_THEME.shadows.card,
                  }}
                >
                  {catalogSuggestions.map((item) => (
                    <button
                      key={item.service_catalog_item_id}
                      type="button"
                      onClick={() => {
                        setNewItemDescription(item.name);
                        setNewItemUnit(item.uom || "each");
                        setNewItemUnitPrice(
                          item.unit_price === null
                            ? "0"
                            : String(item.unit_price),
                        );

                        if (item.description) {
                          setNewItemNotes(item.description);
                        }

                        setNewItemTaxRate(
                          item.taxable ? defaultTaxRatePercent : "0",
                        );

                        setShowCatalogSuggestions(false);
                      }}
                      style={{
                        width: "100%",
                        border: "none",
                        borderBottom: `1px solid ${MR_THEME.colors.border}`,
                        background: MR_THEME.colors.cardBg,
                        color: MR_THEME.colors.textPrimary,
                        padding: "10px 12px",
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ fontWeight: 850 }}>{item.name}</div>
                      <div
                        style={{
                          marginTop: 3,
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 12,
                        }}
                      >
                        {item.uom || "each"} ·{" "}
                        {item.unit_price === null
                          ? "No default price"
                          : formatMoney(item.unit_price)}
                        {!item.taxable ? " · Non-taxable" : ""}
                      </div>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <label style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: MR_THEME.colors.textPrimary }}>
                Qty
              </span>
              <input
                value={newItemQuantity}
                onChange={(event) => setNewItemQuantity(normalizeNumberInput(event.target.value))}
                disabled={!canUpdateEstimates || !canEditItems}
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  padding: "10px 12px",
                  background: MR_THEME.colors.cardBg,
                  color: MR_THEME.colors.textPrimary,
                }}
              />
            </label>

            <label style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: MR_THEME.colors.textPrimary }}>
                Unit
              </span>
              <input
                value={newItemUnit}
                onChange={(event) => setNewItemUnit(event.target.value)}
                disabled={!canUpdateEstimates || !canEditItems}
                placeholder="each, m², ft"
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  padding: "10px 12px",
                  background: MR_THEME.colors.cardBg,
                  color: MR_THEME.colors.textPrimary,
                }}
              />
            </label>

            <label style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: MR_THEME.colors.textPrimary }}>
                Unit price
              </span>
              <input
                value={newItemUnitPrice}
                onChange={(event) => setNewItemUnitPrice(normalizeNumberInput(event.target.value))}
                disabled={!canUpdateEstimates || !canEditItems}
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  padding: "10px 12px",
                  background: MR_THEME.colors.cardBg,
                  color: MR_THEME.colors.textPrimary,
                }}
              />
            </label>

            <label style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: MR_THEME.colors.textPrimary }}>
                Tax rate (%)
              </span>
              <input
                value={newItemTaxRate}
                onChange={(event) =>
                  setNewItemTaxRate(
                    normalizeNumberInput(event.target.value, { max: 100 }),
                  )
                }
                disabled={!canUpdateEstimates || !canEditItems}
                placeholder="13"
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  padding: "10px 12px",
                  background: MR_THEME.colors.cardBg,
                  color: MR_THEME.colors.textPrimary,
                }}
              />
            </label>
          </div>

          <label style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 800, color: MR_THEME.colors.textPrimary }}>
              Notes
            </span>
            <textarea
              value={newItemNotes}
              onChange={(event) => setNewItemNotes(event.target.value)}
              rows={2}
              disabled={!canUpdateEstimates || !canEditItems}
              placeholder="Optional item notes."
              style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.control,
                padding: "10px 12px",
                background: MR_THEME.colors.cardBg,
                color: MR_THEME.colors.textPrimary,
                resize: "vertical",
              }}
            />
          </label>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            {editingItemId ? (
              <button
                type="button"
                onClick={resetItemForm}
                disabled={savingItem}
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  background: MR_THEME.colors.cardBg,
                  color: MR_THEME.colors.textPrimary,
                  fontWeight: 900,
                  padding: "10px 14px",
                  cursor: savingItem ? "not-allowed" : "pointer",
                  opacity: savingItem ? 0.7 : 1,
                }}
              >
                Cancel Edit
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleAddItem}
              disabled={!canUpdateEstimates || !canEditItems || savingItem}
              style={{
                border: "none",
                borderRadius: MR_THEME.radius.control,
                background: MR_THEME.colors.primary,
                color: "white",
                fontWeight: 900,
                padding: "10px 14px",
                cursor:
                  !canUpdateEstimates || !canEditItems || savingItem
                    ? "not-allowed"
                    : "pointer",
                opacity:
                  !canUpdateEstimates || !canEditItems || savingItem
                    ? 0.7
                    : 1,
              }}
            >
              {savingItem
                ? editingItemId
                  ? "Updating..."
                  : "Adding..."
                : editingItemId
                  ? "Update Item"
                  : "Add Item"}
            </button>
          </div>
        </section>
        ) : null}


        <section
          style={{
            background: MR_THEME.colors.cardBg,
            border: `1px solid ${MR_THEME.colors.border}`,
            borderRadius: MR_THEME.radius.card,
            boxShadow: MR_THEME.shadows.card,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              padding: "14px 16px",
              borderBottom: `1px solid ${MR_THEME.colors.border}`,
              display: "flex",
              justifyContent: "space-between",
              gap: 12,
              alignItems: "center",
            }}
          >
            <div>
              <h2
                style={{
                  margin: 0,
                  color: MR_THEME.colors.textPrimary,
                  fontSize: 18,
                }}
              >
                Estimate items
              </h2>
              <p
                style={{
                  margin: "4px 0 0",
                  color: MR_THEME.colors.textMuted,
                  fontSize: 13,
                }}
              >
                {estimateItems.length} items
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadEstimate()}
              disabled={loading}
              style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.control,
                background: MR_THEME.colors.cardBg,
                color: MR_THEME.colors.textPrimary,
                fontWeight: 850,
                padding: "8px 12px",
                cursor: loading ? "not-allowed" : "pointer",
              }}
            >
              Refresh
            </button>
          </div>

          {estimateItems.length === 0 ? (
            <div
              style={{
                padding: 22,
                color: MR_THEME.colors.textSecondary,
              }}
            >
              No items yet.
            </div>
          ) : isMobile ? (
            <div
              style={{
                display: "grid",
                gap: 12,
                padding: 16,
              }}
            >
              {estimateItems.map((item) => (
                <article
                  key={item.estimate_item_id}
                  style={{
                    display: "grid",
                    gap: 12,
                    padding: 14,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.card,
                    background: MR_THEME.colors.cardBg,
                  }}
                >
                  <div>
                    <div
                      style={{
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 15,
                        fontWeight: 900,
                        lineHeight: "21px",
                      }}
                    >
                      {item.description}
                      {item.unit ? (
                        <span
                          style={{
                            color: MR_THEME.colors.textMuted,
                            fontWeight: 700,
                          }}
                        >
                          {" "}({item.unit})
                        </span>
                      ) : null}
                    </div>

                    {item.notes ? (
                      <div
                        style={{
                          marginTop: 5,
                          color: MR_THEME.colors.textMuted,
                          fontSize: 12,
                          lineHeight: "18px",
                          whiteSpace: "pre-wrap",
                        }}
                      >
                        {item.notes}
                      </div>
                    ) : null}
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 8,
                    }}
                  >
                    {[
                      ["Quantity", String(item.quantity)],
                      ["Unit price", formatMoney(item.unit_price)],
                      ["Tax", formatMoney(item.tax_amount)],
                      ["Total", formatMoney(item.total_amount)],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        style={{
                          padding: "9px 10px",
                          border: `1px solid ${MR_THEME.colors.border}`,
                          borderRadius: MR_THEME.radius.control,
                          background: MR_THEME.colors.cardBgSoft,
                        }}
                      >
                        <div
                          style={{
                            color: MR_THEME.colors.textMuted,
                            fontSize: 10,
                            fontWeight: 900,
                            letterSpacing: 0.6,
                            textTransform: "uppercase",
                          }}
                        >
                          {label}
                        </div>

                        <div
                          style={{
                            marginTop: 3,
                            color:
                              label === "Total"
                                ? MR_THEME.colors.primary
                                : MR_THEME.colors.textPrimary,
                            fontSize: label === "Total" ? 15 : 13,
                            fontWeight: 900,
                          }}
                        >
                          {value}
                        </div>
                      </div>
                    ))}
                  </div>

                  {canEditItems ? (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 8,
                        paddingTop: 10,
                        borderTop: `1px solid ${MR_THEME.colors.border}`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => handleStartEditItem(item)}
                        disabled={savingItem || deletingItemId !== null}
                        style={{
                          minHeight: 42,
                          border: `1px solid ${MR_THEME.colors.borderStrong}`,
                          borderRadius: MR_THEME.radius.control,
                          background: MR_THEME.colors.cardBg,
                          padding: "9px 10px",
                          color: MR_THEME.colors.primary,
                          fontSize: 13,
                          fontWeight: 850,
                          cursor:
                            savingItem || deletingItemId !== null
                              ? "not-allowed"
                              : "pointer",
                        }}
                      >
                        Edit item
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteItem(item)}
                        disabled={savingItem || deletingItemId !== null}
                        style={{
                          minHeight: 42,
                          border: "1px solid rgba(220, 38, 38, 0.28)",
                          borderRadius: MR_THEME.radius.control,
                          background: "rgba(220, 38, 38, 0.06)",
                          padding: "9px 10px",
                          color: MR_THEME.colors.danger,
                          fontSize: 13,
                          fontWeight: 850,
                          cursor:
                            savingItem || deletingItemId !== null
                              ? "not-allowed"
                              : "pointer",
                        }}
                      >
                        {deletingItemId === item.estimate_item_id
                          ? "Deleting..."
                          : "Delete item"}
                      </button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  minWidth: 900,
                }}
              >
                <thead>
                  <tr style={{ background: MR_THEME.colors.cardBgSoft }}>
                    {[
                      "Item",
                      "Qty",
                      "Unit",
                      "Unit price",
                      "Tax",
                      "Total",
                      ...(canEditItems ? ["Actions"] : []),
                    ].map((heading) => (
                      <th
                        key={heading}
                        style={{
                          textAlign: "left",
                          padding: "10px 12px",
                          fontSize: 12,
                          letterSpacing: 0.7,
                          textTransform: "uppercase",
                          color: MR_THEME.colors.textMuted,
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                        }}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {estimateItems.map((item) => (
                    <tr key={item.estimate_item_id}>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 850,
                        }}
                      >
                        {item.description}
                        {item.notes && (
                          <div style={{ marginTop: 3, color: MR_THEME.colors.textMuted, fontSize: 12 }}>
                            {item.notes}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "12px", borderBottom: `1px solid ${MR_THEME.colors.border}` }}>
                        {item.quantity}
                      </td>
                      <td style={{ padding: "12px", borderBottom: `1px solid ${MR_THEME.colors.border}` }}>
                        {item.unit}
                      </td>
                      <td style={{ padding: "12px", borderBottom: `1px solid ${MR_THEME.colors.border}` }}>
                        {formatMoney(item.unit_price)}
                      </td>
                      <td style={{ padding: "12px", borderBottom: `1px solid ${MR_THEME.colors.border}` }}>
                        {formatMoney(item.tax_amount)}
                      </td>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 900,
                        }}
                      >
                        {formatMoney(item.total_amount)}
                      </td>

                      {canEditItems ? (
                        <td
                          style={{
                            padding: "12px",
                            borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => handleStartEditItem(item)}
                              disabled={
                                savingItem ||
                                deletingItemId !== null
                              }
                              style={{
                                border: `1px solid ${MR_THEME.colors.border}`,
                                borderRadius: MR_THEME.radius.control,
                                background: MR_THEME.colors.cardBg,
                                color: MR_THEME.colors.primary,
                                fontWeight: 850,
                                padding: "6px 9px",
                                cursor:
                                  savingItem ||
                                  deletingItemId !== null
                                    ? "not-allowed"
                                    : "pointer",
                              }}
                            >
                              Edit item
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteItem(item)
                              }
                              disabled={
                                savingItem ||
                                deletingItemId !== null
                              }
                              style={{
                                border: "1px solid rgba(220, 38, 38, 0.25)",
                                borderRadius: MR_THEME.radius.control,
                                background: "rgba(220, 38, 38, 0.06)",
                                color: MR_THEME.colors.danger,
                                fontWeight: 850,
                                padding: "6px 9px",
                                cursor:
                                  savingItem ||
                                  deletingItemId !== null
                                    ? "not-allowed"
                                    : "pointer",
                              }}
                            >
                              {deletingItemId === item.estimate_item_id
                                ? "Deleting..."
                                : "Delete item"}
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 14,
              padding: 16,
              borderTop: `1px solid ${MR_THEME.colors.border}`,
              background: MR_THEME.colors.cardBgSoft,
              color: MR_THEME.colors.textPrimary,
              fontWeight: 900,
            }}
          >
            <span>Subtotal: {formatMoney(estimate?.subtotal_amount)}</span>
            <span>Tax: {formatMoney(estimate?.tax_amount)}</span>
            <span>Total: {formatMoney(estimate?.total_amount)}</span>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteItemId)}
        title="Delete Estimate Item?"
        message={
          pendingDeleteItemDescription
            ? `Delete "${pendingDeleteItemDescription}" from this Estimate?`
            : "Delete this item from the Estimate?"
        }
        confirmLabel="Delete Item"
        variant="danger"
        busy={Boolean(deletingItemId)}
        onCancel={() => {
          if (deletingItemId) return;
          setPendingDeleteItemId(null);
          setPendingDeleteItemDescription("");
        }}
        onConfirm={handleConfirmDeleteItem}
      />
    </main>
  );
}
