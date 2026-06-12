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
              fontSize: 12,
              fontWeight: 900,
              textTransform: "uppercase",
              letterSpacing: 0.8,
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
            }}
          >
            Work Orders assigned to {companyName || "this company"} by another provider company.
            This view only shows operational scope. It does not show prices, invoices, margins, or
            customer billing information.
          </p>
        </div>

        <button
          onClick={loadRows}
          disabled={loading || !companyId}
          style={{
            border: `1px solid ${MR_THEME.colors.border}`,
            background: MR_THEME.colors.cardBg,
            color: MR_THEME.colors.textPrimary,
            borderRadius: MR_THEME.radius.control,
            padding: "10px 14px",
            fontWeight: 800,
            cursor: loading ? "not-allowed" : "pointer",
            opacity: loading ? 0.65 : 1,
          }}
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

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
          border: `1px solid ${MR_THEME.colors.border}`,
          background: MR_THEME.colors.cardBg,
          borderRadius: MR_THEME.radius.card,
          overflow: "hidden",
          boxShadow: MR_THEME.shadows.card,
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
          <div style={{ display: "grid", gap: 0 }}>
            {rows.map((row) => (
              <div
                key={row.partner_assignment_id}
                style={{
                  padding: 16,
                  borderBottom: `1px solid ${MR_THEME.colors.border}`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 16,
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                        marginBottom: 6,
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 950,
                          fontSize: 18,
                          color: MR_THEME.colors.textPrimary,
                        }}
                      >
                        {row.work_order_number || "Work Order"}
                      </span>

                      <span
                        style={{
                          padding: "3px 8px",
                          borderRadius: 999,
                          background: MR_THEME.colors.primarySoft,
                          color: MR_THEME.colors.primary,
                          fontSize: 12,
                          fontWeight: 900,
                          textTransform: "uppercase",
                        }}
                      >
                        {row.assignment_status.replace("_", " ")}
                      </span>

                      <span
                        style={{
                          padding: "3px 8px",
                          borderRadius: 999,
                          background: MR_THEME.colors.cardBgSoft,
                          color: MR_THEME.colors.textSecondary,
                          border: `1px solid ${MR_THEME.colors.border}`,
                          fontSize: 12,
                          fontWeight: 800,
                        }}
                      >
                        WO status: {row.work_order_status}
                      </span>
                    </div>

                    <div
                      style={{
                        fontWeight: 850,
                        color: MR_THEME.colors.textPrimary,
                        marginBottom: 4,
                      }}
                    >
                      {row.job_type || "Operational work"}
                    </div>

                    <p
                      style={{
                        margin: "0 0 10px",
                        color: MR_THEME.colors.textSecondary,
                        maxWidth: 760,
                      }}
                    >
                      {row.description || "No description provided."}
                    </p>

                    {row.scope_summary ? (
                      <p
                        style={{
                          margin: "0 0 8px",
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 750,
                        }}
                      >
                        Scope: {row.scope_summary}
                      </p>
                    ) : null}

                    {row.partner_instructions ? (
                      <p
                        style={{
                          margin: 0,
                          color: MR_THEME.colors.textSecondary,
                        }}
                      >
                        Instructions: {row.partner_instructions}
                      </p>
                    ) : null}
                  </div>

                  <div
                    style={{
                      minWidth: 220,
                      color: MR_THEME.colors.textSecondary,
                      fontSize: 13,
                      lineHeight: 1.7,
                    }}
                  >
                    <div>
                      <strong>Priority:</strong> {row.priority}
                    </div>
                    <div>
                      <strong>Scheduled:</strong> {formatDate(row.scheduled_for)}
                    </div>
                    <div>
                      <strong>Address:</strong> {row.service_address || "Not provided"}
                    </div>
                    <div>
                      <strong>Assigned:</strong> {formatDate(row.assigned_at)}
                    </div>

                    <div style={{ marginTop: 12 }}>
                      <Link
                        href={`/work-orders/partner-assigned/${row.partner_assignment_id}`}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          border: `1px solid ${MR_THEME.colors.border}`,
                          background: MR_THEME.colors.cardBgSoft,
                          color: MR_THEME.colors.textPrimary,
                          borderRadius: MR_THEME.radius.control,
                          padding: "8px 11px",
                          fontSize: 12,
                          fontWeight: 900,
                          textDecoration: "none",
                        }}
                      >
                        View details
                      </Link>
                    </div>

                    {row.assignment_status === "pending" ? (
                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          flexWrap: "wrap",
                          marginTop: 12,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            handleRespond(row.partner_assignment_id, "accepted")
                          }
                          disabled={respondingId === row.partner_assignment_id}
                          style={{
                            border: `1px solid ${MR_THEME.colors.primary}`,
                            background: MR_THEME.colors.primary,
                            color: "#ffffff",
                            borderRadius: MR_THEME.radius.control,
                            padding: "8px 11px",
                            fontSize: 12,
                            fontWeight: 900,
                            cursor:
                              respondingId === row.partner_assignment_id
                                ? "not-allowed"
                                : "pointer",
                            opacity:
                              respondingId === row.partner_assignment_id ? 0.65 : 1,
                          }}
                        >
                          Accept
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleRespond(row.partner_assignment_id, "cancelled")
                          }
                          disabled={respondingId === row.partner_assignment_id}
                          style={{
                            border: `1px solid ${MR_THEME.colors.border}`,
                            background: MR_THEME.colors.cardBgSoft,
                            color: MR_THEME.colors.textSecondary,
                            borderRadius: MR_THEME.radius.control,
                            padding: "8px 11px",
                            fontSize: 12,
                            fontWeight: 900,
                            cursor:
                              respondingId === row.partner_assignment_id
                                ? "not-allowed"
                                : "pointer",
                            opacity:
                              respondingId === row.partner_assignment_id ? 0.65 : 1,
                          }}
                        >
                          Decline
                        </button>
                      </div>
                    ) : null}

                    {row.assignment_status === "accepted" ? (
                      <div style={{ marginTop: 12 }}>
                        <button
                          type="button"
                          onClick={() =>
                            handleAdvance(row.partner_assignment_id, "in_progress")
                          }
                          disabled={respondingId === row.partner_assignment_id}
                          style={{
                            border: `1px solid ${MR_THEME.colors.primary}`,
                            background: MR_THEME.colors.primary,
                            color: "#ffffff",
                            borderRadius: MR_THEME.radius.control,
                            padding: "8px 11px",
                            fontSize: 12,
                            fontWeight: 900,
                            cursor:
                              respondingId === row.partner_assignment_id
                                ? "not-allowed"
                                : "pointer",
                            opacity:
                              respondingId === row.partner_assignment_id ? 0.65 : 1,
                          }}
                        >
                          Start work
                        </button>
                      </div>
                    ) : null}

                    {row.assignment_status === "in_progress" ? (
                      <div style={{ marginTop: 12 }}>
                        <button
                          type="button"
                          onClick={() =>
                            handleAdvance(row.partner_assignment_id, "completed")
                          }
                          disabled={respondingId === row.partner_assignment_id}
                          style={{
                            border: "1px solid #111827",
                            background: "#111827",
                            color: "#ffffff",
                            borderRadius: MR_THEME.radius.control,
                            padding: "8px 11px",
                            fontSize: 12,
                            fontWeight: 900,
                            cursor:
                              respondingId === row.partner_assignment_id
                                ? "not-allowed"
                                : "pointer",
                            opacity:
                              respondingId === row.partner_assignment_id ? 0.65 : 1,
                          }}
                        >
                          Mark completed
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ marginTop: 16 }}>
        <Link
          href="/work-orders"
          style={{
            color: MR_THEME.colors.primary,
            fontWeight: 850,
            textDecoration: "none",
          }}
        >
          Back to Work Orders
        </Link>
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
