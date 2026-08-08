"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useActiveCompany } from "../../../../hooks/useActiveCompany";
import { useAuthState } from "../../../../hooks/useAuthState";
import { MR_THEME } from "../../../../lib/theme";
import { supabase } from "../../../../lib/supabaseClient";
import {
  convertCustomerRequestToWorkOrder,
  fetchCustomerRequestById,
  type CustomerRequestRow,
  type CustomerRequestWorkOrderConversionResult,
  type CustomerRequestStatus,
} from "../../../../lib/supabase/customerRequests";
import { insertEstimate } from "../../../../lib/supabase/estimates";
import PageFeedback from "@/components/ui/PageFeedback";

const CUSTOMER_REQUEST_ACCESS_ROLES = ["owner", "admin", "office_staff", "viewer"];
const CUSTOMER_REQUEST_WRITE_ROLES = ["owner", "admin", "office_staff"];

type LinkedEstimateSummary = {
  estimate_id: string;
  estimate_number: string | null;
  status: string | null;
  total_amount: number | null;
  created_at: string | null;
};

type CustomerRequestActivity = {
  activity_id: string;
  company_id: string;
  customer_request_id: string;
  actor_user_id: string | null;
  actor_name: string;
  actor_role: string;
  action: string;
  from_status: string | null;
  to_status: string | null;
  message: string | null;
  created_at: string;
};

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

function statusLabel(status: string) {
  return status.replaceAll("_", " ").toUpperCase();
}

function priorityLabel(priority: string) {
  return priority.toUpperCase();
}

function activityActionLabel(action: string) {
  if (action === "note") return "Note";
  if (action === "under_review") return "Marked Under Review";
  if (action === "needs_more_info") return "Needs More Info";
  if (action === "accepted") return "Accepted Request";
  if (action === "rejected") return "Rejected / Closed";
  if (action === "cancelled") return "Cancelled";
  if (action === "legacy_provider_note") return "Previous provider note";
  if (action === "legacy_rejection_reason") return "Previous rejection reason";
  return action.replaceAll("_", " ");
}

function activityRoleLabel(role: string) {
  if (role === "owner") return "Owner";
  if (role === "admin") return "Admin";
  if (role === "office_staff") return "Office staff";
  if (role === "viewer") return "Viewer";
  if (role === "legacy") return "Legacy";
  return role.replaceAll("_", " ");
}

function actionEditorTitle(status: CustomerRequestStatus) {
  if (status === "needs_more_info") return "Request more information";
  if (status === "rejected") return "Reject / Close request";
  if (status === "accepted") return "Accept request";
  if (status === "under_review") return "Mark under review";
  if (status === "cancelled") return "Cancel request";
  return "Update request";
}

function actionEditorPlaceholder(status: CustomerRequestStatus) {
  if (status === "needs_more_info") {
    return "Describe exactly what information is missing...";
  }

  if (status === "rejected") {
    return "Explain why this request is being rejected or closed...";
  }

  if (status === "accepted") {
    return "Optional note about the acceptance...";
  }

  if (status === "under_review") {
    return "Optional note about what is being reviewed...";
  }

  return "Add an optional note...";
}

