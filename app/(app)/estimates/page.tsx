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
  customer_type: "person" | "company";
  name: string;
  email: string | null;
  phone: string | null;
};

type LocationType =
  | "apartment"
  | "house"
  | "factory"
  | "commercial"
  | "office"
  | "warehouse"
  | "other";

type LocationRow = {
  location_id: string;
  customer_id: string | null;
  location_type: LocationType;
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

function statusBadgeStyle(status: string) {
  const normalized = status.trim().toLowerCase();

  if (normalized === "approved") {
    return {
      background: "rgba(22, 163, 74, 0.10)",
      border: "1px solid rgba(22, 163, 74, 0.28)",
      color: "#15803d",
    };
  }

  if (normalized === "rejected") {
    return {
      background: "rgba(220, 38, 38, 0.08)",
      border: "1px solid rgba(220, 38, 38, 0.24)",
      color: "#b91c1c",
    };
  }

  if (normalized === "converted_to_work_order") {
    return {
      background: "rgba(37, 99, 235, 0.10)",
      border: "1px solid rgba(37, 99, 235, 0.24)",
      color: "#1d4ed8",
    };
  }

  if (normalized === "sent") {
    return {
      background: "rgba(124, 58, 237, 0.10)",
      border: "1px solid rgba(124, 58, 237, 0.24)",
      color: "#6d28d9",
    };
  }

  if (normalized === "changes_requested") {
    return {
      background: "rgba(37, 99, 235, 0.08)",
      border: "1px solid rgba(37, 99, 235, 0.22)",
      color: "#1d4ed8",
    };
  }

  if (normalized === "expired") {
    return {
      background: "rgba(217, 119, 6, 0.10)",
      border: "1px solid rgba(217, 119, 6, 0.24)",
      color: "#b45309",
    };
  }

  return {
    background: MR_THEME.colors.cardBgSoft,
    border: `1px solid ${MR_THEME.colors.border}`,
    color: MR_THEME.colors.textSecondary,
  };
}

function priorityBadgeStyle(priority: string) {
  const normalized = priority.trim().toLowerCase();

  if (normalized === "urgent") {
    return {
      background: "rgba(220, 38, 38, 0.08)",
      border: "1px solid rgba(220, 38, 38, 0.22)",
      color: "#b91c1c",
    };
  }

  if (normalized === "high") {
    return {
      background: "rgba(217, 119, 6, 0.10)",
      border: "1px solid rgba(217, 119, 6, 0.24)",
      color: "#b45309",
    };
  }

  if (normalized === "medium") {
    return {
      background: "rgba(37, 99, 235, 0.08)",
      border: "1px solid rgba(37, 99, 235, 0.20)",
      color: "#1d4ed8",
    };
  }

  return {
    background: MR_THEME.colors.cardBgSoft,
    border: `1px solid ${MR_THEME.colors.border}`,
    color: MR_THEME.colors.textSecondary,
  };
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
  const [newCustomerSearch, setNewCustomerSearch] = useState("");
  const [showCreateCustomer, setShowCreateCustomer] = useState(false);
  const [newCustomerType, setNewCustomerType] =
    useState<"person" | "company">("company");
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerEmail, setNewCustomerEmail] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [creatingCustomer, setCreatingCustomer] = useState(false);

  const [newLocationId, setNewLocationId] = useState("");
  const [showCreateLocation, setShowCreateLocation] = useState(false);
  const [newLocationType, setNewLocationType] =
    useState<LocationType>("other");
  const [newLocationLabel, setNewLocationLabel] = useState("");
  const [newLocationAddress, setNewLocationAddress] = useState("");
  const [creatingLocation, setCreatingLocation] = useState(false);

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

    return locations.filter(
      (location) => location.customer_id === newCustomerId,
    );
  }, [locations, newCustomerId]);

  const matchingNewCustomers = useMemo(() => {
    const query = newCustomerSearch.trim().toLowerCase();

    if (!query) return [];

    return customers
      .filter((customer) =>
        [customer.name, customer.email, customer.phone]
          .filter(Boolean)
          .some((value) => value!.toLowerCase().includes(query)),
      )
      .slice(0, 8);
  }, [customers, newCustomerSearch]);

  const selectedNewCustomer = useMemo(
    () =>
      customers.find(
        (customer) => customer.customer_id === newCustomerId,
      ) || null,
    [customers, newCustomerId],
  );

  const estimateMetrics = useMemo(() => {
    const openStatuses = new Set([
      "draft",
      "sent",
      "changes_requested",
      "approved",
    ]);

    return estimates.reduce(
      (summary, estimate) => {
        summary.total += 1;
        summary.quotedValue +=
          typeof estimate.total_amount === "number" && Number.isFinite(estimate.total_amount)
            ? estimate.total_amount
            : 0;

        if (openStatuses.has(estimate.status)) {
          summary.open += 1;
        }

        if (estimate.status === "draft") summary.draft += 1;
        if (estimate.status === "sent") summary.sent += 1;

        if (estimate.status === "changes_requested") {
          summary.changesRequested += 1;
        }

        if (estimate.status === "approved") summary.approved += 1;
        if (estimate.status === "rejected") summary.rejected += 1;

        if (estimate.status === "converted_to_work_order") {
          summary.converted += 1;
        }

        return summary;
      },
      {
        total: 0,
        open: 0,
        draft: 0,
        sent: 0,
        changesRequested: 0,
        approved: 0,
        rejected: 0,
        converted: 0,
        quotedValue: 0,
      },
    );
  }, [estimates]);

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
          .select("customer_id, customer_type, name, email, phone")
          .eq("company_id", companyId)
          .order("name", { ascending: true }),
        supabase
          .from("locations")
          .select("location_id, customer_id, location_type, label, address")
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

  function resetNewCustomerForm() {
    setShowCreateCustomer(false);
    setNewCustomerType("company");
    setNewCustomerName("");
    setNewCustomerEmail("");
    setNewCustomerPhone("");
  }

  function resetNewLocationForm() {
    setNewLocationId("");
    setShowCreateLocation(false);
    setNewLocationType("other");
    setNewLocationLabel("");
    setNewLocationAddress("");
  }

  function resetNewEstimateForm() {
    setNewCustomerId("");
    setNewCustomerSearch("");
    resetNewCustomerForm();
    resetNewLocationForm();
    setNewTitle("");
    setNewDescription("");
    setNewPriority("medium");
    setNewValidUntil("");
  }

  async function handleCreateCustomer() {
    if (!companyId) {
      alert("No active company selected");
      return;
    }

    const name = newCustomerName.trim();

    if (!name) {
      alert("Customer name is required");
      return;
    }

    const normalizedName = name.toLowerCase();
    const existingCustomer = customers.find(
      (customer) =>
        customer.name.trim().toLowerCase() === normalizedName,
    );

    if (existingCustomer) {
      alert(
        "A customer with this exact name already exists. Select the existing customer instead.",
      );
      resetNewCustomerForm();
      setNewCustomerId(existingCustomer.customer_id);
      setNewCustomerSearch(existingCustomer.name);
      resetNewLocationForm();
      return;
    }

    setCreatingCustomer(true);

    try {
      const { data, error } = await supabase
        .from("customers")
        .insert({
          company_id: companyId,
          customer_type: newCustomerType,
          name,
          email: newCustomerEmail.trim() || null,
          phone: newCustomerPhone.trim() || null,
        })
        .select("customer_id, customer_type, name, email, phone")
        .single();

      if (error) throw error;

      const createdCustomer = data as CustomerRow;

      setCustomers((currentCustomers) =>
        [...currentCustomers, createdCustomer].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      setNewCustomerId(createdCustomer.customer_id);
      setNewCustomerSearch(createdCustomer.name);
      resetNewCustomerForm();
      resetNewLocationForm();
    } catch (error: any) {
      console.error("Error creating customer:", error);
      alert(error.message || "Error creating customer");
    } finally {
      setCreatingCustomer(false);
    }
  }

  async function handleCreateLocation() {
    if (!companyId) {
      alert("No active company selected");
      return;
    }

    if (!newCustomerId) {
      alert("Select or create a customer first");
      return;
    }

    const address = newLocationAddress.trim();
    const label = newLocationLabel.trim();

    if (!address) {
      alert("Location address is required");
      return;
    }

    const normalizedAddress = address.toLowerCase();
    const existingLocation = locations.find(
      (location) =>
        location.customer_id === newCustomerId &&
        location.address.trim().toLowerCase() === normalizedAddress,
    );

    if (existingLocation) {
      alert(
        "A location with this exact address already exists for this customer. Select the existing location instead.",
      );
      setNewLocationId(existingLocation.location_id);
      setShowCreateLocation(false);
      setNewLocationType("other");
      setNewLocationLabel("");
      setNewLocationAddress("");
      return;
    }

    setCreatingLocation(true);

    try {
      const { data, error } = await supabase
        .from("locations")
        .insert({
          company_id: companyId,
          customer_id: newCustomerId,
          location_type: newLocationType,
          label: label || null,
          address,
        })
        .select(
          "location_id, customer_id, location_type, label, address",
        )
        .single();

      if (error) throw error;

      const createdLocation = data as LocationRow;

      setLocations((currentLocations) => [
        createdLocation,
        ...currentLocations,
      ]);
      setNewLocationId(createdLocation.location_id);
      setShowCreateLocation(false);
      setNewLocationType("other");
      setNewLocationLabel("");
      setNewLocationAddress("");
    } catch (error: any) {
      console.error("Error creating location:", error);
      alert(error.message || "Error creating location");
    } finally {
      setCreatingLocation(false);
    }
  }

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

      resetNewEstimateForm();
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
          <div style={{ display: "grid", gap: 18 }}>
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 18,
                flexWrap: "wrap",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 900,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: MR_THEME.colors.textMuted,
                    marginBottom: 6,
                  }}
                >
                  Commercial workspace
                </div>

                <h1
                  style={{
                    margin: 0,
                    color: MR_THEME.colors.textPrimary,
                    fontSize: "clamp(26px, 3vw, 34px)",
                    lineHeight: 1.1,
                    fontWeight: 950,
                    letterSpacing: "-0.025em",
                  }}
                >
                  Estimates
                </h1>

                <p
                  style={{
                    margin: "8px 0 0",
                    color: MR_THEME.colors.textSecondary,
                    maxWidth: 680,
                    lineHeight: 1.5,
                    fontSize: 14,
                  }}
                >
                  Prepare pricing, manage customer approval, and convert accepted work into
                  operational Work Orders.
                </p>

                <div
                  style={{
                    marginTop: 10,
                    color: MR_THEME.colors.textMuted,
                    fontSize: 12,
                    fontWeight: 750,
                  }}
                >
                  Active company: {companyName || "—"}
                </div>
              </div>

              {canCreateEstimates && (
                <button
                  type="button"
                  onClick={() => setShowNewEstimate((value) => !value)}
                  style={{
                    minHeight: 42,
                    border: `1px solid ${MR_THEME.colors.primary}`,
                    borderRadius: MR_THEME.radius.control,
                    background: showNewEstimate
                      ? MR_THEME.colors.cardBg
                      : MR_THEME.colors.primary,
                    color: showNewEstimate
                      ? MR_THEME.colors.primary
                      : "#ffffff",
                    fontWeight: 900,
                    padding: "10px 16px",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {showNewEstimate ? "Close form" : "+ New Estimate"}
                </button>
              )}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: 10,
              }}
            >
              {[
                {
                  label: "Total estimates",
                  value: loading ? "—" : String(estimateMetrics.total),
                  accent: MR_THEME.colors.primary,
                  background: MR_THEME.colors.primarySoft,
                },
                {
                  label: "Open pipeline",
                  value: loading ? "—" : String(estimateMetrics.open),
                  accent: "#7c3aed",
                  background: "rgba(124, 58, 237, 0.06)",
                },
                {
                  label: "Converted",
                  value: loading ? "—" : String(estimateMetrics.converted),
                  accent: "#15803d",
                  background: "rgba(22, 163, 74, 0.07)",
                },
                {
                  label: "Total quoted",
                  value: loading ? "—" : formatMoney(estimateMetrics.quotedValue),
                  accent: "#b45309",
                  background: "rgba(217, 119, 6, 0.07)",
                },
              ].map((metric) => (
                <div
                  key={metric.label}
                  style={{
                    minWidth: 0,
                    padding: "12px 13px",
                    borderRadius: MR_THEME.radius.control,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderTop: `3px solid ${metric.accent}`,
                    background: metric.background,
                  }}
                >
                  <div
                    style={{
                      color: MR_THEME.colors.textMuted,
                      fontSize: 10,
                      fontWeight: 900,
                      textTransform: "uppercase",
                      letterSpacing: "0.07em",
                    }}
                  >
                    {metric.label}
                  </div>

                  <div
                    style={{
                      marginTop: 5,
                      color: MR_THEME.colors.textPrimary,
                      fontSize: 19,
                      lineHeight: 1.15,
                      fontWeight: 950,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {metric.value}
                  </div>
                </div>
              ))}
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                flexWrap: "wrap",
                paddingTop: 2,
              }}
            >
              {[
                {
                  label: "Draft",
                  value: estimateMetrics.draft,
                  background: MR_THEME.colors.cardBgSoft,
                  color: MR_THEME.colors.textSecondary,
                  border: MR_THEME.colors.border,
                },
                {
                  label: "Sent",
                  value: estimateMetrics.sent,
                  background: "rgba(124, 58, 237, 0.08)",
                  color: "#6d28d9",
                  border: "rgba(124, 58, 237, 0.22)",
                },
                {
                  label: "Changes Requested",
                  value: estimateMetrics.changesRequested,
                  background: "rgba(37, 99, 235, 0.08)",
                  color: "#1d4ed8",
                  border: "rgba(37, 99, 235, 0.22)",
                },
                {
                  label: "Approved",
                  value: estimateMetrics.approved,
                  background: "rgba(22, 163, 74, 0.08)",
                  color: "#15803d",
                  border: "rgba(22, 163, 74, 0.24)",
                },
                {
                  label: "Converted",
                  value: estimateMetrics.converted,
                  background: "rgba(37, 99, 235, 0.08)",
                  color: "#1d4ed8",
                  border: "rgba(37, 99, 235, 0.22)",
                },
                {
                  label: "Rejected",
                  value: estimateMetrics.rejected,
                  background: "rgba(220, 38, 38, 0.07)",
                  color: "#b91c1c",
                  border: "rgba(220, 38, 38, 0.22)",
                },
              ].map((stage, index, stages) => (
                <div
                  key={stage.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      minHeight: 28,
                      padding: "5px 9px",
                      borderRadius: MR_THEME.radius.pill,
                      border: `1px solid ${stage.border}`,
                      background: stage.background,
                      color: stage.color,
                      fontSize: 11,
                      fontWeight: 900,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {stage.label}
                    <strong>{loading ? "—" : stage.value}</strong>
                  </span>

                  {index < stages.length - 1 ? (
                    <span
                      aria-hidden="true"
                      style={{
                        color: MR_THEME.colors.textMuted,
                        fontSize: 12,
                        fontWeight: 900,
                      }}
                    >
                      →
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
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
              <div
                style={{
                  display: "grid",
                  gap: 6,
                  alignSelf: "start",
                }}
              >
                <label
                  htmlFor="estimate-customer-search"
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: MR_THEME.colors.textPrimary,
                  }}
                >
                  Customer
                </label>

                {selectedNewCustomer ? (
                  <div
                    style={{
                      minHeight: 42,
                      padding: "9px 10px",
                      borderRadius: MR_THEME.radius.control,
                      border: `1px solid ${MR_THEME.colors.primary}`,
                      background: MR_THEME.colors.primarySoft,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 850,
                        }}
                      >
                        {selectedNewCustomer.name}
                      </div>

                      {selectedNewCustomer.email ||
                      selectedNewCustomer.phone ? (
                        <div
                          style={{
                            marginTop: 2,
                            color: MR_THEME.colors.textSecondary,
                            fontSize: 12,
                          }}
                        >
                          {[
                            selectedNewCustomer.email,
                            selectedNewCustomer.phone,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setNewCustomerId("");
                        setNewCustomerSearch("");
                        resetNewCustomerForm();
                        resetNewLocationForm();
                      }}
                      style={{
                        border: `1px solid ${MR_THEME.colors.border}`,
                        borderRadius: MR_THEME.radius.pill,
                        background: MR_THEME.colors.cardBg,
                        color: MR_THEME.colors.primary,
                        fontWeight: 850,
                        padding: "6px 10px",
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div style={{ position: "relative" }}>
                    <input
                      id="estimate-customer-search"
                      value={newCustomerSearch}
                      onChange={(event) => {
                        setNewCustomerSearch(event.target.value);
                        setNewCustomerId("");
                        resetNewLocationForm();
                        setShowCreateCustomer(false);
                      }}
                      placeholder="Search by customer name, email, or phone"
                      autoComplete="off"
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        border: `1px solid ${MR_THEME.colors.border}`,
                        borderRadius: MR_THEME.radius.control,
                        padding: "10px 12px",
                        background: MR_THEME.colors.cardBg,
                        color: MR_THEME.colors.textPrimary,
                      }}
                    />

                    {newCustomerSearch.trim() && !showCreateCustomer ? (
                      <div
                        style={{
                          position: "absolute",
                          zIndex: 30,
                          top: "calc(100% + 6px)",
                          left: 0,
                          right: 0,
                          maxHeight: 260,
                          overflowY: "auto",
                          border: `1px solid ${MR_THEME.colors.border}`,
                          borderRadius: MR_THEME.radius.control,
                          background: MR_THEME.colors.cardBg,
                          boxShadow: MR_THEME.shadows.card,
                        }}
                      >
                        {matchingNewCustomers.length > 0 ? (
                          matchingNewCustomers.map((customer) => (
                            <button
                              key={customer.customer_id}
                              type="button"
                              onClick={() => {
                                setNewCustomerId(customer.customer_id);
                                setNewCustomerSearch(customer.name);
                                resetNewCustomerForm();
                                resetNewLocationForm();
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
                              <div style={{ fontWeight: 850 }}>
                                {customer.name}
                              </div>
                              {customer.email || customer.phone ? (
                                <div
                                  style={{
                                    marginTop: 3,
                                    color: MR_THEME.colors.textSecondary,
                                    fontSize: 12,
                                  }}
                                >
                                  {[customer.email, customer.phone]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </div>
                              ) : null}
                            </button>
                          ))
                        ) : (
                          <div
                            style={{
                              padding: "10px 12px",
                              color: MR_THEME.colors.textSecondary,
                              fontSize: 13,
                            }}
                          >
                            No matching customers found.
                          </div>
                        )}
                      </div>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateCustomer(true);
                        setNewCustomerType("company");
                        setNewCustomerName(newCustomerSearch.trim());
                        setNewCustomerEmail("");
                        setNewCustomerPhone("");
                      }}
                      style={{
                        marginTop: 8,
                        border: "none",
                        background: "transparent",
                        color: MR_THEME.colors.primary,
                        padding: 0,
                        cursor: "pointer",
                        fontWeight: 850,
                      }}
                    >
                      + Create new customer
                    </button>

                    {showCreateCustomer ? (
                      <div
                        style={{
                          marginTop: 10,
                          padding: 12,
                          display: "grid",
                          gap: 10,
                          border: `1px solid ${MR_THEME.colors.border}`,
                          borderRadius: MR_THEME.radius.control,
                          background: MR_THEME.colors.cardBgSoft,
                        }}
                      >
                        <div>
                          <div
                            style={{
                              color: MR_THEME.colors.textPrimary,
                              fontWeight: 900,
                            }}
                          >
                            Create new customer
                          </div>
                          <div
                            style={{
                              marginTop: 3,
                              color: MR_THEME.colors.textSecondary,
                              fontSize: 12,
                              lineHeight: 1.4,
                            }}
                          >
                            Review the matches before creating a new record.
                          </div>
                        </div>

                        <label
                          style={{
                            display: "grid",
                            gap: 5,
                            fontWeight: 700,
                          }}
                        >
                          Customer type
                          <select
                            value={newCustomerType}
                            onChange={(event) =>
                              setNewCustomerType(
                                event.target.value as "person" | "company",
                              )
                            }
                            style={{
                              padding: 10,
                              borderRadius: MR_THEME.radius.control,
                              border: `1px solid ${MR_THEME.colors.border}`,
                              background: MR_THEME.colors.cardBg,
                            }}
                          >
                            <option value="company">Company</option>
                            <option value="person">Person</option>
                          </select>
                        </label>

                        <label
                          style={{
                            display: "grid",
                            gap: 5,
                            fontWeight: 700,
                          }}
                        >
                          Name
                          <input
                            value={newCustomerName}
                            onChange={(event) =>
                              setNewCustomerName(event.target.value)
                            }
                            placeholder={
                              newCustomerType === "company"
                                ? "Company name"
                                : "Customer name"
                            }
                            style={{
                              padding: 10,
                              borderRadius: MR_THEME.radius.control,
                              border: `1px solid ${MR_THEME.colors.border}`,
                            }}
                          />
                        </label>

                        <label
                          style={{
                            display: "grid",
                            gap: 5,
                            fontWeight: 700,
                          }}
                        >
                          Email
                          <input
                            type="email"
                            value={newCustomerEmail}
                            onChange={(event) =>
                              setNewCustomerEmail(event.target.value)
                            }
                            placeholder="Optional"
                            style={{
                              padding: 10,
                              borderRadius: MR_THEME.radius.control,
                              border: `1px solid ${MR_THEME.colors.border}`,
                            }}
                          />
                        </label>

                        <label
                          style={{
                            display: "grid",
                            gap: 5,
                            fontWeight: 700,
                          }}
                        >
                          Phone
                          <input
                            value={newCustomerPhone}
                            onChange={(event) =>
                              setNewCustomerPhone(event.target.value)
                            }
                            placeholder="Optional"
                            style={{
                              padding: 10,
                              borderRadius: MR_THEME.radius.control,
                              border: `1px solid ${MR_THEME.colors.border}`,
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
                          <button
                            type="button"
                            onClick={resetNewCustomerForm}
                            disabled={creatingCustomer}
                            style={{
                              border: `1px solid ${MR_THEME.colors.border}`,
                              borderRadius: MR_THEME.radius.pill,
                              background: MR_THEME.colors.cardBg,
                              color: MR_THEME.colors.textSecondary,
                              padding: "8px 12px",
                              cursor: creatingCustomer
                                ? "default"
                                : "pointer",
                              fontWeight: 800,
                            }}
                          >
                            Cancel
                          </button>

                          <button
                            type="button"
                            onClick={handleCreateCustomer}
                            disabled={creatingCustomer}
                            style={{
                              border: "none",
                              borderRadius: MR_THEME.radius.pill,
                              background: MR_THEME.colors.primary,
                              color: "white",
                              padding: "8px 14px",
                              cursor: creatingCustomer
                                ? "default"
                                : "pointer",
                              opacity: creatingCustomer ? 0.7 : 1,
                              fontWeight: 850,
                            }}
                          >
                            {creatingCustomer
                              ? "Creating..."
                              : "Create customer"}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              <div
                style={{
                  display: "grid",
                  gap: 8,
                  alignSelf: "start",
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
                    Location
                  </span>
                  <select
                    value={newLocationId}
                    onChange={(event) => {
                      setNewLocationId(event.target.value);
                      setShowCreateLocation(false);
                    }}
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
                      <option
                        key={location.location_id}
                        value={location.location_id}
                      >
                        {location.label
                          ? `${location.label} · ${location.address}`
                          : location.address}
                      </option>
                    ))}
                  </select>
                </label>

                {newCustomerId && !showCreateLocation ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateLocation(true);
                      setNewLocationType("other");
                      setNewLocationLabel("");
                      setNewLocationAddress("");
                    }}
                    style={{
                      justifySelf: "start",
                      border: "none",
                      background: "transparent",
                      color: MR_THEME.colors.primary,
                      padding: 0,
                      cursor: "pointer",
                      fontWeight: 850,
                    }}
                  >
                    + Create new location
                  </button>
                ) : null}

                {showCreateLocation ? (
                  <div
                    style={{
                      padding: 12,
                      display: "grid",
                      gap: 10,
                      border: `1px solid ${MR_THEME.colors.border}`,
                      borderRadius: MR_THEME.radius.control,
                      background: MR_THEME.colors.cardBgSoft,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 900,
                        }}
                      >
                        Create new location
                      </div>
                      <div
                        style={{
                          marginTop: 3,
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 12,
                          lineHeight: 1.4,
                        }}
                      >
                        This location will be added to the selected customer.
                      </div>
                    </div>

                    <label
                      style={{
                        display: "grid",
                        gap: 5,
                        fontWeight: 700,
                      }}
                    >
                      Location type
                      <select
                        value={newLocationType}
                        onChange={(event) =>
                          setNewLocationType(
                            event.target.value as LocationType,
                          )
                        }
                        style={{
                          padding: 10,
                          borderRadius: MR_THEME.radius.control,
                          border: `1px solid ${MR_THEME.colors.border}`,
                          background: MR_THEME.colors.cardBg,
                        }}
                      >
                        <option value="factory">Factory</option>
                        <option value="commercial">Commercial</option>
                        <option value="office">Office</option>
                        <option value="warehouse">Warehouse</option>
                        <option value="house">House</option>
                        <option value="apartment">Apartment</option>
                        <option value="other">Other</option>
                      </select>
                    </label>

                    <label
                      style={{
                        display: "grid",
                        gap: 5,
                        fontWeight: 700,
                      }}
                    >
                      Label
                      <input
                        value={newLocationLabel}
                        onChange={(event) =>
                          setNewLocationLabel(event.target.value)
                        }
                        placeholder="Optional, for example Plant or Head Office"
                        style={{
                          padding: 10,
                          borderRadius: MR_THEME.radius.control,
                          border: `1px solid ${MR_THEME.colors.border}`,
                        }}
                      />
                    </label>

                    <label
                      style={{
                        display: "grid",
                        gap: 5,
                        fontWeight: 700,
                      }}
                    >
                      Address
                      <input
                        value={newLocationAddress}
                        onChange={(event) =>
                          setNewLocationAddress(event.target.value)
                        }
                        placeholder="Street address, city, province, postal code"
                        style={{
                          padding: 10,
                          borderRadius: MR_THEME.radius.control,
                          border: `1px solid ${MR_THEME.colors.border}`,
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
                      <button
                        type="button"
                        onClick={() => {
                          setShowCreateLocation(false);
                          setNewLocationType("other");
                          setNewLocationLabel("");
                          setNewLocationAddress("");
                        }}
                        disabled={creatingLocation}
                        style={{
                          border: `1px solid ${MR_THEME.colors.border}`,
                          borderRadius: MR_THEME.radius.pill,
                          background: MR_THEME.colors.cardBg,
                          color: MR_THEME.colors.textSecondary,
                          padding: "8px 12px",
                          cursor: creatingLocation
                            ? "default"
                            : "pointer",
                          fontWeight: 800,
                        }}
                      >
                        Cancel
                      </button>

                      <button
                        type="button"
                        onClick={handleCreateLocation}
                        disabled={creatingLocation}
                        style={{
                          border: "none",
                          borderRadius: MR_THEME.radius.pill,
                          background: MR_THEME.colors.primary,
                          color: "white",
                          padding: "8px 14px",
                          cursor: creatingLocation
                            ? "default"
                            : "pointer",
                          opacity: creatingLocation ? 0.7 : 1,
                          fontWeight: 850,
                        }}
                      >
                        {creatingLocation
                          ? "Creating..."
                          : "Create location"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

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
              padding: "16px 18px",
              borderBottom: `1px solid ${MR_THEME.colors.border}`,
              display: "flex",
              justifyContent: "space-between",
              gap: 14,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 900,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: MR_THEME.colors.textMuted,
                  marginBottom: 4,
                }}
              >
                Commercial pipeline
              </div>

              <h2
                style={{
                  margin: 0,
                  color: MR_THEME.colors.textPrimary,
                  fontSize: 20,
                  fontWeight: 950,
                  letterSpacing: "-0.015em",
                }}
              >
                Estimate register
              </h2>

              <p
                style={{
                  margin: "5px 0 0",
                  color: MR_THEME.colors.textSecondary,
                  fontSize: 13,
                }}
              >
                Review pricing, approval status, validity, and conversion progress.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadEstimates()}
              disabled={loading}
              style={{
                minHeight: 36,
                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                borderRadius: MR_THEME.radius.control,
                background: MR_THEME.colors.cardBg,
                color: MR_THEME.colors.textPrimary,
                fontWeight: 850,
                padding: "8px 12px",
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.65 : 1,
              }}
            >
              {loading ? "Refreshing..." : "Refresh"}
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
                  borderCollapse: "separate",
                  borderSpacing: 0,
                  minWidth: 940,
                }}
              >
                <thead>
                  <tr style={{ background: MR_THEME.colors.cardBgSoft }}>
                    {["Title", "Customer", "Status", "Priority", "Valid until", "Total", "Created", ""].map(
                      (heading) => (
                        <th
                          key={heading}
                          style={{
                            textAlign: "left",
                            padding: "11px 14px",
                            fontSize: 11,
                            fontWeight: 900,
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                            color: MR_THEME.colors.textMuted,
                            borderBottom: `1px solid ${MR_THEME.colors.border}`,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {heading}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {estimates.map((estimate, index) => {
                    const rowBackground =
                      index % 2 === 0
                        ? MR_THEME.colors.cardBg
                        : MR_THEME.colors.cardBgSoft;

                    return (
                    <tr
                      key={estimate.estimate_id}
                      style={{
                        background: rowBackground,
                        transition: "background 140ms ease",
                      }}
                      onMouseEnter={(event) => {
                        event.currentTarget.style.background =
                          "rgba(37, 99, 235, 0.05)";
                      }}
                      onMouseLeave={(event) => {
                        event.currentTarget.style.background = rowBackground;
                      }}
                    >
                      <td
                        style={{
                          padding: "13px 14px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 850,
                          minWidth: 300,
                        }}
                      >
                        <Link
                          href={`/estimates/${encodeURIComponent(estimate.estimate_id)}`}
                          style={{
                            color: MR_THEME.colors.primary,
                            textDecoration: "none",
                            fontWeight: 950,
                            fontSize: 14,
                            lineHeight: 1.35,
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
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            minHeight: 28,
                            padding: "5px 9px",
                            borderRadius: MR_THEME.radius.pill,
                            fontSize: 10,
                            fontWeight: 900,
                            letterSpacing: "0.035em",
                            whiteSpace: "nowrap",
                            ...statusBadgeStyle(estimate.status),
                          }}
                        >
                          {statusLabel(estimate.status)}
                        </span>
                      </td>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 12,
                        }}
                      >
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            minHeight: 26,
                            padding: "4px 8px",
                            borderRadius: MR_THEME.radius.pill,
                            fontSize: 10,
                            fontWeight: 900,
                            letterSpacing: "0.04em",
                            whiteSpace: "nowrap",
                            ...priorityBadgeStyle(estimate.priority),
                          }}
                        >
                          {priorityLabel(estimate.priority)}
                        </span>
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
                          padding: "13px 14px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textPrimary,
                          fontWeight: 950,
                          fontSize: 14,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {formatMoney(estimate.total_amount)}
                      </td>
                      <td
                        style={{
                          padding: "12px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textSecondary,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {formatDate(estimate.created_at)}
                      </td>

                      <td
                        style={{
                          padding: "12px 14px",
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          textAlign: "right",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <Link
                          href={`/estimates/${encodeURIComponent(estimate.estimate_id)}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            minHeight: 30,
                            padding: "5px 10px",
                            borderRadius: MR_THEME.radius.control,
                            border: `1px solid ${MR_THEME.colors.primary}`,
                            background: MR_THEME.colors.primary,
                            color: "#ffffff",
                            textDecoration: "none",
                            fontSize: 12,
                            fontWeight: 900,
                            boxShadow: "0 2px 7px rgba(37, 99, 235, 0.14)",
                          }}
                        >
                          Open
                        </Link>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
