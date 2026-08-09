"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "../../../../lib/supabaseClient";
import {
    safeStatus,
    setWorkOrderStatus,
    type WorkOrderStatus,
} from "../../../../lib/supabase/workOrders";
import { useAuthState } from "../../../../hooks/useAuthState";
import { useActiveCompany } from "../../../../hooks/useActiveCompany";
import { createInvoiceFromWorkOrder } from "../../../../lib/invoices";
import WorkOrderCustomerSection from "../components/WorkOrderCustomerSection";
import WorkOrderSummarySection from "../components/WorkOrderSummarySection";
import WorkOrderItemsHeader from "../components/WorkOrderItemsHeader";
import WorkOrderNewItemForm from "../components/WorkOrderNewItemForm";
import WorkOrderItemsTable from "../components/WorkOrderItemsTable";
import { MR_THEME } from "../../../../lib/theme";
import {
    allowedStatusesForRole,
    canChangeWorkOrderStatus,
} from "../../../../lib/work-orders/policies";
import WorkOrderDetailHeader from "../components/WorkOrderDetailHeader";
import WorkOrderPartnerAssignmentCard from "../components/WorkOrderPartnerAssignmentCard";
import WorkOrderChildWorkOrderCard from "../components/WorkOrderChildWorkOrderCard";
import WorkOrderPhotosSection from "../components/WorkOrderPhotosSection";
import WorkOrderSiteReportSection from "../components/WorkOrderSiteReportSection";
import PhotoPreviewModal from "../components/PhotoPreviewModal";
import WorkOrderCheckInsSection from "../components/WorkOrderCheckInsSection";
import WorkOrderCheckInBar from "../components/WorkOrderCheckInBar";
import { useWorkOrderPhotos } from "../hooks/useWorkOrderPhotos";
import LockedFeatureCard from "@/app/components/LockedFeatureCard";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import PageFeedback from "@/components/ui/PageFeedback";
import {
    getPlanPhotoLimit,
    hasPlanFeature,
} from "@/lib/features/entitlements";

type WorkOrder = {
    work_order_id: string;
    company_id: string | null;
    job_type: string;
    description: string;
    status: WorkOrderStatus;
    priority: string;
    scheduled_for: string | null;
    created_at: string;
    assigned_to: string | null;
    customer_name?: string | null;
    customer_email?: string | null;
    customer_phone?: string | null;
    service_address?: string | null;
    customer_id?: string | null;
    location_id?: string | null;
    invoice_id?: string | null;
    site_report?: string | null;
};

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

type WorkOrderItemNote = {
    note_id: string;
    company_id: string;
    work_order_id: string;
    item_id: string;
    author_user_id: string | null;
    author_name: string;
    author_role: string;
    note: string;
    created_at: string;
};

type CommercialEstimateOrigin = {
    estimate_id: string;
    estimate_number: string;
};

type CommercialCustomerRequestOrigin = {
    customer_request_id: string;
    request_title: string;
};

type WorkOrderCheckIn = {
    check_in_id: string;
    check_in_at: string;
    check_out_at?: string | null;
    geofence_status?: string | null;
    policy_applied?: string | null;
    distance_to_site_m?: number | null;
    location_verified?: boolean | null;
    user_id?: string | null;
};


function normalizeInvoiceStatus(status: string | null | undefined) {
    return String(status ?? "").trim().toLowerCase();
}

function prettyInvoiceStatus(status: string | null | undefined) {
    const s = normalizeInvoiceStatus(status);
    if (!s) return "—";
    return s.replaceAll("_", " ").toUpperCase();
}

