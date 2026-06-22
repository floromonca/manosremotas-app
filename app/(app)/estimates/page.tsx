"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useActiveCompany } from "../../../hooks/useActiveCompany";
import { useAuthState } from "../../../hooks/useAuthState";
import { MR_THEME } from "../../../lib/theme";
import { supabase } from "../../../lib/supabaseClient";
import {
  fetchEstimates,
  insertEstimate,
  type EstimatePriority,
  type EstimateRow,
} from "../../../lib/supabase/estimates";

type CustomerRow = {
  customer_id: string;
  name: string;
  email: string | null;
  phone: string | null;
};

type LocationRow = {
  location_id: string;
  customer_id: string | null;
  label: string | null;
  address: string;
};

const ESTIMATE_ACCESS_ROLES = ["owner", "admin", "office_staff", "viewer"];
const ESTIMATE_WRITE_ROLES = ["owner", "admin", "office_staff"];

function formatDate(value: string | null) {
  if (!value) return "—";

  try {
    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "short",
      day: "2-digit",
    }).format(new Date(value));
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

function priorityLabel(priority: string) {
  return priority.toUpperCase();
}

export default function EstimatesPage() {
  const router = useRouter();
  const { user, authLoading } = useAuthState();
  const { companyId, companyName, myRole, isLoadingCompany } = useActiveCompany();

  const [estimates, setEstimates] = useState<EstimateRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [showNewEstimate, setShowNewEstimate] = useState(false);
  const [newCustomerId, setNewCustomerId] = useState("");
  const [newLocationId, setNewLocationId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newPriority, setNewPriority] = useState<EstimatePriority>("medium");
  const [newValidUntil, setNewValidUntil] = useState("");

  const [isCompactDesktop, setIsCompactDesktop] = useState(false);

  const canAccessEstimates = useMemo(() => {
    return !!myRole && ESTIMATE_ACCESS_ROLES.includes(myRole);
  }, [myRole]);

  const canCreateEstimates = useMemo(() => {
    return !!myRole && ESTIMATE_WRITE_ROLES.includes(myRole);
  }, [myRole]);

  const filteredLocations = useMemo(() => {
    if (!newCustomerId) return [];
    return locations.filter((location) => location.customer_id === newCustomerId);
  }, [locations, newCustomerId]);

  const loadEstimates = useCallback(async () => {
    if (!companyId) return;

    setLoading(true);

    try {
      const { data, error } = await fetchEstimates(companyId);

      if (error) throw error;

      setEstimates((data || []) as unknown as EstimateRow[]);
    } catch (error: any) {
      console.error("Error loading estimates:", error);
      alert(error.message || "Error loading estimates");
      setEstimates([]);
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  const loadCustomersAndLocations = useCallback(async () => {
    if (!companyId) return;

    const [{ data: customerRows, error: customerError }, { data: locationRows, error: locationError }] =
      await Promise.all([
        supabase
          .from("customers")
          .select("customer_id, name, email, phone")
          .eq("company_id", companyId)
          .order("name", { ascending: true }),
        supabase
          .from("locations")
          .select("location_id, customer_id, label, address")
          .eq("company_id", companyId)
          .order("created_at", { ascending: false }),
      ]);

    if (customerError) {
      console.error("Error loading customers:", customerError);
      alert(customerError.message);
      setCustomers([]);
    } else {
      setCustomers((customerRows || []) as CustomerRow[]);
    }

    if (locationError) {
      console.error("Error loading locations:", locationError);
      setLocations([]);
    } else {
      setLocations((locationRows || []) as LocationRow[]);
    }
  }, [companyId]);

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
    if (!companyId) return;
    if (!canAccessEstimates) return;

    queueMicrotask(() => {
      void loadEstimates();
      void loadCustomersAndLocations();
    });
  }, [companyId, canAccessEstimates, loadEstimates, loadCustomersAndLocations]);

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

  async function handleCreateEstimate() {
    if (!companyId) {
      alert("No active company selected");
      return;
    }

    if (!newTitle.trim()) {
      alert("Estimate title is required");
      return;
    }

    const selectedCustomer = customers.find((customer) => customer.customer_id === newCustomerId);
    const selectedLocation = locations.find((location) => location.location_id === newLocationId);

    setSaving(true);

    try {
      const { error } = await insertEstimate({
        company_id: companyId,
        customer_id: newCustomerId || null,
        location_id: newLocationId || null,
        title: newTitle,
        description: newDescription || null,
        priority: newPriority,
        customer_name: selectedCustomer?.name || null,
        customer_email: selectedCustomer?.email || null,
        customer_phone: selectedCustomer?.phone || null,
        site_label: selectedLocation?.label || null,
        service_address: selectedLocation?.address || null,
        valid_until: newValidUntil || null,
      });

      if (error) throw error;

      setNewCustomerId("");
      setNewLocationId("");
      setNewTitle("");
      setNewDescription("");
      setNewPriority("medium");
      setNewValidUntil("");
      setShowNewEstimate(false);

      await loadEstimates();
    } catch (error: any) {
      console.error("Error creating estimate:", error);
      alert(error.message || "Error creating estimate");
    } finally {
      setSaving(false);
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
        <div style={{ color: MR_THEME.colors.textSecondary }}>Loading estimates...</div>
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
            background: MR_THEME.colors.cardBg,
            border: `1px solid ${MR_THEME.colors.border}`,
            borderRadius: MR_THEME.radius.card,
            padding: 18,
            boxShadow: MR_THEME.shadows.card,
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 14,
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
                Estimates / Quotes
              </div>
              <h1
                style={{
                  margin: 0,
                  color: MR_THEME.colors.textPrimary,
                  fontSize: 28,
                  lineHeight: "34px",
                }}
              >
                Estimates
              </h1>
              <p
                style={{
                  margin: "8px 0 0",
                  color: MR_THEME.colors.textSecondary,
                  maxWidth: 760,
                  lineHeight: "22px",
                }}
              >
                Create commercial estimates before converting approved work into normal Work Orders.
                This is the first step of the scalable Estimate → Work Order flow.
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

            {canCreateEstimates && (
              <button
                type="button"
                onClick={() => setShowNewEstimate((value) => !value)}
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
                {showNewEstimate ? "Cancel" : "New Estimate"}
              </button>
            )}
          </div>
        </section>

        {showNewEstimate && canCreateEstimates && (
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
              <h2
                style={{
                  margin: 0,
                  color: MR_THEME.colors.textPrimary,
                  fontSize: 20,
                }}
              >
                New estimate
              </h2>
              <p
                style={{
                  margin: "6px 0 0",
                  color: MR_THEME.colors.textSecondary,
                  fontSize: 14,
                }}
              >
                Create the estimate header first. Items and conversion to Work Order will be added next.
              </p>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: isCompactDesktop ? "1fr 1fr" : "1fr",
                gap: 12,
              }}
            >
              <label style={{ display: "grid", gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: MR_THEME.colors.textPrimary }}>
                  Customer
                </span>
                <select
                  value={newCustomerId}
                  onChange={(event) => {
                    setNewCustomerId(event.target.value);
                    setNewLocationId("");
                  }}
                  style={{
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.control,
                    padding: "10px 12px",
                    background: MR_THEME.colors.cardBg,
                    color: MR_THEME.colors.textPrimary,
                  }}
                >
                  <option value="">No customer selected</option>
                  {customers.map((customer) => (
                    <option key={customer.customer_id} value={customer.customer_id}>
                      {customer.name}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: "grid", gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: MR_THEME.colors.textPrimary }}>
                  Location
                </span>
                <select
                  value={newLocationId}
                  onChange={(event) => setNewLocationId(event.target.value)}
                  disabled={!newCustomerId}
                  style={{
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.control,
                    padding: "10px 12px",
                    background: MR_THEME.colors.cardBg,
                    color: MR_THEME.colors.textPrimary,
                  }}
                >
                  <option value="">No location selected</option>
                  {filteredLocations.map((location) => (
                    <option key={location.location_id} value={location.location_id}>
                      {location.label || location.address}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: "grid", gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: MR_THEME.colors.textPrimary }}>
                  Title
                </span>
                <input
                  value={newTitle}
                  onChange={(event) => setNewTitle(event.target.value)}
                  placeholder="Apartment 1002 repairs"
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
                  Priority
                </span>
                <select
                  value={newPriority}
                  onChange={(event) => setNewPriority(event.target.value as EstimatePriority)}
                  style={{
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.control,
                    padding: "10px 12px",
                    background: MR_THEME.colors.cardBg,
                    color: MR_THEME.colors.textPrimary,
                  }}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>

              <label style={{ display: "grid", gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: MR_THEME.colors.textPrimary }}>
                  Valid until
                </span>
                <input
                  type="date"
                  value={newValidUntil}
                  onChange={(event) => setNewValidUntil(event.target.value)}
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
                Description
              </span>
              <textarea
                value={newDescription}
                onChange={(event) => setNewDescription(event.target.value)}
                rows={4}
                placeholder="Describe the work that needs to be quoted."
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

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={() => setShowNewEstimate(false)}
                disabled={saving}
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  background: MR_THEME.colors.cardBg,
                  color: MR_THEME.colors.textPrimary,
                  fontWeight: 850,
                  padding: "10px 14px",
                  cursor: saving ? "not-allowed" : "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateEstimate}
                disabled={saving}
                style={{
                  border: "none",
                  borderRadius: MR_THEME.radius.control,
                  background: MR_THEME.colors.primary,
                  color: "white",
                  fontWeight: 900,
                  padding: "10px 14px",
                  cursor: saving ? "not-allowed" : "pointer",
                  opacity: saving ? 0.7 : 1,
                }}
              >
                {saving ? "Creating..." : "Create Estimate"}
              </button>
            </div>
          </section>
        )}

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
                Estimate list
              </h2>
              <p
                style={{
                  margin: "4px 0 0",
                  color: MR_THEME.colors.textMuted,
                  fontSize: 13,
                }}
              >
                {loading ? "Loading..." : `${estimates.length} estimates`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadEstimates()}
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

          {estimates.length === 0 ? (
            <div
              style={{
                padding: 22,
                color: MR_THEME.colors.textSecondary,
              }}
            >
              No estimates yet.
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  minWidth: 860,
                }}
              >
                <thead>
                  <tr style={{ background: MR_THEME.colors.cardBgSoft }}>
                    {["Title", "Customer", "Status", "Priority", "Valid until", "Total", "Created"].map(
                      (heading) => (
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
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {estimates.map((estimate) => (
                    <tr key={estimate.estimate_id}>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 850,
                        }}
                      >
                        <Link
                          href={`/estimates/${encodeURIComponent(estimate.estimate_id)}`}
                          style={{
                            color: MR_THEME.colors.primary,
                            textDecoration: "none",
                            fontWeight: 900,
                          }}
                        >
                          {estimate.title}
                        </Link>
                        {estimate.estimate_number && (
                          <div
                            style={{
                              marginTop: 3,
                              fontSize: 12,
                              color: MR_THEME.colors.textMuted,
                              fontWeight: 700,
                            }}
                          >
                            {estimate.estimate_number}
                          </div>
                        )}
                      </td>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textSecondary,
                        }}
                      >
                        {estimate.customer_name || estimate.customers?.name || "—"}
                        {estimate.service_address && (
                          <div style={{ marginTop: 3, fontSize: 12, color: MR_THEME.colors.textMuted }}>
                            {estimate.service_address}
                          </div>
                        )}
                      </td>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 850,
                          fontSize: 12,
                        }}
                      >
                        {statusLabel(estimate.status)}
                      </td>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 12,
                        }}
                      >
                        {priorityLabel(estimate.priority)}
                      </td>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textSecondary,
                        }}
                      >
                        {formatDate(estimate.valid_until)}
                      </td>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 900,
                        }}
                      >
                        {formatMoney(estimate.total_amount)}
                      </td>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textSecondary,
                        }}
                      >
                        {formatDate(estimate.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
