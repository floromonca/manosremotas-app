"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useActiveCompany } from "../../../../hooks/useActiveCompany";
import { useAuthState } from "../../../../hooks/useAuthState";
import { MR_THEME } from "../../../../lib/theme";
import { supabase } from "../../../../lib/supabaseClient";
import {
  fetchCustomerRequestById,
  updateCustomerRequestStatus,
  updateCustomerRequestWorkOrderLink,
  type CustomerRequestRow,
  type CustomerRequestStatus,
} from "../../../../lib/supabase/customerRequests";
import { insertWorkOrder } from "../../../../lib/supabase/workOrders";
import { insertEstimate } from "../../../../lib/supabase/estimates";

const CUSTOMER_REQUEST_ACCESS_ROLES = ["owner", "admin", "office_staff", "viewer"];
const CUSTOMER_REQUEST_WRITE_ROLES = ["owner", "admin", "office_staff"];

type LinkedEstimateSummary = {
  estimate_id: string;
  estimate_number: string | null;
  status: string | null;
  total_amount: number | null;
  created_at: string | null;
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
  const [convertedWorkOrderNumber, setConvertedWorkOrderNumber] = useState<string | null>(null);
  const [linkedEstimate, setLinkedEstimate] = useState<LinkedEstimateSummary | null>(null);
  const [providerNotes, setProviderNotes] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [isCompactDesktop, setIsCompactDesktop] = useState(false);

  const canAccessCustomerRequests = useMemo(() => {
    return !!myRole && CUSTOMER_REQUEST_ACCESS_ROLES.includes(myRole);
  }, [myRole]);

  const canUpdateCustomerRequests = useMemo(() => {
    return !!myRole && CUSTOMER_REQUEST_WRITE_ROLES.includes(myRole);
  }, [myRole]);

  const convertedWorkOrderLabel =
    convertedWorkOrderNumber || request?.converted_work_order_id || "—";

  const loadRequest = useCallback(async () => {
    if (!customerRequestId) return;

    setLoading(true);

    try {
      const { data, error } = await fetchCustomerRequestById(customerRequestId);

      if (error) throw error;

      const typedRequest = data as unknown as CustomerRequestRow;

      setRequest(typedRequest);
      setProviderNotes(typedRequest.provider_notes || "");
      setRejectionReason(typedRequest.rejection_reason || "");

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
      alert(error.message || "Error loading customer request");
      setRequest(null);
      setLinkedEstimate(null);
    } finally {
      setLoading(false);
    }
  }, [customerRequestId]);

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
    const checkViewport = () => {
      setIsCompactDesktop(window.innerWidth >= 900);
    };

    checkViewport();
    window.addEventListener("resize", checkViewport);

    return () => {
      window.removeEventListener("resize", checkViewport);
    };
  }, []);

  async function handleStatusUpdate(status: CustomerRequestStatus) {
    if (!request) return;

    setSavingStatus(status);

    try {
      const { data, error } = await updateCustomerRequestStatus(
        request.customer_request_id,
        status,
        {
          reviewed_by: user?.id || null,
          provider_notes: providerNotes.trim() || null,
          rejection_reason:
            status === "rejected" ? rejectionReason.trim() || null : null,
        },
      );

      if (error) throw error;

      const updatedRequest = data as unknown as CustomerRequestRow;
      setRequest(updatedRequest);
      setProviderNotes(updatedRequest.provider_notes || "");
      setRejectionReason(updatedRequest.rejection_reason || "");
    } catch (error: any) {
      console.error("Error updating customer request status:", error);
      alert(error.message || "Error updating customer request status");
    } finally {
      setSavingStatus(null);
    }
  }

  async function handleCreateWorkOrderFromRequest() {
    if (!request) return;

    if (request.converted_work_order_id) {
      router.push(`/work-orders/${encodeURIComponent(request.converted_work_order_id)}`);
      return;
    }

    if (request.status !== "accepted") {
      alert("Accept the customer request before creating a Work Order.");
      return;
    }

    setCreatingWorkOrder(true);

    try {
      const customerName =
        request.customers?.name ||
        request.customer_contact_name ||
        null;

      const serviceAddress =
        request.locations?.address ||
        request.service_address ||
        null;

      const { data: createdWorkOrder, error: createError } = await insertWorkOrder({
        company_id: request.company_id || companyId,
        customer_id: request.customer_id || null,
        location_id: request.location_id || null,
        customer_name: customerName,
        customer_phone: request.customers?.phone || request.customer_contact_phone || null,
        customer_email: request.customers?.email || request.customer_contact_email || null,
        service_address: serviceAddress,
        job_type: request.request_title,
        description: request.request_description || request.request_title,
        priority: request.priority || "medium",
        scheduled_for: request.requested_for || null,
        status: "new",
      });

      if (createError) throw createError;

      const workOrderId = createdWorkOrder?.work_order_id;

      if (!workOrderId) {
        throw new Error("Work Order was created but no ID was returned.");
      }

      setConvertedWorkOrderNumber(createdWorkOrder?.work_order_number ?? null);

      const { data: updatedRequest, error: linkError } =
        await updateCustomerRequestWorkOrderLink(
          request.customer_request_id,
          workOrderId,
        );

      if (linkError) throw linkError;

      setRequest(updatedRequest as unknown as CustomerRequestRow);
      router.push(`/work-orders/${encodeURIComponent(workOrderId)}`);
    } catch (error: any) {
      console.error("Error creating Work Order from customer request:", error);
      alert(error.message || "Error creating Work Order from customer request");
    } finally {
      setCreatingWorkOrder(false);
    }
  }

  async function handleCreateEstimateFromRequest() {
    if (!request) return;

    const activeCompanyId = request.company_id || companyId;

    if (!activeCompanyId) {
      alert("No active company selected.");
      return;
    }

    if (request.status !== "accepted") {
      alert("Accept the customer request before creating an Estimate / Quote.");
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
        internal_notes: providerNotes.trim() || null,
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
      alert(error.message || "Error creating Estimate from customer request");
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

                <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
                  Provider notes
                  <textarea
                    value={providerNotes}
                    onChange={(event) => setProviderNotes(event.target.value)}
                    rows={4}
                    placeholder="Internal notes about this customer request..."
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: `1px solid ${MR_THEME.colors.border}`,
                      resize: "vertical",
                    }}
                  />
                </label>

                <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
                  Rejection reason
                  <textarea
                    value={rejectionReason}
                    onChange={(event) => setRejectionReason(event.target.value)}
                    rows={3}
                    placeholder="Only needed if the request is rejected..."
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: `1px solid ${MR_THEME.colors.border}`,
                      resize: "vertical",
                    }}
                  />
                </label>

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
                          onClick={() => handleStatusUpdate("needs_more_info")}
                        />

                        <button
                          type="button"
                          disabled={!!savingStatus}
                          onClick={() => handleStatusUpdate("rejected")}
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
                        onClick={() => handleStatusUpdate("accepted")}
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

                      <button
                        type="button"
                        onClick={() => handleStatusUpdate("needs_more_info")}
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

                      <button
                        type="button"
                        onClick={() => handleStatusUpdate("rejected")}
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
                    </div>

                    <div
                      style={{
                        display: "flex",
                        gap: 10,
                        flexWrap: "wrap",
                      }}
                    >
                      <StatusButton
                        label="Mark Under Review"
                        disabled={!!savingStatus || request.status === "under_review"}
                        loading={savingStatus === "under_review"}
                        onClick={() => handleStatusUpdate("under_review")}
                      />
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
