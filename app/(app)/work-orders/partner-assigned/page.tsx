"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CompanyGuard } from "../../../components/CompanyGuard";
import { useActiveCompany } from "../../../../hooks/useActiveCompany";
import {
  advanceWorkOrderPartnerAssignment,
  fetchPartnerVisibleWorkOrders,
  respondToWorkOrderPartnerAssignment,
  type PartnerVisibleWorkOrderRow,
} from "../../../../lib/supabase/partnerWorkOrders";
import { MR_THEME } from "../../../../lib/theme";

function formatDate(value: string | null) {
  if (!value) return "Not scheduled";

  try {
    return new Intl.DateTimeFormat("en-CA", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function PartnerAssignedWorkOrdersInner() {
  const { companyId, companyName, isLoadingCompany } = useActiveCompany();

  const [rows, setRows] = useState<PartnerVisibleWorkOrderRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [isCompactLayout, setIsCompactLayout] = useState(false);

  const loadRows = useCallback(async () => {
    if (!companyId) return;

    setLoading(true);
    setMessage("");

    try {
      const { data, error } = await fetchPartnerVisibleWorkOrders(companyId);

      if (error) throw error;

      setRows((data ?? []) as PartnerVisibleWorkOrderRow[]);
    } catch (error: any) {
      console.error("[PartnerAssignedWorkOrders] load error", error);
      setRows([]);
      setMessage(error?.message ?? "Could not load partner assigned Work Orders.");
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    if (!isLoadingCompany && companyId) {
      loadRows();
    }
  }, [companyId, isLoadingCompany, loadRows]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 760px)");

    const updateLayout = () => {
      setIsCompactLayout(mediaQuery.matches);
    };

    updateLayout();
    mediaQuery.addEventListener("change", updateLayout);

    return () => {
      mediaQuery.removeEventListener("change", updateLayout);
    };
  }, []);

  const handleRespond = useCallback(
    async (
      partnerAssignmentId: string,
      response: "accepted" | "cancelled"
    ) => {
      setRespondingId(partnerAssignmentId);
      setMessage("");

      try {
        const { error } = await respondToWorkOrderPartnerAssignment({
          partnerAssignmentId,
          response,
        });

        if (error) {
          setMessage(error.message);
          return;
        }

        setMessage(
          response === "accepted"
            ? "Assignment accepted."
            : "Assignment declined."
        );

        await loadRows();
      } catch (error: any) {
        setMessage(error?.message ?? "Could not update partner assignment.");
      } finally {
        setRespondingId(null);
      }
    },
    [loadRows]
  );

  const handleAdvance = useCallback(
    async (
      partnerAssignmentId: string,
      nextStatus: "in_progress" | "completed"
    ) => {
      setRespondingId(partnerAssignmentId);
      setMessage("");

      try {
        const { error } = await advanceWorkOrderPartnerAssignment({
          partnerAssignmentId,
          nextStatus,
        });

        if (error) {
          setMessage(error.message);
          return;
        }

        setMessage(
          nextStatus === "in_progress"
            ? "Partner work started."
            : "Partner work marked completed."
        );

        await loadRows();
      } catch (error: any) {
        setMessage(error?.message ?? "Could not update partner execution status.");
      } finally {
        setRespondingId(null);
      }
    },
    [loadRows]
  );

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto", paddingBottom: 32 }}>
      <section
        style={{
          border: `1px solid ${MR_THEME.colors.border}`,
          background: MR_THEME.colors.cardBg,
          borderRadius: MR_THEME.radius.card,
          boxShadow: MR_THEME.shadows.cardSoft,
          padding: 18,
          marginBottom: 16,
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
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 950,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: MR_THEME.colors.textMuted,
                marginBottom: 6,
              }}
            >
              Partner Work
            </div>

            <h1
              style={{
                margin: 0,
                fontSize: 28,
                lineHeight: 1.15,
                color: MR_THEME.colors.textPrimary,
                letterSpacing: "-0.02em",
              }}
            >
              Assigned Work Orders
            </h1>

            <p
              style={{
                margin: "8px 0 0",
                color: MR_THEME.colors.textSecondary,
                fontSize: 14,
                maxWidth: 720,
                lineHeight: 1.45,
              }}
            >
              {companyName || "This company"} · Operational work assigned by provider companies.
              This view only shows operational scope and hides prices, invoices, margins, and
              customer billing information.
            </p>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <Link
              href="/work-orders"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                border: `1px solid ${MR_THEME.colors.border}`,
                background: MR_THEME.colors.cardBgSoft,
                color: MR_THEME.colors.primary,
                borderRadius: MR_THEME.radius.control,
                padding: "10px 14px",
                fontSize: 13,
                fontWeight: 900,
                textDecoration: "none",
              }}
            >
              Back to Work Orders
            </Link>

            <button
              onClick={loadRows}
              disabled={loading || !companyId}
              style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                background: MR_THEME.colors.cardBgSoft,
                color: MR_THEME.colors.textPrimary,
                borderRadius: MR_THEME.radius.control,
                padding: "10px 14px",
                fontSize: 13,
                fontWeight: 900,
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.65 : 1,
              }}
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>
      </section>

      {message ? (
        <div
          style={{
            border: `1px solid ${MR_THEME.colors.border}`,
            background: MR_THEME.colors.cardBgSoft,
            color: MR_THEME.colors.textPrimary,
            borderRadius: MR_THEME.radius.card,
            padding: 14,
            marginBottom: 16,
            fontWeight: 700,
          }}
        >
          {message}
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gap: 12,
        }}
      >
        {loading ? (
          <div style={{ padding: 18, color: MR_THEME.colors.textSecondary }}>
            Loading assigned Work Orders...
          </div>
        ) : rows.length === 0 ? (
          <div style={{ padding: 18 }}>
            <div style={{ fontWeight: 900, color: MR_THEME.colors.textPrimary }}>
              No partner assignments found
            </div>
            <p style={{ margin: "6px 0 0", color: MR_THEME.colors.textSecondary }}>
              When another company assigns operational work to this company, it will appear here.
            </p>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {rows.map((row) => {
              const isActing = respondingId === row.partner_assignment_id;
              const statusText = row.assignment_status.replace("_", " ");
              const isPending = row.assignment_status === "pending";
              const isAccepted = row.assignment_status === "accepted";
              const isInProgress = row.assignment_status === "in_progress";

              return (
                <article
                  key={row.partner_assignment_id}
                  style={{
                    padding: 16,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.card,
                    background: MR_THEME.colors.cardBg,
                    boxShadow: MR_THEME.shadows.cardSoft,
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: isCompactLayout
                        ? "1fr"
                        : "minmax(0, 1fr) auto",
                      gap: isCompactLayout ? 12 : 16,
                      alignItems: "stretch",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                          marginBottom: 8,
                        }}
                      >
                        <h2
                          style={{
                            margin: 0,
                            color: MR_THEME.colors.textPrimary,
                            fontSize: 18,
                            lineHeight: 1.2,
                            fontWeight: 950,
                            letterSpacing: "-0.01em",
                          }}
                        >
                          {row.job_type || "Operational work"}
                        </h2>

                        <span
                          style={{
                            padding: "4px 9px",
                            borderRadius: MR_THEME.radius.pill,
                            background:
                              row.assignment_status === "approved"
                                ? "#dcfce7"
                                : row.assignment_status === "in_progress"
                                  ? MR_THEME.colors.primarySoft
                                  : row.assignment_status === "completed"
                                    ? "#e0f2fe"
                                    : row.assignment_status === "cancelled"
                                      ? "#fee2e2"
                                      : MR_THEME.colors.cardBgSoft,
                            color:
                              row.assignment_status === "approved"
                                ? "#15803d"
                                : row.assignment_status === "in_progress"
                                  ? MR_THEME.colors.primary
                                  : row.assignment_status === "completed"
                                    ? "#0369a1"
                                    : row.assignment_status === "cancelled"
                                      ? "#b91c1c"
                                      : MR_THEME.colors.textSecondary,
                            fontSize: 11,
                            fontWeight: 950,
                            textTransform: "uppercase",
                            lineHeight: 1,
                          }}
                        >
                          {statusText}
                        </span>

                        <span
                          style={{
                            padding: "4px 9px",
                            borderRadius: MR_THEME.radius.pill,
                            background: MR_THEME.colors.cardBgSoft,
                            color: MR_THEME.colors.textSecondary,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            fontSize: 11,
                            fontWeight: 850,
                            lineHeight: 1,
                          }}
                        >
                          WO status: {row.work_order_status}
                        </span>
                      </div>

                      <div
                        style={{
                          color: MR_THEME.colors.textPrimary,
                          fontSize: 13,
                          lineHeight: 1.35,
                          fontWeight: 900,
                          marginBottom: 4,
                        }}
                      >
                        {row.work_order_number || "Work Order"}
                        {row.service_address ? (
                          <span
                            style={{
                              color: MR_THEME.colors.textSecondary,
                              fontWeight: 750,
                            }}
                          >
                            {" "}
                            · {row.service_address}
                          </span>
                        ) : null}
                      </div>

                      <p
                        style={{
                          margin: "0 0 12px",
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 14,
                          lineHeight: 1.45,
                          maxWidth: 760,
                        }}
                      >
                        {row.description || "No description provided."}
                      </p>

                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          flexWrap: "wrap",
                          marginBottom: 12,
                        }}
                      >
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "6px 10px",
                            maxWidth: isCompactLayout ? "100%" : "none",
                            borderRadius: MR_THEME.radius.pill,
                            background: MR_THEME.colors.primarySoft,
                            color: MR_THEME.colors.primary,
                            fontSize: 12,
                            fontWeight: 950,
                            lineHeight: 1,
                          }}
                        >
                          {row.work_order_number || "Work Order"}
                        </span>

                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "6px 10px",
                            maxWidth: isCompactLayout ? "100%" : "none",
                            borderRadius: MR_THEME.radius.pill,
                            background: "#fff7ed",
                            color: "#9a3412",
                            border: "1px solid #fed7aa",
                            fontSize: 12,
                            fontWeight: 850,
                            lineHeight: 1,
                          }}
                        >
                          Priority <strong>{row.priority || "Not provided"}</strong>
                        </span>

                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "6px 10px",
                            maxWidth: isCompactLayout ? "100%" : "none",
                            borderRadius: MR_THEME.radius.pill,
                            background: MR_THEME.colors.cardBgSoft,
                            color: MR_THEME.colors.textSecondary,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            fontSize: 12,
                            fontWeight: 850,
                            lineHeight: 1,
                          }}
                        >
                          Scheduled <strong>{formatDate(row.scheduled_for)}</strong>
                        </span>

                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "6px 10px",
                            maxWidth: isCompactLayout ? "100%" : "none",
                            borderRadius: MR_THEME.radius.pill,
                            background: MR_THEME.colors.cardBgSoft,
                            color: MR_THEME.colors.textSecondary,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            fontSize: 12,
                            fontWeight: 850,
                            lineHeight: 1,
                          }}
                        >
                          Assigned <strong>{formatDate(row.assigned_at)}</strong>
                        </span>
                      </div>

                      {row.scope_summary ? (
                        <div
                          style={{
                            marginBottom: 8,
                            color: MR_THEME.colors.textPrimary,
                            fontSize: 14,
                            lineHeight: 1.45,
                            fontWeight: 850,
                          }}
                        >
                          <span style={{ color: MR_THEME.colors.textMuted }}>
                            Scope:
                          </span>{" "}
                          {row.scope_summary}
                        </div>
                      ) : null}

                      {row.partner_instructions ? (
                        <div
                          style={{
                            color: MR_THEME.colors.textSecondary,
                            fontSize: 14,
                            lineHeight: 1.45,
                            maxWidth: 760,
                          }}
                        >
                          <span
                            style={{
                              color: MR_THEME.colors.textMuted,
                              fontWeight: 850,
                            }}
                          >
                            Instructions:
                          </span>{" "}
                          {row.partner_instructions}
                        </div>
                      ) : null}
                    </div>

                    <div
                      style={{
                        minWidth: isCompactLayout ? "100%" : 150,
                        width: isCompactLayout ? "100%" : "auto",
                        display: "flex",
                        flexDirection: isCompactLayout ? "row" : "column",
                        alignItems: "stretch",
                        justifyContent: isCompactLayout ? "flex-start" : "flex-end",
                        alignSelf: "stretch",
                        gap: 8,
                      }}
                    >
                      <Link
                        href={`/work-orders/partner-assigned/${row.partner_assignment_id}`}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          border: `1px solid ${MR_THEME.colors.primary}`,
                          background: MR_THEME.colors.primary,
                          color: "#ffffff",
                          borderRadius: MR_THEME.radius.control,
                          padding: "9px 14px",
                          fontSize: 12,
                          fontWeight: 950,
                          textDecoration: "none",
                          whiteSpace: "nowrap",
                          minWidth: isCompactLayout ? 0 : 92,
                          flex: isCompactLayout ? 1 : "initial",
                        }}
                      >
                        Open
                      </Link>

                      {isPending ? (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: 8,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handleRespond(row.partner_assignment_id, "accepted")
                            }
                            disabled={isActing}
                            style={{
                              border: `1px solid ${MR_THEME.colors.primary}`,
                              background: MR_THEME.colors.primarySoft,
                              color: MR_THEME.colors.primary,
                              borderRadius: MR_THEME.radius.control,
                              padding: "8px 10px",
                              fontSize: 12,
                              fontWeight: 950,
                              cursor: isActing ? "not-allowed" : "pointer",
                              opacity: isActing ? 0.65 : 1,
                            }}
                          >
                            Accept
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleRespond(row.partner_assignment_id, "cancelled")
                            }
                            disabled={isActing}
                            style={{
                              border: `1px solid ${MR_THEME.colors.border}`,
                              background: MR_THEME.colors.cardBgSoft,
                              color: MR_THEME.colors.textSecondary,
                              borderRadius: MR_THEME.radius.control,
                              padding: "8px 10px",
                              fontSize: 12,
                              fontWeight: 950,
                              cursor: isActing ? "not-allowed" : "pointer",
                              opacity: isActing ? 0.65 : 1,
                            }}
                          >
                            Decline
                          </button>
                        </div>
                      ) : null}

                      {isAccepted ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleAdvance(row.partner_assignment_id, "in_progress")
                          }
                          disabled={isActing}
                          style={{
                            border: `1px solid ${MR_THEME.colors.primary}`,
                            background: MR_THEME.colors.primarySoft,
                            color: MR_THEME.colors.primary,
                            borderRadius: MR_THEME.radius.control,
                            padding: "9px 12px",
                            fontSize: 12,
                            fontWeight: 950,
                            cursor: isActing ? "not-allowed" : "pointer",
                            opacity: isActing ? 0.65 : 1,
                          }}
                        >
                          Start work
                        </button>
                      ) : null}

                      {isInProgress ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleAdvance(row.partner_assignment_id, "completed")
                          }
                          disabled={isActing}
                          style={{
                            border: "1px solid #111827",
                            background: "#111827",
                            color: "#ffffff",
                            borderRadius: MR_THEME.radius.control,
                            padding: "9px 12px",
                            fontSize: 12,
                            fontWeight: 950,
                            cursor: isActing ? "not-allowed" : "pointer",
                            opacity: isActing ? 0.65 : 1,
                            flex: isCompactLayout ? 1 : "initial",
                          }}
                        >
                          Mark completed
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
}

export default function PartnerAssignedWorkOrdersPage() {
  return (
    <CompanyGuard>
      <PartnerAssignedWorkOrdersInner />
    </CompanyGuard>
  );
}