function invoiceBadgeStyle(status: string | null | undefined): React.CSSProperties {
    const s = normalizeInvoiceStatus(status);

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

export default function WorkOrderDetailPage() {
    const router = useRouter();
    const params = useParams();
    const workOrderId = typeof params?.workOrderId === "string" ? params.workOrderId : "";

    const { user } = useAuthState();
    const myUserId = user?.id ?? null;

    const {
        companyId: activeCompanyId,
        companyPlan,
    } = useActiveCompany();
    const maxPhotosPerWorkOrder =
        getPlanPhotoLimit(companyPlan);

    const [roleLoading, setRoleLoading] = useState(false);
    const [myRole, setMyRole] = useState<"owner" | "admin" | "tech" | "viewer" | null>(null);
    const [canOperate, setCanOperate] = useState(false);
    const [shiftLoading, setShiftLoading] = useState(false);
    const isAdmin = myRole === "owner" || myRole === "admin";
    const canPreviewWorkReport =
        isAdmin &&
        hasPlanFeature(companyPlan, "work_report");
    const [wo, setWo] = useState<WorkOrder | null>(null);
    const [isChildWorkOrder, setIsChildWorkOrder] = useState(false);
    const [hasCommercialOrigin, setHasCommercialOrigin] = useState(false);
    const [commercialEstimateOrigin, setCommercialEstimateOrigin] =
        useState<CommercialEstimateOrigin | null>(null);
    const [commercialCustomerRequestOrigin, setCommercialCustomerRequestOrigin] =
        useState<CommercialCustomerRequestOrigin | null>(null);
    const [hasActivePartnerAssignment, setHasActivePartnerAssignment] = useState(false);
    const [checkIns, setCheckIns] = useState<WorkOrderCheckIn[]>([]);
    const {
        photos,
        setPhotos,
        activePhotoTab,
        setActivePhotoTab,
        selectedPhotoId,
        setSelectedPhotoId,
        selectedPhoto,
        selectedPhotoGroup,
        selectedPhotoIndex,
        uploadingPhoto,
        photoError,
        setPhotoError,
        loadPhotos,
        handlePhotoUpload,
        handleDeletePhoto,
        closePhotoPreview,
        showPreviousPhoto,
        showNextPhoto,
        handlePhotoTouchStart,
        handlePhotoTouchMove,
        handlePhotoTouchEnd,
    } = useWorkOrderPhotos({
        workOrderId,
        activeCompanyId,
        userId: user?.id ?? null,
        maxPhotosPerWorkOrder,
    });

    const woRef = useRef<WorkOrder | null>(null);
    const [assignedTechName, setAssignedTechName] = useState<string | null>(null);
    const [techMembers, setTechMembers] = useState<
        { user_id: string; full_name: string | null; role: string }[]
    >([]);

    useEffect(() => {
        if (!selectedPhoto) return;

        function handleKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") {
                e.preventDefault();
                closePhotoPreview();
                return;
            }

            if (e.key === "ArrowLeft") {
                e.preventDefault();
                showPreviousPhoto();
                return;
            }

            if (e.key === "ArrowRight") {
                e.preventDefault();
                showNextPhoto();
            }
        }

        window.addEventListener("keydown", handleKeyDown);

        return () => {
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [selectedPhoto, selectedPhotoIndex, selectedPhotoGroup.length, showPreviousPhoto, showNextPhoto, closePhotoPreview]);


    useEffect(() => {
        woRef.current = wo;
    }, [wo]);

    useEffect(() => {
        let cancelled = false;

        async function loadCommercialOrigin() {
            if (!workOrderId) {
                setHasCommercialOrigin(false);
                setCommercialEstimateOrigin(null);
                setCommercialCustomerRequestOrigin(null);
                return;
            }

            const [estimateResult, customerRequestResult] = await Promise.all([
                supabase
                    .from("estimates")
                    .select("estimate_id, estimate_number")
                    .eq("converted_work_order_id", workOrderId)
                    .limit(1),
                supabase
                    .from("customer_requests")
                    .select("customer_request_id, request_title")
                    .eq("converted_work_order_id", workOrderId)
                    .limit(1),
            ]);

            if (cancelled) return;

            if (estimateResult.error) {
                console.log(
                    "Error checking Work Order estimate origin:",
                    estimateResult.error,
                );
            }

            if (customerRequestResult.error) {
                console.log(
                    "Error checking Work Order customer request origin:",
                    customerRequestResult.error,
                );
            }

            const estimateOrigin =
                (estimateResult.data?.[0] ||
                    null) as CommercialEstimateOrigin | null;

            const customerRequestOrigin =
                (customerRequestResult.data?.[0] ||
                    null) as CommercialCustomerRequestOrigin | null;

            const comesFromEstimate = estimateOrigin !== null;
            const comesFromCustomerRequest = customerRequestOrigin !== null;

            setCommercialEstimateOrigin(estimateOrigin);
            setCommercialCustomerRequestOrigin(customerRequestOrigin);
            setHasCommercialOrigin(
                comesFromEstimate || comesFromCustomerRequest,
            );
        }

        loadCommercialOrigin();

        return () => {
            cancelled = true;
        };
    }, [workOrderId]);

    const [items, setItems] = useState<WorkOrderItem[]>([]);
    const [itemNotes, setItemNotes] = useState<WorkOrderItemNote[]>([]);
    const [siteReportDraft, setSiteReportDraft] = useState("");
    const [savingSiteReport, setSavingSiteReport] = useState(false);
    const [siteReportSavedAt, setSiteReportSavedAt] = useState<number | null>(null);
    const anyPendingPricing = items.some(
        (it) => it.pending_pricing === true || it.pricing_status === "pending_pricing"
    );
    const [invoiceStatus, setInvoiceStatus] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState("");
    const [pageSuccess, setPageSuccess] = useState("");
    const [showForm, setShowForm] = useState(false);
    const [savingItem, setSavingItem] = useState(false);
    const [syncingInvoice, setSyncingInvoice] = useState(false);
    const [showZeroPriceInvoiceConfirm, setShowZeroPriceInvoiceConfirm] = useState(false);
    const [savingCustomer, setSavingCustomer] = useState(false);
    const [customerForm, setCustomerForm] = useState({
        customer_name: "",
        customer_email: "",
        customer_phone: "",
        service_address: "",
    });
    const [priceDraft, setPriceDraft] = useState<Record<string, number>>({});
    const [savingPrice, setSavingPrice] = useState<Record<string, boolean>>({});
    const [newItem, setNewItem] = useState({
        description: "",
        quantity: 1,
        unit_price: 0,
        taxable: true,
        catalog_item_id: null as string | null,
        uom: null as string | null,
    });
    const invoiceStatusNormalized = useMemo(
        () => normalizeInvoiceStatus(invoiceStatus),
        [invoiceStatus]
    );
    const hasInvoice = !!wo?.invoice_id;
    const invoiceIsDraft = hasInvoice && invoiceStatusNormalized === "draft";
    const invoiceIsLocked = hasInvoice && invoiceStatusNormalized !== "" && invoiceStatusNormalized !== "draft";
    const loadRole = useCallback(async () => {
        if (!activeCompanyId || !myUserId) return;
        setRoleLoading(true);
        try {
            const { data, error } = await supabase
                .from("company_members")
                .select("role")
                .eq("company_id", activeCompanyId)
                .eq("user_id", myUserId)
                .eq("active", true)
                .maybeSingle();

            if (error) {
                console.log("DEBUG role load error:", error);
                setMyRole(null);
                return;
            }
            setMyRole(data?.role ?? null);
        } finally {
            setRoleLoading(false);
        }
    }, [activeCompanyId, myUserId]);
    const loadTechMembers = useCallback(async () => {
        if (!activeCompanyId) return;

        const { data, error } = await supabase
            .from("company_members")
            .select("user_id, full_name, role")
            .eq("company_id", activeCompanyId)
            .eq("active", true)
            .in("role", ["tech", "admin", "owner"]);

        if (error) {
            console.log("Error loading tech members:", error);
            return;
        }

        setTechMembers(data ?? []);
    }, [activeCompanyId]);

    useEffect(() => {
        loadTechMembers();
    }, [loadTechMembers]);
    const loadOperateState = useCallback(async () => {
        if (!activeCompanyId || !myUserId) {
            setCanOperate(false);
            return;
        }

        setShiftLoading(true);
        try {
            const { data, error } = await supabase
                .from("shifts")
                .select("shift_id")
                .eq("company_id", activeCompanyId)
                .eq("user_id", myUserId)
                .is("check_out_at", null)
                .maybeSingle();

            if (error) {
                console.log("DEBUG loadOperateState error:", error);
                setCanOperate(false);
                return;
            }

            setCanOperate(!!data?.shift_id);
        } finally {
            setShiftLoading(false);
        }
    }, [activeCompanyId, myUserId]);

    const loadInvoiceStatus = useCallback(async (invoiceId: string | null | undefined) => {
        if (!invoiceId) {
            setInvoiceStatus(null);
            return;
        }

        const { data, error } = await supabase
            .from("invoices")
            .select("status")
            .eq("invoice_id", invoiceId)
            .maybeSingle();

        if (error) {
            console.log("⚠️ No pude leer invoice status:", error.message);
            setInvoiceStatus(null);
            return;
        }

        setInvoiceStatus(data?.status ?? null);
    }, []);

    const loadItemsForWorkOrder = useCallback(async () => {
        if (!workOrderId) return [] as WorkOrderItem[];

        const { data, error } = await supabase
            .from("work_order_items")
            .select(
                "item_id, description, quantity, qty_planned, qty_done, tech_note, unit_price, uom, taxable, pending_pricing, pricing_status"
            )
            .eq("work_order_id", workOrderId)
            .order("created_at", { ascending: true });

        if (error) throw error;

        return (data ?? []) as WorkOrderItem[];
    }, [workOrderId]);

    const loadItemNotesForWorkOrder = useCallback(async () => {
        if (!workOrderId) return [] as WorkOrderItemNote[];

        const { data, error } = await supabase
            .from("work_order_item_notes")
            .select(
                "note_id, company_id, work_order_id, item_id, author_user_id, author_name, author_role, note, created_at"
            )
            .eq("work_order_id", workOrderId)
            .order("created_at", { ascending: true });

        if (error) throw error;

        return (data ?? []) as WorkOrderItemNote[];
    }, [workOrderId]);

    const loadCheckIns = useCallback(async () => {
        if (!workOrderId) return [];

        const { data, error } = await supabase
            .from("work_order_check_ins")
            .select(
                "check_in_id, check_in_at, check_out_at, geofence_status, policy_applied, distance_to_site_m, location_verified, user_id"
            )
            .eq("work_order_id", workOrderId)
            .order("check_in_at", { ascending: false });

        if (error) throw error;

        return (data ?? []) as WorkOrderCheckIn[];
    }, [workOrderId]);

    const syncDraftInvoiceIfNeeded = useCallback(async () => {
        const currentInvoiceId = woRef.current?.invoice_id;

        if (!currentInvoiceId) return;

        const { data: invRow, error: invErr } = await supabase
            .from("invoices")
            .select("status")
            .eq("invoice_id", currentInvoiceId)
            .maybeSingle();

        if (invErr) {
            console.log("⚠️ No pude validar invoice antes de auto-sync:", invErr.message);
            return;
        }

        const currentInvoiceStatus = normalizeInvoiceStatus(invRow?.status);

        if (currentInvoiceStatus !== "draft") {
            console.log("ℹ️ Auto-sync omitido: invoice no está en draft.");
            return;
        }

        try {
            await createInvoiceFromWorkOrder(workOrderId);
            await loadInvoiceStatus(currentInvoiceId);
        } catch (syncErr: unknown) {
            console.log(
                "⚠️ Auto-sync invoice falló:",
                syncErr instanceof Error ? syncErr.message : syncErr
            );
        }
    }, [workOrderId, loadInvoiceStatus]);

    const onSyncInvoice = useCallback(async (allowZeroPriceItems = false) => {
        if (!workOrderId) return;
        if (syncingInvoice) return;

        if (anyPendingPricing) {
            setErr("There are items in pending pricing. Approve them before syncing the invoice.");
            return;
        }

        const billableTotal = items.reduce((acc, it) => {
            const qtyDone = Number(it.qty_done ?? 0);
            const qtyPlanned = Number(it.qty_planned ?? 0);
            const qty = qtyDone > 0 ? qtyDone : qtyPlanned;
            const price = Number(it.unit_price ?? 0);
            return acc + qty * price;
        }, 0);

        if (billableTotal <= 0) {
            setErr("This work order has no billable amount yet. Add approved items or priced extras before generating an invoice.");
            return;
        }

        const hasZeroPriceItems = items.some((it) => Number(it.unit_price ?? 0) === 0);

        if (hasZeroPriceItems && !allowZeroPriceItems) {
            setShowZeroPriceInvoiceConfirm(true);
            return;
        }

        if (hasInvoice && !invoiceIsDraft) {
            setErr(`The linked invoice is in ${prettyInvoiceStatus(invoiceStatus)} status and can no longer be synced.`);
            return;
        }

        setSyncingInvoice(true);
        try {
            const invoiceId = await createInvoiceFromWorkOrder(workOrderId);
            await loadInvoiceStatus(invoiceId);
            router.push(`/invoices/${invoiceId}`);
        } catch (e: unknown) {
            console.log("❌ Sync Invoice failed:", e instanceof Error ? e.message : e);
            setErr(`Sync Invoice failed: ${e instanceof Error ? e.message : e}`);
        } finally {
            setSyncingInvoice(false);
        }
    }, [
        workOrderId,
        anyPendingPricing,
        items,
        syncingInvoice,
        router,
        hasInvoice,
        invoiceIsDraft,
        invoiceStatus,
        prettyInvoiceStatus,
        loadInvoiceStatus,
    ]);

    const loadWorkOrder = useCallback(async () => {
        if (!workOrderId) return;

        setLoading(true);
        setErr("");

        try {
            const { data, error } = await supabase
                .from("work_orders")
                .select(
                    "work_order_id, company_id, customer_id, location_id, job_type, description, site_report, status, priority, scheduled_for, created_at, assigned_to, customer_name, customer_email, customer_phone, service_address, invoice_id"
                )
                .eq("work_order_id", workOrderId)
                .single();

            if (error) throw error;

            const mapped = {
                ...data,
                status: safeStatus(data?.status),
            } as WorkOrder;

            setWo(mapped);
            setSiteReportDraft(mapped.site_report ?? "");

            console.log("DEBUG assigned tech input", {
                assigned_to: mapped.assigned_to,
                company_id: mapped.company_id,
            });

            if (mapped.assigned_to && mapped.company_id) {
                const { data: memberRow, error: memberErr } = await supabase
                    .from("company_members")
                    .select("full_name")
                    .eq("company_id", mapped.company_id)
                    .eq("user_id", mapped.assigned_to)
                    .maybeSingle();

                console.log("DEBUG member lookup", {
                    memberRow,
                    memberErr,
                });

                if (!memberErr) {
                    const fullName = memberRow?.full_name?.trim?.() || null;
                    setAssignedTechName(fullName || mapped.assigned_to.slice(0, 8));
                } else {
                    setAssignedTechName(mapped.assigned_to.slice(0, 8));
                }
            } else {
                setAssignedTechName(null);
            setIsChildWorkOrder(false);
            }
            setCustomerForm({
                customer_name: mapped.customer_name ?? "",
                customer_email: mapped.customer_email ?? "",
                customer_phone: mapped.customer_phone ?? "",
                service_address: mapped.service_address ?? "",
            });

            await loadInvoiceStatus(mapped.invoice_id);

            const itemRows = await loadItemsForWorkOrder();
            setItems(itemRows);

            const noteRows = await loadItemNotesForWorkOrder();
            setItemNotes(noteRows);

            const { data: childLinkRow, error: childLinkError } = await supabase
                .from("work_order_child_links")
                .select("link_id")
                .eq("child_work_order_id", workOrderId)
                .maybeSingle();

            if (childLinkError) {
                console.log("DEBUG child work order lookup error:", childLinkError);
                setIsChildWorkOrder(false);
            } else {
                setIsChildWorkOrder(!!childLinkRow?.link_id);
            }

            const checkInRows = await loadCheckIns();
            setCheckIns(checkInRows);
            const photoRows = await loadPhotos();
            setPhotos(photoRows);
        } catch (e: unknown) {
            setErr(e instanceof Error ? e.message : "Error loading work order");
            setWo(null);
            setItems([]);
            setItemNotes([]);
            setCheckIns([]);
            setPhotos([]);
            setInvoiceStatus(null);
            setAssignedTechName(null);
            setIsChildWorkOrder(false);
        } finally {
            setLoading(false);
        }
    }, [
        workOrderId,
        loadInvoiceStatus,
        loadItemsForWorkOrder,
        loadItemNotesForWorkOrder,
        loadCheckIns,
        loadPhotos,
        setPhotos,
    ]);

    useEffect(() => {
        loadRole();
    }, [loadRole]);
    useEffect(() => {
        loadOperateState();
    }, [loadOperateState]);

    useEffect(() => {
        const refreshOperateState = () => {
            loadOperateState();
        };

        const handleVisibilityChange = () => {
            if (document.visibilityState === "visible") {
                loadOperateState();
            }
        };

        window.addEventListener("focus", refreshOperateState);
        document.addEventListener("visibilitychange", handleVisibilityChange);

        return () => {
            window.removeEventListener("focus", refreshOperateState);
            document.removeEventListener("visibilitychange", handleVisibilityChange);
        };
    }, [loadOperateState]);

    useEffect(() => {
        loadWorkOrder();
    }, [loadWorkOrder]);

    useEffect(() => {
        if (!workOrderId) return;

        const channel = supabase
            .channel(`work-order-item-notes:${workOrderId}`)
            .on(
                "postgres_changes",
                {
                    event: "INSERT",
                    schema: "public",
                    table: "work_order_item_notes",
                    filter: `work_order_id=eq.${workOrderId}`,
                },
                (payload) => {
                    const newNote = payload.new as WorkOrderItemNote;

                    setItemNotes((current) => {
                        if (current.some((entry) => entry.note_id === newNote.note_id)) {
                            return current;
                        }

                        return [...current, newNote].sort(
                            (a, b) =>
                                new Date(a.created_at).getTime() -
                                new Date(b.created_at).getTime()
                        );
                    });
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [workOrderId]);

    const googleMapsUrl = useMemo(() => {
        const addr = wo?.service_address?.trim();
        if (!addr) return null;
        return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;
    }, [wo?.service_address]);

    const canManageSiteReport =
        myRole === "tech" &&
        canOperate &&
        wo?.assigned_to === myUserId;
    const saveSiteReport = useCallback(async () => {
        if (!workOrderId || !wo?.company_id) return;

        if (!canManageSiteReport) {
            const message =
                myRole !== "tech"
                    ? "Only the assigned technician can update the site report."
                    : wo?.assigned_to !== myUserId
                      ? "This work order must be assigned to you before you can update the site report."
                      : !canOperate
                        ? "Start your shift in My Day before updating the site report."
                        : "You do not have permission to update the site report.";

            setErr(message);
            return;
        }

        setSavingSiteReport(true);

        try {
            const { error } = await supabase
                .from("work_orders")
                .update({
                    site_report: siteReportDraft.trim() || null,
                })
                .eq("work_order_id", workOrderId)
                .eq("company_id", wo.company_id);

            if (error) {
                setErr("Could not save site report: " + error.message);
                return;
            }

            await loadWorkOrder();
            setSiteReportSavedAt(Date.now());
        } finally {
            setSavingSiteReport(false);
        }
    }, [
        workOrderId,
        wo?.company_id,
        wo?.assigned_to,
        myRole,
        myUserId,
        canOperate,
        canManageSiteReport,
        siteReportDraft,
        loadWorkOrder,
    ]);
    const canManageItemExecution =
        isAdmin ||
        (
            myRole === "tech" &&
            canOperate &&
            wo?.assigned_to === myUserId
        );

    const itemExecutionBlockedReason =
        isAdmin || canManageItemExecution
            ? null
            : myRole === "viewer"
              ? "You have read-only access to work order items."
              : myRole === "tech" &&
                  wo?.assigned_to !== myUserId
                ? "This work order must be assigned to you before you can update completed quantities, notes, or extras."
                : myRole === "tech" && !canOperate
                  ? "Start your shift in My Day before updating completed quantities, notes, or extra items."
                  : "You do not have permission to update work order items.";

    const refreshItemsOnly = useCallback(async () => {
        if (!workOrderId) return;

        try {
            const itemRows = await loadItemsForWorkOrder();
            setItems(itemRows);

            if (woRef.current?.invoice_id) {
                await loadInvoiceStatus(woRef.current.invoice_id);
            }
        } catch (e: unknown) {
            setErr(`Could not reload items: ${e instanceof Error ? e.message : e}`);
        }
    }, [workOrderId, loadItemsForWorkOrder, loadInvoiceStatus]);

    const updateQtyDone = useCallback(
        async (itemId: string, newQtyDone: number | null) => {
            if (!isAdmin && !canManageItemExecution) {
                const message =
                    itemExecutionBlockedReason ??
                    "You do not have permission to update completed quantities.";

                setErr(message);
                return;
            }

            const current = items.find((x) => x.item_id === itemId);

            const hasPlanned =
                current?.qty_planned !== null && current?.qty_planned !== undefined;

            const plan = hasPlanned ? Number(current?.qty_planned ?? 0) : null;

            if (!isAdmin && hasPlanned) {
                const n = newQtyDone === null ? 0 : Number(newQtyDone);

                if (Number.isFinite(n) && plan !== null && n > plan) {
                    setErr(`This is a Planned item (Plan=${plan}). If you completed more, create an Extra item for the excess.`);
                    return;
                }
            }

            const { error } = await supabase
                .from("work_order_items")
                .update({ qty_done: newQtyDone })
                .eq("item_id", itemId);

            if (error) {
                setErr(`Could not save completed quantity: ${error.message}`);
                return;
            }

            await refreshItemsOnly();

            await syncDraftInvoiceIfNeeded();
        },
        [
            items,
            isAdmin,
            canManageItemExecution,
            itemExecutionBlockedReason,
            refreshItemsOnly,
            syncDraftInvoiceIfNeeded,
        ]
    );
    const saveItemNote = useCallback(
        async (itemId: string, note: string) => {
            if (!isAdmin && !canManageItemExecution) {
                const message =
                    itemExecutionBlockedReason ??
                    "You do not have permission to add item notes.";

                throw new Error(message);
            }

            const cleanNote = note.trim();

            if (!cleanNote) {
                throw new Error("Note cannot be empty.");
            }

            const { data, error } = await supabase.rpc(
                "add_work_order_item_note",
                {
                    p_item_id: itemId,
                    p_note: cleanNote,
                }
            );

            if (error) {
                throw new Error(error.message);
            }

            const createdNote = data as WorkOrderItemNote | null;

            if (createdNote) {
                setItemNotes((current) => {
                    if (current.some((entry) => entry.note_id === createdNote.note_id)) {
                        return current;
                    }

                    return [...current, createdNote].sort(
                        (a, b) =>
                            new Date(a.created_at).getTime() -
                            new Date(b.created_at).getTime()
                    );
                });
            }
        },
        [
            isAdmin,
            canManageItemExecution,
            itemExecutionBlockedReason,
        ]
    );

    const priceItem = useCallback(
        async (itemId: string) => {
            const newPrice = Number(priceDraft[itemId] ?? 0);

            setSavingPrice((s) => ({ ...s, [itemId]: true }));
            try {
                const { error } = await supabase
                    .from("work_order_items")
                    .update({
                        unit_price: newPrice,
                        taxable: true,
                        pending_pricing: false,
                        pricing_status: "priced",
                    })
                    .eq("item_id", itemId);

                if (error) {
                    setErr(`Could not update pricing: ${error.message}`);
                    return;
                }

                await syncDraftInvoiceIfNeeded();

                await refreshItemsOnly();

            } finally {
                setSavingPrice((s) => ({ ...s, [itemId]: false }));
            }
        },
        [priceDraft, refreshItemsOnly, syncDraftInvoiceIfNeeded]
    );
    const updateWorkOrderItem = useCallback(
        async (
            itemId: string,
            payload: {
                description: string;
                uom: string | null;
                qty_planned: number | null;
                unit_price: number | null;
                taxable: boolean;
            }
        ) => {
            if (invoiceIsLocked) {
                setErr("This work order is already invoiced and billing items are read-only.");
                return;
            }

            if (!isAdmin) {
                setErr("Only admin users can edit work order items.");
                return;
            }

            const description = String(payload.description ?? "").trim();

            if (!description) {
                setErr("Item description is required.");
                return;
            }

            const qtyPlanned =
                payload.qty_planned === null || payload.qty_planned === undefined
                    ? null
                    : Number(payload.qty_planned);

            if (qtyPlanned !== null && (!Number.isFinite(qtyPlanned) || qtyPlanned <= 0)) {
                setErr("Planned quantity must be greater than 0.");
                return;
            }

            const unitPrice =
                payload.unit_price === null || payload.unit_price === undefined
                    ? 0
                    : Number(payload.unit_price);

            if (!Number.isFinite(unitPrice) || unitPrice < 0) {
                setErr("Unit price must be 0 or greater.");
                return;
            }

            const cleanUom =
                typeof payload.uom === "string" && payload.uom.trim()
                    ? payload.uom.trim()
                    : null;

            const { error } = await supabase
                .from("work_order_items")
                .update({
                    description,
                    uom: cleanUom,
                    qty_planned: qtyPlanned,
                    unit_price: unitPrice,
                    taxable: Boolean(payload.taxable),
                    pending_pricing: false,
                    pricing_status: "priced",
                })
                .eq("item_id", itemId);

            if (error) {
                setErr(`Could not update item: ${error.message}`);
                return;
            }

            await syncDraftInvoiceIfNeeded();
            await refreshItemsOnly();
        },
        [invoiceIsLocked, isAdmin, refreshItemsOnly, syncDraftInvoiceIfNeeded]
    );
    const handleChangeStatus = useCallback(
        async (next: WorkOrderStatus) => {
            if (!wo) return;

            const canChange = canChangeWorkOrderStatus({
                userId: myUserId,
                isAdminOrOwner: isAdmin,
                role: myRole,
                canOperate,
                assignedTo: wo.assigned_to,
            });

            if (!canChange) {
                setErr(
                    isAdmin
                        ? "You do not have permission to change this Work Order."
                        : "To change status, the Work Order must be assigned to you and operational requirements must be met.",
                );
                return;
            }

            const { error } = await setWorkOrderStatus(wo.work_order_id, next);

            if (error) {
                setErr(`Could not change Work Order status: ${error.message}`);
                return;
            }

            await loadWorkOrder();
        },
        [wo, myUserId, isAdmin, myRole, canOperate, loadWorkOrder]
    );
    const handleAssignTech = useCallback(
        async (techId: string) => {
            if (!wo?.work_order_id) return;

            if (!isAdmin) {
                setErr("Only an owner or admin can assign technicians.");
                return;
            }

            const technicianExists = techMembers.some(
                (member) => member.user_id === techId && member.role === "tech"
            );

            if (!technicianExists) {
                setErr("Select an active technician from this company.");
                return;
            }

            const { error } = await supabase
                .from("work_orders")
                .update({ assigned_to: techId })
                .eq("work_order_id", wo.work_order_id);

            if (error) {
                setErr(`Could not assign technician: ${error.message}`);
                return;
            }

            await loadWorkOrder();
        },
        [wo?.work_order_id, isAdmin, techMembers, loadWorkOrder]
    );
    const saveCustomerInfo = useCallback(async () => {
        if (!workOrderId) return;

        setSavingCustomer(true);
        try {
            const payload = {
                customer_name: customerForm.customer_name.trim() || null,
                customer_email: customerForm.customer_email.trim() || null,
                customer_phone: customerForm.customer_phone.trim() || null,
                service_address: customerForm.service_address.trim() || null,
            };

            const { error } = await supabase
                .from("work_orders")
                .update(payload)
                .eq("work_order_id", workOrderId);

            if (error) {
                setErr("Could not save customer information: " + error.message);
                return;
            }

            await loadWorkOrder();
            setErr("");
            setPageSuccess("Customer information updated.");
        } finally {
            setSavingCustomer(false);
        }
    }, [workOrderId, customerForm, loadWorkOrder]);

    const totals = useMemo(() => {
        const sum = items.reduce((acc, it) => {
            const qtyPlannedRaw =
                it.qty_planned === null || it.qty_planned === undefined ? null : Number(it.qty_planned);

            const qtyDoneRaw =
                it.qty_done === null || it.qty_done === undefined ? null : Number(it.qty_done);

            const qtyToPrice =
                qtyPlannedRaw !== null
                    ? Number((qtyDoneRaw ?? qtyPlannedRaw) ?? 0)
                    : Number(qtyDoneRaw ?? 0);

            const unit = Number(it.unit_price ?? 0);
            return acc + qtyToPrice * unit;
        }, 0);

        return { sum };
    }, [items]);

    const onCreateItem = useCallback(async () => {
        setErr("");

        if (roleLoading) {
            setErr("Loading role... please try again in 1 second.");
            return;
        }

        if (!myRole) {
            setErr("We could not determine your role. Please refresh and try again.");
            return;
        }

        if (!canManageItemExecution) {
            const message =
                itemExecutionBlockedReason ??
                "You do not have permission to add an extra item.";

            setErr(message);
            return;
        }

        const desc = String(newItem.description ?? "").trim();
        if (!desc) {
            setErr("Descripción requerida");
            return;
        }

        if (!wo?.company_id) {
            setErr("WO sin company_id (no puedo crear items)");
            return;
        }

        const qty = Number(newItem.quantity ?? 1);
        if (!Number.isFinite(qty) || qty <= 0) {
            setErr("La cantidad debe ser mayor a 0.");
            return;
        }

        setSavingItem(true);
        try {
            const base = {
                company_id: wo.company_id,
                work_order_id: workOrderId,
                item_type: "service",
                description: desc,
                catalog_item_id: newItem.catalog_item_id ?? null,
                uom: newItem.uom ?? null,
            };

            const payload = isAdmin
                ? {
                    ...base,
                    qty_planned: qty,
                    qty_done: null,
                    unit_price: Number(newItem.unit_price ?? 0),
                    taxable: Boolean(newItem.taxable ?? true),
                    pending_pricing: false,
                    pricing_status: "priced",
                }
                : {
                    ...base,
                    qty_planned: null,
                    qty_done: qty,
                    unit_price: 0,
                    taxable: true,
                    pending_pricing: true,
                    pricing_status: "pending_pricing",
                };

            const { error } = await supabase.from("work_order_items").insert(payload);
            if (error) throw error;

            await syncDraftInvoiceIfNeeded();

            await refreshItemsOnly();

            setNewItem({
                description: "",
                quantity: 1,
                unit_price: 0,
                taxable: true,
                catalog_item_id: null,
                uom: null,
            });
            setShowForm(false);
        } catch (e: unknown) {
            const error =
                e && typeof e === "object"
                    ? (e as {
                        message?: string;
                        details?: string;
                        hint?: string;
                        code?: string;
                    })
                    : null;

            const message =
                error?.code === "42501"
                    ? !canManageItemExecution
                        ? itemExecutionBlockedReason ??
                          "You do not have permission to add an extra item."
                        : "You do not have permission to add this item."
                    : error?.message ||
                      error?.details ||
                      error?.hint ||
                      "The extra item could not be added. Please try again.";

            setErr(message);
        } finally {
            setSavingItem(false);
        }
    }, [
        roleLoading,
        myRole,
        newItem,
        wo,
        isAdmin,
        canOperate,
        canManageItemExecution,
        itemExecutionBlockedReason,
        workOrderId,
        refreshItemsOnly,
        syncDraftInvoiceIfNeeded,
    ]);


    const canManagePhotoEvidence =
        isAdmin ||
        (
            myRole === "tech" &&
            canOperate &&
            wo?.assigned_to === myUserId
        );

    const photoManagementBlockedReason =
        isAdmin || canManagePhotoEvidence
            ? null
            : myRole === "viewer"
              ? "You have read-only access to photo evidence."
              : myRole === "tech" &&
                  wo?.assigned_to !== myUserId
                ? "This work order must be assigned to you before you can add or delete photos."
                : myRole === "tech" && !canOperate
                  ? "Start your shift in My Day before adding or deleting photo evidence."
                  : "You do not have permission to manage photo evidence.";

    const uploadWorkOrderPhoto = useCallback(
        (
            file: File | null,
            category: "before" | "during" | "after"
        ) => {
            if (!canManagePhotoEvidence) {
                const message =
                    photoManagementBlockedReason ??
                    "You do not have permission to upload photos.";

                setPhotoError(message);
                return;
            }

            void handlePhotoUpload(file, category);
        },
        [
            canManagePhotoEvidence,
            photoManagementBlockedReason,
            handlePhotoUpload,
            setPhotoError,
        ]
    );

    const deleteWorkOrderPhoto = useCallback(
        (photo: {
            photo_id: string;
            category: "before" | "during" | "after";
            file_url: string;
            created_at?: string | null;
            uploaded_by?: string | null;
        }) => {
            if (!canManagePhotoEvidence) {
                const message =
                    photoManagementBlockedReason ??
                    "You do not have permission to delete photos.";

                setPhotoError(message);
                return;
            }

            void handleDeletePhoto(photo);
        },
        [
            canManagePhotoEvidence,
            photoManagementBlockedReason,
            handleDeletePhoto,
            setPhotoError,
        ]
    );

    return (
        <div
            style={{
                background: MR_THEME.colors.appBg,
                minHeight: "100vh",
                width: "100%",
            }}
        >
            <div
                style={{
                    padding: "28px clamp(14px, 4vw, 24px) 40px",
                    maxWidth: 1180,
                    width: "100%",
                    margin: "0 auto",
                    boxSizing: "border-box",
                }}
            >
                <WorkOrderDetailHeader
                    workOrderId={workOrderId}
                    title={wo?.job_type ?? "Work Order"}
                    myRole={myRole}
                    invoiceId={wo?.invoice_id}
                    invoiceStatus={invoiceStatus}
                    isAdmin={isAdmin}
                    syncingInvoice={syncingInvoice}
                    anyPendingPricing={anyPendingPricing}
                    hasInvoice={hasInvoice}
                    invoiceIsDraft={invoiceIsDraft}
                    prettyInvoiceStatus={prettyInvoiceStatus}
                    invoiceBadgeStyle={invoiceBadgeStyle}
                    onOpenInvoice={() => {
                        if (wo?.invoice_id) {
                            router.push(`/invoices/${wo.invoice_id}?fromWorkOrder=${workOrderId}`);
                        }
                    }}
                    onSyncInvoice={() => {
                        void onSyncInvoice();
                    }}
                    onBack={() => router.push("/work-orders")}
                    showForm={showForm}
                    onToggleForm={() => setShowForm((s) => !s)}
                />

                {commercialEstimateOrigin || commercialCustomerRequestOrigin ? (
                    <section
                        style={{
                            marginTop: 12,
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 12,
                            flexWrap: "wrap",
                            padding: "12px 14px",
                            border: "1px solid #bfdbfe",
                            borderRadius: MR_THEME.radius.card,
                            background: "#eff6ff",
                        }}
                    >
                        <div>
                            <div
                                style={{
                                    color: "#1d4ed8",
                                    fontSize: 11,
                                    fontWeight: 900,
                                    letterSpacing: 0.7,
                                    textTransform: "uppercase",
                                }}
                            >
                                Commercial origin
                            </div>

                            <div
                                style={{
                                    marginTop: 3,
                                    color: MR_THEME.colors.textPrimary,
                                    fontWeight: 850,
                                }}
                            >
                                {commercialEstimateOrigin
                                    ? `Created from Estimate ${commercialEstimateOrigin.estimate_number}`
                                    : `Created directly from Customer Request: ${commercialCustomerRequestOrigin?.request_title}`}
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                if (commercialEstimateOrigin) {
                                    router.push(
                                        `/estimates/${encodeURIComponent(
                                            commercialEstimateOrigin.estimate_id,
                                        )}`,
                                    );
                                    return;
                                }

                                if (commercialCustomerRequestOrigin) {
                                    router.push(
                                        `/customer-requests/${encodeURIComponent(
                                            commercialCustomerRequestOrigin.customer_request_id,
                                        )}`,
                                    );
                                }
                            }}
                            style={{
                                border: "1px solid #93c5fd",
                                borderRadius: MR_THEME.radius.control,
                                background: MR_THEME.colors.cardBg,
                                color: "#1d4ed8",
                                fontWeight: 900,
                                padding: "8px 12px",
                                cursor: "pointer",
                            }}
                        >
                            {commercialEstimateOrigin
                                ? "Open Estimate"
                                : "Open Customer Request"}
                        </button>
                    </section>
                ) : null}

                {loading ? <div style={{ marginTop: 10 }}>Loading...</div> : null}

                {err ? (
                    <div
                        style={{
                            marginTop: 6,
                            padding: 12,
                            borderRadius: 10,
                            border: "1px solid #f3caca",
                            background: "#fff5f5",
                            color: "#a40000",
                            fontWeight: 700,
                            whiteSpace: "pre-wrap",
                        }}
                    >
                        {err}
                    </div>
                ) : null}

                <PageFeedback type="success" message={pageSuccess} />
                {wo ? (
                    <div
                        style={{
                            marginTop: 14,
                        }}
                    >
                        <div
                            style={{
                                display: "grid",
                                gap: 10,
                            }}
                        >
                            {isChildWorkOrder ? (
                                <section
                                    style={{
                                        background: MR_THEME.colors.cardBg,
                                        border: `1px solid ${MR_THEME.colors.border}`,
                                        borderRadius: MR_THEME.radius.card,
                                        padding: 16,
                                        color: MR_THEME.colors.textSecondary,
                                        lineHeight: "21px",
                                        fontWeight: 750,
                                    }}
                                >
                                    This Work Order was created from a parent Work Order in a connected company.
                                    Execution is managed inside this company workspace. Parent pricing, invoice values,
                                    margins, and internal billing details are not shared here.
                                </section>
                            ) : null}

                            <WorkOrderCheckInBar
                                wo={wo}
                                checkIns={checkIns}
                                myUserId={myUserId}
                                canOperate={canOperate}
                                shiftLoading={shiftLoading}
                                onCheckInRecorded={async () => {
                                    const rows = await loadCheckIns();
                                    setCheckIns(rows);
                                }}
                            />

                            <WorkOrderSummarySection
                                wo={wo}
                                checkIns={checkIns}
                                googleMapsUrl={googleMapsUrl}
                                invoiceIsLocked={invoiceIsLocked}
                                invoiceStatus={invoiceStatus}
                                prettyInvoiceStatus={prettyInvoiceStatus}
                                myRole={myRole}
                                isAdmin={isAdmin}
                                myUserId={myUserId}
                                techMembers={techMembers}
                                onChangeStatus={handleChangeStatus}
                                onAssignTech={handleAssignTech}
                                onCheckInRecorded={async () => {
                                    const rows = await loadCheckIns();
                                    setCheckIns(rows);
                                }}
                                allowedStatuses={allowedStatusesForRole(myRole, wo.status)}
                                canChangeStatus={canChangeWorkOrderStatus({
                                    userId: myUserId,
                                    isAdminOrOwner: isAdmin,
                                    role: myRole,
                                    canOperate,
                                    assignedTo: wo.assigned_to,
                                })}
                                statusChangeReason={
                                    myRole !== "tech"
                                        ? null
                                        : wo.assigned_to !== myUserId
                                          ? "not_assigned"
                                          : !canOperate
                                            ? "no_shift"
                                            : null
                                }
                                assignedTechName={assignedTechName}
                            />

                            {!isChildWorkOrder &&
                            hasCommercialOrigin &&
                            isAdmin &&
                            wo.company_id ? (
                                <section
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns:
                                            "repeat(auto-fit, minmax(min(100%, 460px), 1fr))",
                                        gap: 12,
                                        alignItems: "start",
                                    }}
                                >
                                    <WorkOrderPartnerAssignmentCard
                                        providerCompanyId={wo.company_id}
                                        workOrderId={workOrderId}
                                        isAdmin={isAdmin}
                                        onActiveAssignmentChange={setHasActivePartnerAssignment}
                                    />

                                    <WorkOrderChildWorkOrderCard
                                        parentCompanyId={wo.company_id}
                                        parentWorkOrderId={workOrderId}
                                        parentWorkOrder={wo}
                                        parentItems={items}
                                        createdBy={myUserId}
                                        isAdmin={isAdmin}
                                    />
                                </section>
                            ) : null}
                            {isAdmin ? (
                                <WorkOrderCustomerSection
                                    customerForm={customerForm}
                                    customerId={wo?.customer_id ?? null}
                                    isAdmin={isAdmin}
                                />
                            ) : null}
                            <div
                                style={{
                                    paddingTop: 4,
                                }}
                            >
                                <WorkOrderItemsHeader
                                    itemsCount={items.length}
                                    showForm={showForm}
                                    setShowForm={setShowForm}
                                    invoiceIsLocked={
                                        invoiceIsLocked
                                    }
                                    canAddItem={
                                        canManageItemExecution
                                    }
                                    blockedReason={
                                        itemExecutionBlockedReason
                                    }
                                />

                                {showForm ? (
                                    <WorkOrderNewItemForm
                                        isAdmin={isAdmin}
                                        newItem={newItem}
                                        setNewItem={setNewItem}
                                        savingItem={savingItem}
                                        roleLoading={roleLoading}
                                        myRole={myRole}
                                        onCreateItem={onCreateItem}
                                        setShowForm={setShowForm}
                                        invoiceIsLocked={invoiceIsLocked}
                                        hasInvoice={hasInvoice}
                                        invoiceStatus={invoiceStatus}
                                    />
                                ) : null}

                                <WorkOrderItemsTable
                                    items={items}
                                    isAdmin={isAdmin}
                                    priceDraft={priceDraft}
                                    setPriceDraft={setPriceDraft}
                                    savingPrice={savingPrice}
                                    updateQtyDone={updateQtyDone}
                                    itemNotes={itemNotes}
                                    saveItemNote={saveItemNote}
                                    priceItem={priceItem}
                                    updateWorkOrderItem={updateWorkOrderItem}
                                    invoiceIsLocked={
                                        invoiceIsLocked
                                    }
                                    hasInvoice={hasInvoice}
                                    invoiceStatus={invoiceStatus}
                                    canUpdateExecution={
                                        canManageItemExecution
                                    }
                                    executionBlockedReason={
                                        itemExecutionBlockedReason
                                    }
                                />
                            </div>
                            {hasActivePartnerAssignment ? (
                                <section
                                    style={{
                                        border: `1px solid ${MR_THEME.colors.border}`,
                                        borderRadius: 18,
                                        background: "#f8fafc",
                                        padding: 16,
                                        boxShadow: "0 10px 24px rgba(15, 23, 42, 0.04)",
                                    }}
                                >
                                    <div
                                        style={{
                                            fontSize: 12,
                                            fontWeight: 900,
                                            color: MR_THEME.colors.textMuted,
                                            textTransform: "uppercase",
                                            letterSpacing: "0.08em",
                                            marginBottom: 6,
                                        }}
                                    >
                                        Partner execution active
                                    </div>
                                    <h2
                                        style={{
                                            margin: "0 0 6px",
                                            fontSize: 17,
                                            fontWeight: 900,
                                            color: MR_THEME.colors.textPrimary,
                                        }}
                                    >
                                        Review the partner package above
                                    </h2>
                                    <p
                                        style={{
                                            margin: 0,
                                            color: MR_THEME.colors.textSecondary,
                                            fontSize: 13,
                                            lineHeight: 1.45,
                                            maxWidth: 760,
                                        }}
                                    >
                                        This Work Order is being executed by a partner. Partner report,
                                        partner photo evidence, and approval are managed in Current
                                        partner assignments. The normal provider photo evidence and
                                        site report are not required for this partner-executed work.
                                    </p>
                                </section>
                            ) : (
                                <>
                            <WorkOrderPhotosSection
                                photos={photos}
                                activePhotoTab={activePhotoTab}
                                setActivePhotoTab={setActivePhotoTab}
                                onUploadPhoto={uploadWorkOrderPhoto}
                                onDeletePhoto={deleteWorkOrderPhoto}
                                onOpenPhoto={setSelectedPhotoId}
                                maxPhotosPerWorkOrder={
                                    maxPhotosPerWorkOrder
                                }
                                canManagePhotos={
                                    canManagePhotoEvidence
                                }
                                managementBlockedReason={
                                    photoManagementBlockedReason
                                }
                            />
                            {photoError ? (
                                <div
                                    style={{
                                        marginTop: -4,
                                        padding: "10px 12px",
                                        borderRadius: 10,
                                        border: "1px solid #fecaca",
                                        background: "#fff1f2",
                                        color: "#b91c1c",
                                        fontSize: 13,
                                        fontWeight: 700,
                                        lineHeight: 1.4,
                                    }}
                                >
                                    {photoError}
                                </div>
                            ) : null}
                            {isAdmin ? (
                                canPreviewWorkReport ? (
                                    <section
                                        style={{
                                            border: `1px solid ${MR_THEME.colors.border}`,
                                            borderRadius: 18,
                                            background: "#ffffff",
                                            padding: 18,
                                            boxShadow: "0 10px 24px rgba(15, 23, 42, 0.04)",
                                        }}
                                    >
                                        <div
                                            style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "flex-start",
                                                gap: 14,
                                                flexWrap: "wrap",
                                            }}
                                        >
                                            <div>
                                                <div
                                                    style={{
                                                        fontSize: 12,
                                                        fontWeight: 800,
                                                        color: MR_THEME.colors.textMuted,
                                                        textTransform: "uppercase",
                                                        letterSpacing: "0.08em",
                                                    }}
                                                >
                                                    Professional Work Report
                                                </div>

                                                <h2
                                                    style={{
                                                        margin: "4px 0 6px",
                                                        fontSize: 18,
                                                        fontWeight: 850,
                                                        color: MR_THEME.colors.textPrimary,
                                                        letterSpacing: "-0.02em",
                                                    }}
                                                >
                                                    Work Completion Report
                                                </h2>

                                                <p
                                                    style={{
                                                        margin: 0,
                                                        fontSize: 13,
                                                        color: MR_THEME.colors.textSecondary,
                                                        lineHeight: 1.45,
                                                        maxWidth: 560,
                                                    }}
                                                >
                                                    Generate a customer-facing report with services performed,
                                                    smart photo evidence, recommendations, and completion summary.
                                                </p>
                                            </div>

                                            <div
                                                style={{
                                                    display: "grid",
                                                    gridTemplateColumns: "1fr",
                                                    gap: 10,
                                                    width: "100%",
                                                    maxWidth: 360,
                                                }}
                                            >
                                                <a
                                                    href={`/work-orders/${encodeURIComponent(workOrderId)}/report/edit`}
                                                    style={{
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        justifyContent: "center",
                                                        minHeight: 40,
                                                        padding: "0 14px",
                                                        borderRadius: 12,
                                                        border: `1px solid ${MR_THEME.colors.border}`,
                                                        background: "#ffffff",
                                                        color: MR_THEME.colors.textPrimary,
                                                        fontSize: 13,
                                                        fontWeight: 800,
                                                        textDecoration: "none",
                                                        whiteSpace: "nowrap",
                                                        width: "100%",
                                                    }}
                                                >
                                                    Edit Report
                                                </a>

                                                <a
                                                    href={`/api/work-orders/${encodeURIComponent(workOrderId)}/report/html?mode=preview`}
                                                    style={{
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        justifyContent: "center",
                                                        minHeight: 40,
                                                        padding: "0 14px",
                                                        borderRadius: 12,
                                                        background: MR_THEME.colors.primary,
                                                        color: "#ffffff",
                                                        fontSize: 13,
                                                        fontWeight: 800,
                                                        textDecoration: "none",
                                                        whiteSpace: "nowrap",
                                                        width: "100%",
                                                        boxShadow: "0 8px 18px rgba(37, 99, 235, 0.18)",
                                                    }}
                                                >
                                                    Preview Report
                                                </a>
                                                <a
                                                    href={`/api/work-orders/${encodeURIComponent(workOrderId)}/report/pdf`}
                                                    style={{
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        justifyContent: "center",
                                                        minHeight: 40,
                                                        padding: "0 14px",
                                                        borderRadius: 12,
                                                        background: "#111827",
                                                        color: "#ffffff",
                                                        fontSize: 13,
                                                        fontWeight: 800,
                                                        textDecoration: "none",
                                                        whiteSpace: "nowrap",
                                                        width: "100%",
                                                        boxShadow: "0 8px 18px rgba(17, 24, 39, 0.16)",
                                                    }}
                                                >
                                                    Download PDF
                                                </a>
                                            </div>
                                        </div>
                                    </section>
                                ) : (
                                    <LockedFeatureCard
                                        eyebrow="Professional Work Reports™"
                                        title="Show your work. Get paid with confidence."
                                        description="Professional Work Reports are available on the Business plan. Upgrade to create customer-facing work completion reports with photo evidence, recommendations, completion statements, and professional PDF downloads."
                                        planLabel="Available on Business"
                                        ctaLabel="View current plan"
                                        ctaHref="/settings/company"
                                    />
                                )
                            ) : null}
                            <WorkOrderSiteReportSection
                                report={wo.site_report}
                                draft={siteReportDraft}
                                saving={savingSiteReport}
                                isTech={myRole === "tech"}
                                canEdit={canManageSiteReport}
                                lastSavedAt={siteReportSavedAt}
                                onChangeDraft={setSiteReportDraft}
                                onSave={saveSiteReport}
                            />
                                </>
                            )}


                            <WorkOrderCheckInsSection checkIns={checkIns} />

                        </div>
                    </div>
                ) : null
                }

                <ConfirmDialog
                    open={showZeroPriceInvoiceConfirm}
                    title="Generate Invoice with $0 Items?"
                    message="This Work Order contains one or more items with a unit price of $0. Those items will be included in the invoice at $0. Do you want to continue?"
                    confirmLabel="Generate Invoice"
                    busy={syncingInvoice}
                    showIrreversibleWarning={false}
                    onCancel={() => {
                        if (syncingInvoice) return;
                        setShowZeroPriceInvoiceConfirm(false);
                    }}
                    onConfirm={() => {
                        if (syncingInvoice) return;
                        setShowZeroPriceInvoiceConfirm(false);
                        void onSyncInvoice(true);
                    }}
                />

                <PhotoPreviewModal
                    selectedPhoto={selectedPhoto}
                    selectedPhotoGroup={selectedPhotoGroup}
                    selectedPhotoIndex={selectedPhotoIndex}
                    onClose={closePhotoPreview}
                    onPrevious={showPreviousPhoto}
                    onNext={showNextPhoto}
                    onTouchStart={handlePhotoTouchStart}
                    onTouchMove={handlePhotoTouchMove}
                    onTouchEnd={handlePhotoTouchEnd}
                />
            </div>
        </div>
    );
}
