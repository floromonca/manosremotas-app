"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MR_THEME } from "../../../../lib/theme";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import {
  createChildWorkOrderFromParent,
  fetchChildWorkOrderLinks,
  fetchConnectedChildCompanies,
  type ConnectedChildCompanyRow,
  type ParentWorkOrderForChild,
  type ParentWorkOrderItemForChild,
  type WorkOrderChildLinkRow,
} from "../../../../lib/supabase/workOrderChildLinks";

type Props = {
  parentCompanyId: string;
  parentWorkOrderId: string;
  parentWorkOrder: ParentWorkOrderForChild;
  parentItems: ParentWorkOrderItemForChild[];
  createdBy: string | null;
  isAdmin: boolean;
};

function formatDate(value: string | null) {
  if (!value) return "—";

  try {
    return new Intl.DateTimeFormat("en-CA", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function statusLabel(status: string) {
  return String(status || "active").replaceAll("_", " ").toUpperCase();
}

export default function WorkOrderChildWorkOrderCard({
  parentCompanyId,
  parentWorkOrderId,
  parentWorkOrder,
  parentItems,
  createdBy,
  isAdmin,
}: Props) {
  const [connectedCompanies, setConnectedCompanies] = useState<ConnectedChildCompanyRow[]>([]);
  const [childLinks, setChildLinks] = useState<WorkOrderChildLinkRow[]>([]);
  const [selectedRelationshipId, setSelectedRelationshipId] = useState("");
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showCreateConfirm, setShowCreateConfirm] = useState(false);

  const selectedCompany = useMemo(() => {
    return (
      connectedCompanies.find(
        (company) => company.relationship_id === selectedRelationshipId
      ) ?? null
    );
  }, [connectedCompanies, selectedRelationshipId]);

  const loadData = useCallback(async () => {
    if (!parentCompanyId || !parentWorkOrderId || !isAdmin) return;

    setLoading(true);
    setMessage("");

    try {
      const [companiesResult, linksResult] = await Promise.all([
        fetchConnectedChildCompanies(parentCompanyId),
        fetchChildWorkOrderLinks(parentWorkOrderId),
      ]);

      if (companiesResult.error) throw companiesResult.error;
      if (linksResult.error) throw linksResult.error;

      setConnectedCompanies(companiesResult.data ?? []);
      setChildLinks(linksResult.data ?? []);
    } catch (error) {
      console.log("Error loading child work order data:", error);
      setMessage(error instanceof Error ? error.message : "Error loading child Work Orders.");
    } finally {
      setLoading(false);
    }
  }, [parentCompanyId, parentWorkOrderId, isAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateChildWorkOrder() {
    if (!selectedCompany) {
      setMessage("Select a connected company first.");
      return;
    }

    const alreadyCreatedForCompany = childLinks.some(
      (link) =>
        link.child_company_id === selectedCompany.child_company_id &&
        link.status === "active"
    );

    if (alreadyCreatedForCompany) {
      setMessage("There is already an active child Work Order for this company.");
      return;
    }

    setCreating(true);
    setMessage("");

    try {
      const result = await createChildWorkOrderFromParent({
        parentWorkOrder,
        parentItems,
        parentCompanyId,
        childCompanyId: selectedCompany.child_company_id,
        relationshipId: selectedCompany.relationship_id,
        createdBy,
      });

      await loadData();
      setSelectedRelationshipId("");
      setShowCreateConfirm(false);
      setMessage(
        `Child Work Order ${result.childWorkOrder.work_order_number ?? ""} was created. The connected company can manage it from its own workspace.`
      );
    } catch (error) {
      console.log("Error creating child Work Order:", error);
      setMessage(error instanceof Error ? error.message : "Error creating child Work Order.");
    } finally {
      setCreating(false);
    }
  }

  if (!isAdmin) return null;

  return (
    <section
      style={{
        background: MR_THEME.colors.cardBg,
        border: `1px solid ${MR_THEME.colors.border}`,
        borderRadius: MR_THEME.radius.card,
        boxShadow: MR_THEME.shadows.card,
        padding: 18,
        display: "grid",
        gap: 14,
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
        <div style={{ display: "grid", gap: 4, flex: 1, minWidth: 0 }}>
          <h2
            style={{
              margin: 0,
              fontSize: 18,
              color: MR_THEME.colors.textPrimary,
            }}
          >
            Connected Child Work Orders
          </h2>

          <p
            style={{
              margin: 0,
              color: MR_THEME.colors.textSecondary,
              lineHeight: "21px",
              fontSize: 13,
            }}
          >
            Create operational Work Orders for connected companies while keeping
            prices and internal commercial information private.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              padding: "7px 10px",
              borderRadius: MR_THEME.radius.pill,
              border: `1px solid ${MR_THEME.colors.border}`,
              background: MR_THEME.colors.cardBgSoft,
              color: MR_THEME.colors.textSecondary,
              fontSize: 12,
              fontWeight: 900,
              whiteSpace: "nowrap",
            }}
          >
            {childLinks.length} child WO{childLinks.length === 1 ? "" : "s"}
          </span>

          <button
            type="button"
            onClick={() => setShowCreateForm((current) => !current)}
            style={{
              border: `1px solid ${MR_THEME.colors.primary}`,
              borderRadius: MR_THEME.radius.control,
              background: showCreateForm
                ? MR_THEME.colors.cardBg
                : MR_THEME.colors.primary,
              color: showCreateForm
                ? MR_THEME.colors.primary
                : "#ffffff",
              fontWeight: 900,
              padding: "8px 11px",
              fontSize: 12,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {showCreateForm ? "Close form" : "Create child WO"}
          </button>
        </div>
      </div>

      {message ? (
        <div
          style={{
            padding: "10px 12px",
            borderRadius: MR_THEME.radius.control,
            border: `1px solid ${MR_THEME.colors.border}`,
            background: MR_THEME.colors.cardBgSoft,
            color: MR_THEME.colors.textSecondary,
            fontWeight: 750,
          }}
        >
          {message}
        </div>
      ) : null}

      {showCreateForm ? (
      <div
        style={{
          display: "grid",
          gap: 10,
          gridTemplateColumns: "minmax(0, 1fr)",
          alignItems: "stretch",
        }}
      >
        <label style={{ display: "grid", gap: 6 }}>
          <span
            style={{
              fontSize: 13,
              fontWeight: 850,
              color: MR_THEME.colors.textSecondary,
            }}
          >
            Connected company
          </span>
          <select
            value={selectedRelationshipId}
            onChange={(event) => setSelectedRelationshipId(event.target.value)}
            disabled={loading || creating || connectedCompanies.length === 0}
            style={{
              border: `1px solid ${MR_THEME.colors.border}`,
              borderRadius: MR_THEME.radius.control,
              padding: "10px 12px",
              background: MR_THEME.colors.cardBg,
              color: MR_THEME.colors.textPrimary,
              minHeight: 42,
            }}
          >
            <option value="">
              {connectedCompanies.length === 0
                ? "No connected companies available"
                : "Select company"}
            </option>
            {connectedCompanies.map((company) => (
              <option key={company.relationship_id} value={company.relationship_id}>
                {company.child_company_name} · {company.relationship_type}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => setShowCreateConfirm(true)}
          disabled={loading || creating || !selectedRelationshipId}
          style={{
            border: "none",
            borderRadius: MR_THEME.radius.control,
            background: MR_THEME.colors.primary,
            color: "white",
            fontWeight: 900,
            padding: "11px 16px",
            minHeight: 42,
            width: "100%",
            cursor: loading || creating || !selectedRelationshipId ? "not-allowed" : "pointer",
            opacity: loading || creating || !selectedRelationshipId ? 0.7 : 1,
          }}
        >
          {creating ? "Creating..." : "Create Child Work Order"}
        </button>
      </div>

      ) : null}

      <div style={{ display: "grid", gap: 10 }}>
        <h3
          style={{
            margin: "4px 0 0",
            fontSize: 15,
            color: MR_THEME.colors.textPrimary,
          }}
        >
          Existing child Work Orders
        </h3>

        {loading ? (
          <p style={{ margin: 0, color: MR_THEME.colors.textSecondary }}>Loading...</p>
        ) : childLinks.length === 0 ? (
          <p style={{ margin: 0, color: MR_THEME.colors.textSecondary }}>
            No child Work Orders have been created from this parent Work Order yet.
          </p>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {childLinks.map((link) => (
              <div
                key={link.link_id}
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  padding: 12,
                  display: "grid",
                  gap: 8,
                  background: MR_THEME.colors.cardBgSoft,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "grid", gap: 3 }}>
                    <strong style={{ color: MR_THEME.colors.textPrimary }}>
                      {link.child_company_name}
                    </strong>
                    <span style={{ color: MR_THEME.colors.textSecondary, fontSize: 13 }}>
                      Created {formatDate(link.created_at)}
                    </span>
                  </div>

                  <span
                    style={{
                      alignSelf: "start",
                      borderRadius: 999,
                      padding: "5px 9px",
                      fontSize: 12,
                      fontWeight: 900,
                      background: link.status === "active"
                        ? MR_THEME.colors.success
                        : MR_THEME.colors.textMuted,
                      color: "white",
                    }}
                  >
                    {statusLabel(link.status)}
                  </span>
                </div>

                <p
                  style={{
                    margin: 0,
                    color: MR_THEME.colors.textSecondary,
                    fontSize: 13,
                    lineHeight: "19px",
                  }}
                >
                  This child Work Order belongs to the connected company workspace. The parent company can see that it was created, but execution is managed by the connected company.
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={showCreateConfirm}
        title="Create Child Work Order?"
        message={
          selectedCompany
            ? `Create a child Work Order for ${selectedCompany.child_company_name}? Scope will be copied, but pricing and commercial values will not be copied.`
            : ""
        }
        confirmLabel="Create Child Work Order"
        busy={creating}
        showIrreversibleWarning={false}
        onCancel={() => {
          if (creating) return;
          setShowCreateConfirm(false);
        }}
        onConfirm={() => {
          if (creating || !selectedCompany) return;
          void handleCreateChildWorkOrder();
        }}
      />
    </section>
  );
}