export default function CustomerRequestDetailPage() {
  const router = useRouter();
  const params = useParams();

  const customerRequestId =
    typeof params?.customerRequestId === "string"
      ? params.customerRequestId
      : Array.isArray(params?.customerRequestId)
        ? params.customerRequestId[0]
        : "";

  const { user, authLoading } = useAuthState();
  const { companyId, companyName, myRole, isLoadingCompany } = useActiveCompany();

  const [request, setRequest] = useState<CustomerRequestRow | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingStatus, setSavingStatus] = useState<CustomerRequestStatus | null>(null);
  const [creatingWorkOrder, setCreatingWorkOrder] = useState(false);
  const [creatingEstimate, setCreatingEstimate] = useState(false);
  const [pageError, setPageError] = useState("");
  const [convertedWorkOrderNumber, setConvertedWorkOrderNumber] = useState<string | null>(null);
  const [linkedEstimate, setLinkedEstimate] = useState<LinkedEstimateSummary | null>(null);
  const [activity, setActivity] = useState<CustomerRequestActivity[]>([]);
  const [actionMessage, setActionMessage] = useState("");
  const [pendingAction, setPendingAction] = useState<CustomerRequestStatus | null>(null);
  const [actionError, setActionError] = useState("");
  const [showFullHistory, setShowFullHistory] = useState(false);
  const [addingNote, setAddingNote] = useState(false);
  const [noteMessage, setNoteMessage] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState("");
  const [isCompactDesktop, setIsCompactDesktop] = useState(false);

  const canAccessCustomerRequests = useMemo(() => {
    return !!myRole && CUSTOMER_REQUEST_ACCESS_ROLES.includes(myRole);
  }, [myRole]);

  const canUpdateCustomerRequests = useMemo(() => {
    return !!myRole && CUSTOMER_REQUEST_WRITE_ROLES.includes(myRole);
  }, [myRole]);

  const convertedWorkOrderLabel =
    convertedWorkOrderNumber || request?.converted_work_order_id || "—";

  const activityNewestFirst = useMemo(
    () =>
      [...activity].sort(
        (a, b) =>
          new Date(b.created_at).getTime() -
          new Date(a.created_at).getTime(),
      ),
    [activity],
  );

  const visibleActivity = showFullHistory
    ? activityNewestFirst
    : activityNewestFirst.slice(0, 3);

  const loadActivity = useCallback(async () => {
    if (!customerRequestId) return [] as CustomerRequestActivity[];

    const { data, error } = await supabase
      .from("customer_request_activity")
      .select(
        "activity_id, company_id, customer_request_id, actor_user_id, actor_name, actor_role, action, from_status, to_status, message, created_at",
      )
      .eq("customer_request_id", customerRequestId)
      .order("created_at", { ascending: true });

    if (error) throw error;

    return (data || []) as CustomerRequestActivity[];
  }, [customerRequestId]);

  const loadRequest = useCallback(async () => {
    if (!customerRequestId) return;

    setLoading(true);
    setPageError("");

    try {
      const { data, error } = await fetchCustomerRequestById(customerRequestId);

      if (error) throw error;

      const typedRequest = data as unknown as CustomerRequestRow;

      setRequest(typedRequest);

      const activityRows = await loadActivity();
      setActivity(activityRows);

      const { data: estimateRows, error: estimateError } = await supabase
        .from("estimates")
        .select("estimate_id, estimate_number, status, total_amount, created_at")
        .eq("source_customer_request_id", typedRequest.customer_request_id)
        .order("created_at", { ascending: false })
        .limit(1);

      if (estimateError) {
        console.warn("Could not load linked Estimate", estimateError);
        setLinkedEstimate(null);
      } else {
        setLinkedEstimate(((estimateRows || [])[0] as LinkedEstimateSummary | undefined) || null);
      }

      if (typedRequest.converted_work_order_id) {
        const { data: workOrderRow, error: workOrderError } = await supabase
          .from("work_orders")
          .select("work_order_number")
          .eq("work_order_id", typedRequest.converted_work_order_id)
          .maybeSingle();

        if (workOrderError) {
          console.warn("Could not load converted Work Order number", workOrderError);
          setConvertedWorkOrderNumber(null);
        } else {
          setConvertedWorkOrderNumber((workOrderRow as any)?.work_order_number ?? null);
        }
      } else {
        setConvertedWorkOrderNumber(null);
      }
    } catch (error: any) {
      console.error("Error loading customer request:", error);
      setPageError(error.message || "Error loading customer request");
      setRequest(null);
      setActivity([]);
      setLinkedEstimate(null);
    } finally {
      setLoading(false);
    }
  }, [customerRequestId, loadActivity]);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      router.replace("/auth");
      return;
    }

    if (isLoadingCompany) return;

    if (!canAccessCustomerRequests) {
      router.replace("/work-orders");
      return;
    }
  }, [authLoading, user, isLoadingCompany, canAccessCustomerRequests, router]);

  useEffect(() => {
    if (!customerRequestId) return;
    if (!canAccessCustomerRequests) return;

    queueMicrotask(() => {
      void loadRequest();
    });
  }, [customerRequestId, canAccessCustomerRequests, loadRequest]);

  useEffect(() => {
    if (!customerRequestId) return;
    if (!canAccessCustomerRequests) return;

    const channel = supabase
      .channel(`customer-request-activity:${customerRequestId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "customer_request_activity",
          filter: `customer_request_id=eq.${customerRequestId}`,
        },
        (payload) => {
          const newActivity = payload.new as CustomerRequestActivity;

          setActivity((current) => {
            if (
              current.some(
                (entry) =>
                  entry.activity_id === newActivity.activity_id,
              )
            ) {
              return current;
            }

            return [...current, newActivity].sort(
              (a, b) =>
                new Date(a.created_at).getTime() -
                new Date(b.created_at).getTime(),
            );
          });

          void loadRequest();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [customerRequestId, canAccessCustomerRequests, loadRequest]);

  useEffect(() => {
    const checkViewport = () => {
      setIsCompactDesktop(window.innerWidth >= 900);
    };

    checkViewport();
    window.addEventListener("resize", checkViewport);

    return () => {
      window.removeEventListener("resize", checkViewport);
    };
  }, []);

  function openStatusAction(status: CustomerRequestStatus) {
    setAddingNote(false);
    setNoteMessage("");
    setNoteError("");
    setPendingAction(status);
    setActionMessage("");
    setActionError("");
  }

  function closeStatusAction() {
    if (savingStatus) return;

    setPendingAction(null);
    setActionMessage("");
    setActionError("");
  }

  function openNoteEditor() {
    setPendingAction(null);
    setActionMessage("");
    setActionError("");
    setAddingNote(true);
    setNoteMessage("");
    setNoteError("");
  }

  function closeNoteEditor() {
    if (savingNote) return;

    setAddingNote(false);
    setNoteMessage("");
    setNoteError("");
  }

  async function handleAddNote() {
    if (!request) return;

    const cleanMessage = noteMessage.trim();

    if (!cleanMessage) {
      setNoteError("Write a note before saving.");
      return;
    }

    setSavingNote(true);
    setNoteError("");

    try {
      const { data, error } = await supabase.rpc(
        "add_customer_request_note",
        {
          p_customer_request_id: request.customer_request_id,
          p_message: cleanMessage,
        },
      );

      if (error) throw error;

      const createdActivity =
        data as CustomerRequestActivity | null;

      if (createdActivity) {
        setActivity((current) => {
          if (
            current.some(
              (entry) =>
                entry.activity_id === createdActivity.activity_id,
            )
          ) {
            return current;
          }

          return [...current, createdActivity];
        });
      }

      setAddingNote(false);
      setNoteMessage("");
      setNoteError("");
    } catch (error: any) {
      console.error("Error adding Customer Request note:", error);
      setNoteError(
        error.message || "Could not save the note.",
      );
    } finally {
      setSavingNote(false);
    }
  }

  async function handleStatusUpdate(status: CustomerRequestStatus) {
    if (!request) return;

    const cleanMessage = actionMessage.trim();

    if (status === "needs_more_info" && !cleanMessage) {
      setActionError("Describe what information is needed.");
      return;
    }

    if (status === "rejected" && !cleanMessage) {
      setActionError("A rejection reason is required.");
      return;
    }

    setSavingStatus(status);
    setActionError("");

    try {
      const { data, error } = await supabase.rpc(
        "transition_customer_request",
        {
          p_customer_request_id: request.customer_request_id,
          p_status: status,
          p_message: cleanMessage || null,
        },
      );

      if (error) throw error;

      const createdActivity =
        data as CustomerRequestActivity | null;

      if (createdActivity) {
        setActivity((current) => {
          if (
            current.some(
              (entry) =>
                entry.activity_id === createdActivity.activity_id,
            )
          ) {
            return current;
          }

          return [...current, createdActivity].sort(
            (a, b) =>
              new Date(a.created_at).getTime() -
              new Date(b.created_at).getTime(),
          );
        });
      }

      await loadRequest();

      setPendingAction(null);
      setActionMessage("");
    } catch (error: any) {
      console.error(
        "Error updating customer request status:",
        error,
      );
      setActionError(
        error.message || "Error updating customer request status",
      );
    } finally {
      setSavingStatus(null);
    }
  }

  async function handleCreateWorkOrderFromRequest() {
    if (!request) return;
    setPageError("");

    if (request.converted_work_order_id) {
      router.push(
        `/work-orders/${encodeURIComponent(
          request.converted_work_order_id,
        )}`,
      );
      return;
    }

    if (request.status !== "accepted") {
      setPageError("Accept the customer request before creating a Work Order.");
      return;
    }

    setCreatingWorkOrder(true);

    try {
      const { data, error } =
        await convertCustomerRequestToWorkOrder(
          request.customer_request_id,
        );

      if (error) throw error;

      const result =
        data as CustomerRequestWorkOrderConversionResult | null;

      if (!result?.work_order_id) {
        throw new Error(
          "Customer Request was converted but no Work Order ID was returned.",
        );
      }

      setConvertedWorkOrderNumber(
        result.work_order_number ?? null,
      );

      setRequest((current) =>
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
        "Error creating Work Order from customer request:",
        error,
      );
      setPageError(error.message || "Error creating Work Order from customer request");
    } finally {
      setCreatingWorkOrder(false);
    }
  }

  async function handleCreateEstimateFromRequest() {
    if (!request) return;
    setPageError("");

    const activeCompanyId = request.company_id || companyId;

    if (!activeCompanyId) {
      setPageError("No active company selected.");
      return;
    }

    if (request.status !== "accepted") {
      setPageError("Accept the customer request before creating an Estimate / Quote.");
      return;
    }

    if (linkedEstimate?.estimate_id) {
      router.push(`/estimates/${encodeURIComponent(linkedEstimate.estimate_id)}`);
      return;
    }

    setCreatingEstimate(true);

    try {
      const customerName =
        request.customers?.name ||
        request.customer_contact_name ||
        null;

      const serviceAddress =
        request.locations?.address ||
        request.service_address ||
        null;

      const { data: createdEstimate, error: createError } = await insertEstimate({
        company_id: activeCompanyId,
        customer_id: request.customer_id || null,
        location_id: request.location_id || null,
        source_customer_request_id: request.customer_request_id,
        title: request.request_title,
        description: request.request_description || request.request_title,
        priority: request.priority || "medium",
        customer_name: customerName,
        customer_phone: request.customers?.phone || request.customer_contact_phone || null,
        customer_email: request.customers?.email || request.customer_contact_email || null,
        site_label: request.locations?.label || request.site_label || null,
        service_address: serviceAddress,
        requested_for: request.requested_for || null,
        internal_notes: null,
      });

      if (createError) throw createError;

      const estimateId = createdEstimate?.estimate_id;

      if (!estimateId) {
        throw new Error("Estimate was created but no ID was returned.");
      }

      setLinkedEstimate({
        estimate_id: estimateId,
        estimate_number: createdEstimate?.estimate_number ?? null,
        status: createdEstimate?.status ?? "draft",
        total_amount: createdEstimate?.total_amount ?? 0,
        created_at: createdEstimate?.created_at ?? null,
      });

      router.push(`/estimates/${encodeURIComponent(estimateId)}`);
    } catch (error: any) {
      console.error("Error creating Estimate from customer request:", error);
      setPageError(error.message || "Error creating Estimate from customer request");
    } finally {
      setCreatingEstimate(false);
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
        <div style={{ color: MR_THEME.colors.textSecondary }}>
          Loading customer request...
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
        <section
          style={{
            border: `1px solid ${MR_THEME.colors.border}`,
            borderRadius: MR_THEME.radius.card,
            background: MR_THEME.colors.cardBg,
            boxShadow: MR_THEME.shadows.card,
            padding: 16,
            display: "grid",
            gap: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 12,
              alignItems: "flex-start",
              flexWrap: "wrap",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 12,
                  textTransform: "uppercase",
                  letterSpacing: 1,
                  color: MR_THEME.colors.primary,
                  fontWeight: 800,
                  marginBottom: 6,
                }}
              >
                Customer Request Detail
              </div>

              <h1
                style={{
                  ...MR_THEME.typography.pageTitle,
                  margin: 0,
                  color: MR_THEME.colors.textPrimary,
                }}
              >
                {request?.request_title || "Customer Request"}
              </h1>

              <div
                style={{
                  marginTop: 6,
                  color: MR_THEME.colors.textSecondary,
                  fontSize: 14,
                  lineHeight: 1.5,
                  fontWeight: 600,
                }}
              >
                Review customer intake before creating a Work Order.
                {companyName ? ` Active company: ${companyName}.` : ""}
              </div>
            </div>

            <Link
              href="/customer-requests"
              style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: 999,
                background: "white",
                color: MR_THEME.colors.textPrimary,
                fontWeight: 800,
                padding: "10px 14px",
                textDecoration: "none",
              }}
            >
              Back to Requests
            </Link>
          </div>
        </section>

        {loading ? (
          <section
            style={{
              border: `1px solid ${MR_THEME.colors.border}`,
              borderRadius: MR_THEME.radius.card,
              background: MR_THEME.colors.cardBg,
              boxShadow: MR_THEME.shadows.card,
              padding: 16,
              color: MR_THEME.colors.textSecondary,
            }}
          >
            Loading request...
          </section>
        ) : !request ? (
          <section
            style={{
              border: `1px solid ${MR_THEME.colors.border}`,
              borderRadius: MR_THEME.radius.card,
              background: MR_THEME.colors.cardBg,
              boxShadow: MR_THEME.shadows.card,
              padding: 16,
              color: MR_THEME.colors.textSecondary,
            }}
          >
            Customer request not found.
          </section>
        ) : (
          <>
            <section
              style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: MR_THEME.radius.card,
                background: MR_THEME.colors.cardBg,
                boxShadow: MR_THEME.shadows.card,
                padding: 16,
                display: "grid",
                gap: 14,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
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
                    {request.request_title}
                  </h2>

                  <div
                    style={{
                      marginTop: 6,
                      color: MR_THEME.colors.textSecondary,
                      fontSize: 14,
                      fontWeight: 700,
                    }}
                  >
                    {request.customers?.name || request.customer_contact_name || "No customer"} ·{" "}
                    {request.locations?.label || request.site_label || request.service_address || "No location"}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <span
                    style={{
                      borderRadius: 999,
                      background: "#EEF2FF",
                      color: "#3730A3",
                      fontSize: 12,
                      fontWeight: 900,
                      padding: "6px 8px",
                    }}
                  >
                    {statusLabel(request.status)}
                  </span>

                  <span
                    style={{
                      borderRadius: 999,
                      background: "#F8FAFC",
                      color: MR_THEME.colors.textPrimary,
                      border: `1px solid ${MR_THEME.colors.border}`,
                      fontSize: 12,
                      fontWeight: 900,
                      padding: "6px 8px",
                    }}
                  >
                    {priorityLabel(request.priority)}
                  </span>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isCompactDesktop ? "1fr 1fr" : "1fr",
                  gap: 12,
                }}
              >
                <InfoBlock label="Customer" value={request.customers?.name || request.customer_contact_name || "—"} />
                <InfoBlock label="Location" value={request.locations?.label || request.site_label || "—"} />
                <InfoBlock label="Service address" value={request.locations?.address || request.service_address || "—"} />
                <InfoBlock label="Submitted" value={formatDateTime(request.submitted_at)} />
                <InfoBlock label="Reviewed" value={formatDateTime(request.reviewed_at)} />
                <InfoBlock label="Converted Work Order" value={convertedWorkOrderLabel} />
              </div>

              <div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 900,
                    textTransform: "uppercase",
                    letterSpacing: 0.6,
                    color: MR_THEME.colors.textMuted,
                    marginBottom: 6,
                  }}
                >
                  Description
                </div>

                <div
                  style={{
                    color: MR_THEME.colors.textPrimary,
                    fontSize: 14,
                    lineHeight: 1.6,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {request.request_description || "—"}
                </div>
              </div>
            </section>

            {canUpdateCustomerRequests ? (
              <section
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.card,
                  background: MR_THEME.colors.cardBg,
                  boxShadow: MR_THEME.shadows.card,
                  padding: 16,
                  display: "grid",
                  gap: 12,
                }}
              >
                <h2
                  style={{
                    margin: 0,
                    color: MR_THEME.colors.textPrimary,
                    fontSize: 18,
                  }}
                >
                  Provider Review
                </h2>

                <div
                  style={{
                    display: "grid",
                    gap: 10,
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 900,
                        textTransform: "uppercase",
                        letterSpacing: 0.7,
                        color: MR_THEME.colors.textMuted,
                        marginBottom: 4,
                      }}
                    >
                      Request activity
                    </div>

                    <div
                      style={{
                        color: MR_THEME.colors.textSecondary,
                        fontSize: 13,
                        lineHeight: 1.45,
                      }}
                    >
                      Review decisions and notes are recorded with the person and time they were made.
                    </div>
                  </div>

                  {activity.length > 0 ? (
                    <div
                      style={{
                        display: "grid",
                        gap: 8,
                      }}
                    >
                      {visibleActivity.map((entry) => (
                        <div
                          key={entry.activity_id}
                          style={{
                            border: `1px solid ${MR_THEME.colors.border}`,
                            borderRadius: 12,
                            background: "#F8FAFC",
                            padding: "10px 12px",
                            display: "grid",
                            gap: 5,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              flexWrap: "wrap",
                              alignItems: "center",
                              fontSize: 11,
                              color: MR_THEME.colors.textMuted,
                            }}
                          >
                            <strong
                              style={{
                                color: MR_THEME.colors.textPrimary,
                                fontSize: 12,
                              }}
                            >
                              {entry.actor_name}
                            </strong>

                            <span>·</span>

                            <span>
                              {activityRoleLabel(entry.actor_role)}
                            </span>

                            <span>·</span>

                            <span>
                              {formatDateTime(entry.created_at)}
                            </span>
                          </div>

                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 900,
                              color:
                                entry.action === "rejected" ||
                                entry.action === "legacy_rejection_reason"
                                  ? "#991B1B"
                                  : entry.action === "accepted"
                                    ? "#166534"
                                    : MR_THEME.colors.textPrimary,
                            }}
                          >
                            {activityActionLabel(entry.action)}
                          </div>

                          {entry.from_status &&
                          entry.to_status &&
                          entry.from_status !== entry.to_status ? (
                            <div
                              style={{
                                fontSize: 11,
                                color: MR_THEME.colors.textMuted,
                              }}
                            >
                              {statusLabel(entry.from_status)}
                              {" → "}
                              {statusLabel(entry.to_status)}
                            </div>
                          ) : null}

                          {entry.message ? (
                            <div
                              style={{
                                whiteSpace: "pre-wrap",
                                overflowWrap: "anywhere",
                                fontSize: 13,
                                lineHeight: 1.5,
                                color: MR_THEME.colors.textSecondary,
                              }}
                            >
                              {entry.message}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      style={{
                        border: `1px dashed ${MR_THEME.colors.border}`,
                        borderRadius: 12,
                        background: "#F8FAFC",
                        padding: 12,
                        color: MR_THEME.colors.textMuted,
                        fontSize: 13,
                      }}
                    >
                      No review activity has been recorded yet.
                    </div>
                  )}

                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      alignItems: "center",
                      flexWrap: "wrap",
                    }}
                  >
                    {activity.length > 3 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setShowFullHistory((current) => !current)
                        }
                        style={{
                          border: "none",
                          background: "transparent",
                          color: MR_THEME.colors.primary,
                          padding: 0,
                          fontSize: 12,
                          fontWeight: 900,
                          cursor: "pointer",
                        }}
                      >
                        {showFullHistory
                          ? "Show less"
                          : `View full history (${activity.length})`}
                      </button>
                    ) : null}

                    {canUpdateCustomerRequests && !addingNote ? (
                      <button
                        type="button"
                        disabled={!!savingStatus}
                        onClick={openNoteEditor}
                        style={{
                          border: `1px solid ${MR_THEME.colors.border}`,
                          borderRadius: 999,
                          background: "#FFFFFF",
                          color: MR_THEME.colors.textPrimary,
                          padding: "8px 12px",
                          fontSize: 12,
                          fontWeight: 900,
                          cursor: savingStatus
                            ? "not-allowed"
                            : "pointer",
                          opacity: savingStatus ? 0.7 : 1,
                        }}
                      >
                        + Add note
                      </button>
                    ) : null}
                  </div>

                  {addingNote ? (
                    <div
                      style={{
                        border: `1px solid ${MR_THEME.colors.border}`,
                        borderRadius: 14,
                        background: "#FFFFFF",
                        padding: 14,
                        display: "grid",
                        gap: 10,
                        boxShadow: "0 8px 20px rgba(15, 23, 42, 0.05)",
                      }}
                    >
                      <div>
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 900,
                            color: MR_THEME.colors.textPrimary,
                          }}
                        >
                          Add follow-up note
                        </div>

                        <div
                          style={{
                            marginTop: 3,
                            fontSize: 12,
                            color: MR_THEME.colors.textSecondary,
                            lineHeight: 1.4,
                          }}
                        >
                          Add context or an update without changing the request status.
                        </div>
                      </div>

                      <textarea
                        autoFocus
                        value={noteMessage}
                        disabled={savingNote}
                        onChange={(event) => {
                          setNoteMessage(event.target.value);

                          if (noteError) {
                            setNoteError("");
                          }
                        }}
                        rows={4}
                        placeholder="Add a follow-up note..."
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          padding: 10,
                          borderRadius: 10,
                          border: `1px solid ${
                            noteError
                              ? "#DC2626"
                              : MR_THEME.colors.border
                          }`,
                          resize: "vertical",
                          color: MR_THEME.colors.textPrimary,
                          background: "#FFFFFF",
                          fontSize: 13,
                          lineHeight: 1.5,
                        }}
                      />

                      {noteError ? (
                        <div
                          role="alert"
                          style={{
                            color: "#B91C1C",
                            fontSize: 12,
                            fontWeight: 800,
                          }}
                        >
                          {noteError}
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
                          disabled={
                            savingNote ||
                            !noteMessage.trim()
                          }
                          onClick={() => void handleAddNote()}
                          style={{
                            border: `1px solid ${MR_THEME.colors.primary}`,
                            borderRadius: 10,
                            background: MR_THEME.colors.primary,
                            color: "#FFFFFF",
                            padding: "9px 14px",
                            fontWeight: 900,
                            cursor:
                              savingNote || !noteMessage.trim()
                                ? "not-allowed"
                                : "pointer",
                            opacity:
                              savingNote || !noteMessage.trim()
                                ? 0.65
                                : 1,
                          }}
                        >
                          {savingNote ? "Saving..." : "Save note"}
                        </button>

                        <button
                          type="button"
                          disabled={savingNote}
                          onClick={closeNoteEditor}
                          style={{
                            border: `1px solid ${MR_THEME.colors.border}`,
                            borderRadius: 10,
                            background: "#FFFFFF",
                            color: MR_THEME.colors.textPrimary,
                            padding: "9px 14px",
                            fontWeight: 800,
                            cursor: savingNote
                              ? "not-allowed"
                              : "pointer",
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {pendingAction ? (
                    <div
                      style={{
                        border: `1px solid ${MR_THEME.colors.border}`,
                        borderRadius: 14,
                        background: "#FFFFFF",
                        padding: 14,
                        display: "grid",
                        gap: 10,
                        boxShadow: "0 8px 20px rgba(15, 23, 42, 0.05)",
                      }}
                    >
                      <div>
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 900,
                            color: MR_THEME.colors.textPrimary,
                          }}
                        >
                          {actionEditorTitle(pendingAction)}
                        </div>

                        <div
                          style={{
                            marginTop: 3,
                            fontSize: 12,
                            color: MR_THEME.colors.textSecondary,
                            lineHeight: 1.4,
                          }}
                        >
                          {pendingAction === "needs_more_info"
                            ? "A note is required so the team knows exactly what information is missing."
                            : pendingAction === "rejected"
                              ? "A reason is required before closing the request."
                              : "You may add an optional note to this decision."}
                        </div>
                      </div>

                      <textarea
                        autoFocus
                        value={actionMessage}
                        disabled={!!savingStatus}
                        onChange={(event) => {
                          setActionMessage(event.target.value);

                          if (actionError) {
                            setActionError("");
                          }
                        }}
                        rows={4}
                        placeholder={actionEditorPlaceholder(pendingAction)}
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          padding: 10,
                          borderRadius: 10,
                          border: `1px solid ${
                            actionError
                              ? "#DC2626"
                              : MR_THEME.colors.border
                          }`,
                          resize: "vertical",
                          color: MR_THEME.colors.textPrimary,
                          background: "#FFFFFF",
                          fontSize: 13,
                          lineHeight: 1.5,
                        }}
                      />

                      {actionError ? (
                        <div
                          role="alert"
                          style={{
                            color: "#B91C1C",
                            fontSize: 12,
                            fontWeight: 800,
                          }}
                        >
                          {actionError}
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
                          disabled={
                            !!savingStatus ||
                            (
                              (
                                pendingAction === "needs_more_info" ||
                                pendingAction === "rejected"
                              ) &&
                              !actionMessage.trim()
                            )
                          }
                          onClick={() =>
                            void handleStatusUpdate(pendingAction)
                          }
                          style={{
                            border: `1px solid ${
                              pendingAction === "rejected"
                                ? "#DC2626"
                                : MR_THEME.colors.primary
                            }`,
                            borderRadius: 10,
                            background:
                              pendingAction === "rejected"
                                ? "#DC2626"
                                : MR_THEME.colors.primary,
                            color: "#FFFFFF",
                            padding: "9px 14px",
                            fontWeight: 900,
                            cursor: savingStatus
                              ? "not-allowed"
                              : "pointer",
                            opacity: savingStatus ? 0.7 : 1,
                          }}
                        >
                          {savingStatus === pendingAction
                            ? "Saving..."
                            : pendingAction === "needs_more_info"
                              ? "Save & Request Info"
                              : pendingAction === "rejected"
                                ? "Save & Close"
                                : pendingAction === "accepted"
                                  ? "Confirm Acceptance"
                                  : "Save Review"}
                        </button>

                        <button
                          type="button"
                          disabled={!!savingStatus}
                          onClick={closeStatusAction}
                          style={{
                            border: `1px solid ${MR_THEME.colors.border}`,
                            borderRadius: 10,
                            background: "#FFFFFF",
                            color: MR_THEME.colors.textPrimary,
                            padding: "9px 14px",
                            fontWeight: 800,
                            cursor: savingStatus
                              ? "not-allowed"
                              : "pointer",
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>

                {request.converted_work_order_id ? (
                  <div
                    style={{
                      borderTop: `1px solid ${MR_THEME.colors.border}`,
                      paddingTop: 14,
                      display: "grid",
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        border: "1px solid #C7D2FE",
                        borderRadius: 14,
                        background: "#EEF2FF",
                        padding: 14,
                        display: "grid",
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 900,
                          textTransform: "uppercase",
                          letterSpacing: 0.8,
                          color: "#3730A3",
                        }}
                      >
                        Next step
                      </div>

                      <div
                        style={{
                          color: MR_THEME.colors.textPrimary,
                          fontSize: 16,
                          fontWeight: 900,
                        }}
                      >
                        This request was already converted to a Work Order.
                      </div>

                      <div
                        style={{
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 13,
                          lineHeight: 1.45,
                        }}
                      >
                        Continue from the Work Order to assign technicians, send work to a connected company, complete the job, or invoice the customer.
                      </div>

                      <Link
                        href={`/work-orders/${encodeURIComponent(request.converted_work_order_id)}`}
                        style={{
                          display: "inline-flex",
                          justifyContent: "center",
                          alignItems: "center",
                          width: "fit-content",
                          border: `1px solid ${MR_THEME.colors.primary}`,
                          borderRadius: 999,
                          background: MR_THEME.colors.primary,
                          color: "#ffffff",
                          fontWeight: 900,
                          padding: "11px 16px",
                          textDecoration: "none",
                        }}
                      >
                        Open Work Order{convertedWorkOrderNumber ? ` ${convertedWorkOrderNumber}` : ""}
                      </Link>
                    </div>
                  </div>
                ) : request.status === "accepted" ? (
                  <div
                    style={{
                      borderTop: `1px solid ${MR_THEME.colors.border}`,
                      paddingTop: 14,
                      display: "grid",
                      gap: 12,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 900,
                          textTransform: "uppercase",
                          letterSpacing: 0.8,
                          color: MR_THEME.colors.primary,
                          marginBottom: 4,
                        }}
                      >
                        Next step
                      </div>

                      <div
                        style={{
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 13,
                          lineHeight: 1.45,
                        }}
                      >
                        This request has been accepted. Choose whether to create operational work now or prepare pricing first.
                      </div>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: isCompactDesktop ? "1.25fr 0.75fr" : "1fr",
                        gap: 12,
                      }}
                    >
                      {linkedEstimate?.estimate_id ? (
                        <Link
                          href={`/estimates/${encodeURIComponent(linkedEstimate.estimate_id)}`}
                          style={{
                            border: `1px solid ${MR_THEME.colors.primary}`,
                            borderRadius: 16,
                            background: MR_THEME.colors.primary,
                            color: "#ffffff",
                            fontWeight: 900,
                            padding: 16,
                            textDecoration: "none",
                            textAlign: "left",
                            display: "grid",
                            gap: 7,
                            boxShadow: "0 12px 24px rgba(37, 99, 235, 0.18)",
                          }}
                        >
                          <span style={{ fontSize: 16 }}>Open Estimate</span>
                          <span style={{ fontSize: 12, fontWeight: 800, lineHeight: 1.45 }}>
                            Estimate already created
                            {linkedEstimate.estimate_number ? ` · ${linkedEstimate.estimate_number}` : ""} ·{" "}
                            {statusLabel(linkedEstimate.status || "draft")} · continue pricing
                          </span>
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={handleCreateEstimateFromRequest}
                          disabled={creatingEstimate}
                          style={{
                            border: `1px solid ${MR_THEME.colors.primary}`,
                            borderRadius: 16,
                            background: MR_THEME.colors.primary,
                            color: "#ffffff",
                            fontWeight: 900,
                            padding: 16,
                            cursor: creatingEstimate ? "not-allowed" : "pointer",
                            opacity: creatingEstimate ? 0.7 : 1,
                            textAlign: "left",
                            display: "grid",
                            gap: 7,
                            boxShadow: "0 12px 24px rgba(37, 99, 235, 0.18)",
                          }}
                        >
                          <span style={{ fontSize: 16 }}>
                            {creatingEstimate ? "Creating Estimate..." : "Create Estimate / Quote"}
                          </span>
                          <span style={{ fontSize: 12, fontWeight: 800, lineHeight: 1.45 }}>
                            Use this when the customer needs pricing before approving the job.
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleCreateWorkOrderFromRequest}
                        disabled={creatingWorkOrder}
                        style={{
                          border: `1px solid ${MR_THEME.colors.border}`,
                          borderRadius: 16,
                          background: "#ffffff",
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 900,
                          padding: 16,
                          cursor: creatingWorkOrder ? "not-allowed" : "pointer",
                          opacity: creatingWorkOrder ? 0.7 : 1,
                          textAlign: "left",
                          display: "grid",
                          gap: 7,
                        }}
                      >
                        <span style={{ fontSize: 15 }}>
                          {creatingWorkOrder ? "Creating Work Order..." : "Create Work Order directly"}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.45, color: MR_THEME.colors.textSecondary }}>
                          Skip pricing only when the work is already approved for execution.
                        </span>
                      </button>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          color: MR_THEME.colors.textMuted,
                          fontSize: 12,
                          fontWeight: 900,
                          textTransform: "uppercase",
                          letterSpacing: 0.7,
                        }}
                      >
                        Other actions
                      </div>

                      <div
                        style={{
                          display: "flex",
                          gap: 10,
                          flexWrap: "wrap",
                        }}
                      >
                        <StatusButton
                        label="Needs More Info"
                        disabled={!!savingStatus}
                        loading={savingStatus === "needs_more_info"}
                        onClick={() => openStatusAction("needs_more_info")}
                      />

                        <button
                          type="button"
                          disabled={!!savingStatus}
                          onClick={() => openStatusAction("rejected")}
                          style={{
                            border: "1px solid #FECACA",
                            borderRadius: 999,
                            background: "#FEF2F2",
                            color: "#991B1B",
                            fontWeight: 900,
                            padding: "10px 14px",
                            cursor: savingStatus ? "not-allowed" : "pointer",
                            opacity: savingStatus ? 0.7 : 1,
                          }}
                        >
                          {savingStatus === "rejected" ? "Saving..." : "Reject / Close"}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      borderTop: `1px solid ${MR_THEME.colors.border}`,
                      paddingTop: 14,
                      display: "grid",
                      gap: 12,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 900,
                          textTransform: "uppercase",
                          letterSpacing: 0.8,
                          color: MR_THEME.colors.primary,
                          marginBottom: 4,
                        }}
                      >
                        Next step
                      </div>

                      <div
                        style={{
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 13,
                          lineHeight: 1.45,
                        }}
                      >
                        Review this customer request before creating a Work Order or Estimate.
                      </div>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: isCompactDesktop ? "1fr 1fr 1fr" : "1fr",
                        gap: 12,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => openStatusAction("accepted")}
                        disabled={!!savingStatus}
                        style={{
                          border: `1px solid ${MR_THEME.colors.primary}`,
                          borderRadius: 16,
                          background: MR_THEME.colors.primary,
                          color: "#ffffff",
                          fontWeight: 900,
                          padding: 14,
                          cursor: savingStatus ? "not-allowed" : "pointer",
                          opacity: savingStatus ? 0.7 : 1,
                          textAlign: "left",
                          display: "grid",
                          gap: 6,
                        }}
                      >
                        <span style={{ fontSize: 15 }}>
                          {savingStatus === "accepted" ? "Saving..." : "Accept Request"}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.4 }}>
                          Approve this intake so it can become a Work Order or Estimate.
                        </span>
                      </button>

                      {request.status !== "needs_more_info" ? (
                      <button
                        type="button"
                        onClick={() => openStatusAction("needs_more_info")}
                        disabled={!!savingStatus}
                        style={{
                          border: `1px solid ${MR_THEME.colors.border}`,
                          borderRadius: 16,
                          background: "#ffffff",
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 900,
                          padding: 14,
                          cursor: savingStatus ? "not-allowed" : "pointer",
                          opacity: savingStatus ? 0.7 : 1,
                          textAlign: "left",
                          display: "grid",
                          gap: 6,
                        }}
                      >
                        <span style={{ fontSize: 15 }}>
                          {savingStatus === "needs_more_info" ? "Saving..." : "Needs More Info"}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.4 }}>
                          Use this when customer details, access, or scope are incomplete.
                        </span>
                      </button>
                      ) : null}

                      {request.status !== "rejected" ? (
                      <button
                        type="button"
                        onClick={() => openStatusAction("rejected")}
                        disabled={!!savingStatus}
                        style={{
                          border: "1px solid #FECACA",
                          borderRadius: 16,
                          background: "#FEF2F2",
                          color: "#991B1B",
                          fontWeight: 900,
                          padding: 14,
                          cursor: savingStatus ? "not-allowed" : "pointer",
                          opacity: savingStatus ? 0.7 : 1,
                          textAlign: "left",
                          display: "grid",
                          gap: 6,
                        }}
                      >
                        <span style={{ fontSize: 15 }}>
                          {savingStatus === "rejected" ? "Saving..." : "Reject / Close"}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.4 }}>
                          Close this request if it will not become work.
                        </span>
                      </button>
                      ) : null}
                    </div>

                    <div
                      style={{
                        display: "flex",
                        gap: 10,
                        flexWrap: "wrap",
                      }}
                    >
                      {request.status !== "under_review" ? (
                        <StatusButton
                          label="Mark Under Review"
                          disabled={!!savingStatus}
                          loading={savingStatus === "under_review"}
                          onClick={() => openStatusAction("under_review")}
                        />
                      ) : null}
                    </div>
                  </div>
                )}
              </section>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}

function InfoBlock({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        border: `1px solid ${MR_THEME.colors.border}`,
        borderRadius: MR_THEME.radius.control,
        background: "#F8FAFC",
        padding: 12,
      }}
    >
      <div
        style={{
          fontSize: 12,
          fontWeight: 900,
          textTransform: "uppercase",
          letterSpacing: 0.6,
          color: MR_THEME.colors.textMuted,
          marginBottom: 4,
        }}
      >
        {label}
      </div>

      <div
        style={{
          color: MR_THEME.colors.textPrimary,
          fontSize: 14,
          fontWeight: 800,
          lineHeight: 1.4,
          wordBreak: "break-word",
        }}
      >
        {value}
      </div>
    </div>
  );
}

function StatusButton({
  label,
  disabled,
  loading,
  onClick,
}: {
  label: string;
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        border: `1px solid ${MR_THEME.colors.border}`,
        borderRadius: 999,
        background: "white",
        color: MR_THEME.colors.textPrimary,
        fontWeight: 800,
        padding: "10px 14px",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.7 : 1,
      }}
    >
      {loading ? "Saving..." : label}
    </button>
  );
}
