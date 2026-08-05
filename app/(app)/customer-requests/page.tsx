"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useActiveCompany } from "../../../hooks/useActiveCompany";
import { useAuthState } from "../../../hooks/useAuthState";
import { MR_THEME } from "../../../lib/theme";
import { supabase } from "../../../lib/supabaseClient";
import {
  fetchCustomerRequests,
  insertCustomerRequest,
  type CustomerRequestPriority,
  type CustomerRequestRow,
} from "../../../lib/supabase/customerRequests";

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

type RequestInboxView = "needs_review" | "ready_to_convert" | "completed" | "all";

const CUSTOMER_REQUEST_ACCESS_ROLES = ["owner", "admin", "office_staff", "viewer"];
const CUSTOMER_REQUEST_WRITE_ROLES = ["owner", "admin", "office_staff"];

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

function statusLabel(status: string) {
  return status.replaceAll("_", " ").toUpperCase();
}

function priorityLabel(priority: string) {
  return priority.toUpperCase();
}

export default function CustomerRequestsPage() {
  const router = useRouter();
  const { user, authLoading } = useAuthState();
  const { companyId, companyName, myRole, isLoadingCompany } = useActiveCompany();

  const [requests, setRequests] = useState<CustomerRequestRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [showNewRequest, setShowNewRequest] = useState(false);
  const [newCustomerId, setNewCustomerId] = useState("");
  const [newCustomerSearch, setNewCustomerSearch] = useState("");
  const [showCreateCustomer, setShowCreateCustomer] = useState(false);
  const [newCustomerType, setNewCustomerType] = useState<"person" | "company">("company");
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerEmail, setNewCustomerEmail] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [newLocationId, setNewLocationId] = useState("");
  const [showCreateLocation, setShowCreateLocation] = useState(false);
  const [newLocationType, setNewLocationType] = useState<LocationType>("other");
  const [newLocationLabel, setNewLocationLabel] = useState("");
  const [newLocationAddress, setNewLocationAddress] = useState("");
  const [creatingLocation, setCreatingLocation] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newPriority, setNewPriority] = useState<CustomerRequestPriority>("medium");

  const [isCompactDesktop, setIsCompactDesktop] = useState(false);
  const [activeInboxView, setActiveInboxView] = useState<RequestInboxView>("needs_review");
  const [requestSearch, setRequestSearch] = useState("");
  const [customerFilterId, setCustomerFilterId] = useState("");

  const canAccessCustomerRequests = useMemo(() => {
    return !!myRole && CUSTOMER_REQUEST_ACCESS_ROLES.includes(myRole);
  }, [myRole]);

  const canCreateCustomerRequests = useMemo(() => {
    return !!myRole && CUSTOMER_REQUEST_WRITE_ROLES.includes(myRole);
  }, [myRole]);

  const selectedNewCustomer = useMemo(() => {
    return customers.find((customer) => customer.customer_id === newCustomerId) || null;
  }, [customers, newCustomerId]);

  const matchingNewCustomers = useMemo(() => {
    const query = newCustomerSearch.trim().toLowerCase();

    if (!query || newCustomerId) return [];

    return customers
      .filter((customer) => {
        const searchableText = [
          customer.name,
          customer.email,
          customer.phone,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return searchableText.includes(query);
      })
      .slice(0, 8);
  }, [customers, newCustomerId, newCustomerSearch]);

  const filteredLocations = useMemo(() => {
    if (!newCustomerId) return [];
    return locations.filter((location) => location.customer_id === newCustomerId);
  }, [locations, newCustomerId]);

  const requestMetrics = useMemo(() => {
    return requests.reduce(
      (summary, request) => {
        summary.total += 1;

        if (["submitted", "under_review", "needs_more_info"].includes(request.status)) {
          summary.needsReview += 1;
        }

        if (request.status === "accepted") {
          summary.readyToConvert += 1;
        }

        if (["converted_to_work_order", "rejected", "closed"].includes(request.status)) {
          summary.completed += 1;
        }

        if (request.status === "converted_to_work_order") {
          summary.converted += 1;
        }

        if (["rejected", "closed"].includes(request.status)) {
          summary.closedOrRejected += 1;
        }

        return summary;
      },
      {
        total: 0,
        needsReview: 0,
        readyToConvert: 0,
        completed: 0,
        converted: 0,
        closedOrRejected: 0,
      },
    );
  }, [requests]);

  const visibleRequests = useMemo(() => {
    const normalizedSearch = requestSearch.trim().toLowerCase();

    return requests.filter((request) => {
      const matchesCustomer =
        !customerFilterId || request.customer_id === customerFilterId;

      const searchableText = [
        request.request_title,
        request.request_description,
        request.customers?.name,
        request.customer_contact_name,
        request.locations?.label,
        request.site_label,
        request.service_address,
        request.status,
        request.priority,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch =
        !normalizedSearch || searchableText.includes(normalizedSearch);

      return matchesCustomer && matchesSearch;
    });
  }, [customerFilterId, requestSearch, requests]);

  const needsReviewRequests = useMemo(() => {
    return visibleRequests.filter((request) =>
      ["submitted", "under_review", "needs_more_info"].includes(request.status),
    );
  }, [visibleRequests]);

  const readyToConvertRequests = useMemo(() => {
    return visibleRequests.filter((request) => request.status === "accepted");
  }, [visibleRequests]);

  const completedRequests = useMemo(() => {
    return visibleRequests.filter((request) =>
      ["converted_to_work_order", "rejected", "closed"].includes(request.status),
    );
  }, [visibleRequests]);

  const activeRequests = useMemo(() => {
    if (activeInboxView === "needs_review") return needsReviewRequests;
    if (activeInboxView === "ready_to_convert") return readyToConvertRequests;
    if (activeInboxView === "completed") return completedRequests;
    return visibleRequests;
  }, [activeInboxView, completedRequests, needsReviewRequests, readyToConvertRequests, visibleRequests]);

  const activeInboxTitle = useMemo(() => {
    if (activeInboxView === "needs_review") return "Needs Review";
    if (activeInboxView === "ready_to_convert") return "Ready to Convert";
    if (activeInboxView === "completed") return "Completed";
    return "All Requests";
  }, [activeInboxView]);

  const activeInboxDescription = useMemo(() => {
    if (activeInboxView === "needs_review") return "New or incomplete requests that still need a decision.";
    if (activeInboxView === "ready_to_convert") return "Accepted requests ready to become a Work Order or Estimate.";
    if (activeInboxView === "completed") return "Requests that were converted, rejected, or closed.";
    return "All customer requests for this company.";
  }, [activeInboxView]);

  const activeInboxEmptyMessage = useMemo(() => {
    if (activeInboxView === "needs_review") return "No requests need review.";
    if (activeInboxView === "ready_to_convert") return "No accepted requests are waiting to be converted.";
    if (activeInboxView === "completed") return "No completed requests yet.";
    return "No customer requests yet.";
  }, [activeInboxView]);

  const loadCustomerRequests = useCallback(async () => {
    if (!companyId) return;

    setLoading(true);

    try {
      const { data, error } = await fetchCustomerRequests(companyId);

      if (error) throw error;

      setRequests((data || []) as unknown as CustomerRequestRow[]);
    } catch (error: any) {
      console.error("Error loading customer requests:", error);
      alert(error.message || "Error loading customer requests");
      setRequests([]);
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

    if (!canAccessCustomerRequests) {
      router.replace("/work-orders");
      return;
    }
  }, [authLoading, user, isLoadingCompany, canAccessCustomerRequests, router]);

  useEffect(() => {
    if (!companyId) return;
    if (!canAccessCustomerRequests) return;

    queueMicrotask(() => {
      void loadCustomerRequests();
      void loadCustomersAndLocations();
    });
  }, [companyId, canAccessCustomerRequests, loadCustomerRequests, loadCustomersAndLocations]);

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

  function resetNewLocationForm() {
    setNewLocationId("");
    setShowCreateLocation(false);
    setNewLocationType("other");
    setNewLocationLabel("");
    setNewLocationAddress("");
  }

  function resetNewCustomerForm() {
    setShowCreateCustomer(false);
    setNewCustomerType("company");
    setNewCustomerName("");
    setNewCustomerEmail("");
    setNewCustomerPhone("");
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
      (customer) => customer.name.trim().toLowerCase() === normalizedName
    );

    if (existingCustomer) {
      alert("A customer with this exact name already exists. Select the existing customer instead.");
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
          a.name.localeCompare(b.name)
        )
      );
      setNewCustomerId(createdCustomer.customer_id);
      setNewCustomerSearch(createdCustomer.name);
      resetNewLocationForm();
      resetNewCustomerForm();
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
        location.address.trim().toLowerCase() === normalizedAddress
    );

    if (existingLocation) {
      alert(
        "A location with this exact address already exists for this customer. Select the existing location instead."
      );
      setShowCreateLocation(false);
      setNewLocationId(existingLocation.location_id);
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
        .select("location_id, customer_id, location_type, label, address")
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

  async function handleCreateRequest() {
    if (!companyId) {
      alert("No active company selected");
      return;
    }

    if (!newTitle.trim()) {
      alert("Request title is required");
      return;
    }

    const selectedCustomer = customers.find((customer) => customer.customer_id === newCustomerId);
    const selectedLocation = locations.find((location) => location.location_id === newLocationId);

    setSaving(true);

    try {
      const { error } = await insertCustomerRequest({
        company_id: companyId,
        customer_id: newCustomerId || null,
        location_id: newLocationId || null,
        request_title: newTitle,
        request_description: newDescription || null,
        priority: newPriority,
        customer_contact_name: selectedCustomer?.name || null,
        customer_contact_email: selectedCustomer?.email || null,
        customer_contact_phone: selectedCustomer?.phone || null,
        site_label: selectedLocation?.label || null,
        service_address: selectedLocation?.address || null,
      });

      if (error) throw error;

      setNewCustomerId("");
      setNewCustomerSearch("");
      resetNewCustomerForm();
      resetNewLocationForm();
      setNewTitle("");
      setNewDescription("");
      setNewPriority("medium");
      setShowNewRequest(false);

      await loadCustomerRequests();
    } catch (error: any) {
      console.error("Error creating customer request:", error);
      alert(error.message || "Error creating customer request");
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
        <div style={{ color: MR_THEME.colors.textSecondary }}>Loading customer requests...</div>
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
          <div style={{ display: "grid", gap: 18 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 18,
                alignItems: "flex-start",
                flexWrap: "wrap",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 11,
                    textTransform: "uppercase",
                    letterSpacing: "0.1em",
                    color: MR_THEME.colors.textMuted,
                    fontWeight: 900,
                    marginBottom: 6,
                  }}
                >
                  Customer intake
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
                  Customer Requests
                </h1>

                <div
                  style={{
                    marginTop: 8,
                    color: MR_THEME.colors.textSecondary,
                    fontSize: 14,
                    lineHeight: 1.5,
                    maxWidth: 680,
                  }}
                >
                  Review incoming customer needs, make the commercial decision, and move accepted
                  work into Estimates or Work Orders.
                </div>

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

              {canCreateCustomerRequests ? (
                <button
                  type="button"
                  onClick={() => setShowNewRequest((value) => !value)}
                  style={{
                    minHeight: 42,
                    border: `1px solid ${MR_THEME.colors.primary}`,
                    borderRadius: MR_THEME.radius.control,
                    background: showNewRequest
                      ? MR_THEME.colors.cardBg
                      : MR_THEME.colors.primary,
                    color: showNewRequest
                      ? MR_THEME.colors.primary
                      : "#ffffff",
                    fontWeight: 900,
                    padding: "10px 16px",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {showNewRequest ? "Close form" : "+ New Customer Request"}
                </button>
              ) : null}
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
                  label: "Total requests",
                  value: loading ? "—" : requestMetrics.total,
                  accent: MR_THEME.colors.primary,
                  background: MR_THEME.colors.primarySoft,
                },
                {
                  label: "Needs review",
                  value: loading ? "—" : requestMetrics.needsReview,
                  accent: "#d97706",
                  background: "rgba(217, 119, 6, 0.07)",
                },
                {
                  label: "Ready to convert",
                  value: loading ? "—" : requestMetrics.readyToConvert,
                  accent: "#7c3aed",
                  background: "rgba(124, 58, 237, 0.06)",
                },
                {
                  label: "Closed / Rejected",
                  value: loading ? "—" : requestMetrics.closedOrRejected,
                  accent: "#b91c1c",
                  background: "rgba(220, 38, 38, 0.06)",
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
              }}
            >
              {[
                {
                  label: "Needs Review",
                  value: requestMetrics.needsReview,
                  color: "#b45309",
                  background: "rgba(217, 119, 6, 0.08)",
                  border: "rgba(217, 119, 6, 0.24)",
                },
                {
                  label: "Ready to Convert",
                  value: requestMetrics.readyToConvert,
                  color: "#6d28d9",
                  background: "rgba(124, 58, 237, 0.08)",
                  border: "rgba(124, 58, 237, 0.22)",
                },
                {
                  label: "Converted",
                  value: requestMetrics.converted,
                  color: "#1d4ed8",
                  background: "rgba(37, 99, 235, 0.08)",
                  border: "rgba(37, 99, 235, 0.22)",
                },
                {
                  label: "Closed / Rejected",
                  value: requestMetrics.closedOrRejected,
                  color: "#b91c1c",
                  background: "rgba(220, 38, 38, 0.07)",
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

        {showNewRequest && canCreateCustomerRequests ? (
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
            <h2 style={{ margin: 0, color: MR_THEME.colors.textPrimary, fontSize: 18 }}>
              New Customer Request
            </h2>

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
                  htmlFor="customer-request-customer-search"
                  style={{ fontWeight: 700 }}
                >
                  Customer
                </label>

                {selectedNewCustomer ? (
                  <div
                    style={{
                      minHeight: 42,
                      padding: "9px 10px",
                      borderRadius: 10,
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

                      {selectedNewCustomer.email || selectedNewCustomer.phone ? (
                        <div
                          style={{
                            marginTop: 2,
                            color: MR_THEME.colors.textSecondary,
                            fontSize: 12,
                          }}
                        >
                          {[selectedNewCustomer.email, selectedNewCustomer.phone]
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
                        border: `1px solid ${MR_THEME.colors.borderStrong}`,
                        borderRadius: 999,
                        background: MR_THEME.colors.cardBg,
                        color: MR_THEME.colors.primary,
                        fontWeight: 800,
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
                      id="customer-request-customer-search"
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
                        padding: 10,
                        borderRadius: 10,
                        border: `1px solid ${MR_THEME.colors.border}`,
                      }}
                    />

                    {newCustomerSearch.trim() && !showCreateCustomer ? (
                      <div
                        style={{
                          position: "absolute",
                          zIndex: 20,
                          top: "calc(100% + 6px)",
                          left: 0,
                          right: 0,
                          maxHeight: 260,
                          overflowY: "auto",
                          border: `1px solid ${MR_THEME.colors.border}`,
                          borderRadius: 10,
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
                                resetNewLocationForm();
                                resetNewCustomerForm();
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
                              padding: 12,
                              color: MR_THEME.colors.textSecondary,
                              fontSize: 13,
                              lineHeight: 1.4,
                            }}
                          >
                            No matching customer found.
                          </div>
                        )}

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
                            width: "100%",
                            border: "none",
                            background: MR_THEME.colors.cardBgSoft,
                            color: MR_THEME.colors.primary,
                            padding: "11px 12px",
                            textAlign: "left",
                            cursor: "pointer",
                            fontWeight: 850,
                          }}
                        >
                          + Create new customer
                        </button>
                      </div>
                    ) : null}

                    {showCreateCustomer ? (
                      <div
                        style={{
                          marginTop: 10,
                          padding: 12,
                          display: "grid",
                          gap: 10,
                          border: `1px solid ${MR_THEME.colors.border}`,
                          borderRadius: 10,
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
                            Review the matches above before creating a new record.
                          </div>
                        </div>

                        <label style={{ display: "grid", gap: 5, fontWeight: 700 }}>
                          Customer type
                          <select
                            value={newCustomerType}
                            onChange={(event) =>
                              setNewCustomerType(
                                event.target.value as "person" | "company"
                              )
                            }
                            style={{
                              padding: 10,
                              borderRadius: 10,
                              border: `1px solid ${MR_THEME.colors.border}`,
                              background: MR_THEME.colors.cardBg,
                            }}
                          >
                            <option value="company">Company</option>
                            <option value="person">Person</option>
                          </select>
                        </label>

                        <label style={{ display: "grid", gap: 5, fontWeight: 700 }}>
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
                              borderRadius: 10,
                              border: `1px solid ${MR_THEME.colors.border}`,
                            }}
                          />
                        </label>

                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: isCompactDesktop
                              ? "repeat(2, minmax(0, 1fr))"
                              : "1fr",
                            gap: 10,
                          }}
                        >
                          <label style={{ display: "grid", gap: 5, fontWeight: 700 }}>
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
                                borderRadius: 10,
                                border: `1px solid ${MR_THEME.colors.border}`,
                              }}
                            />
                          </label>

                          <label style={{ display: "grid", gap: 5, fontWeight: 700 }}>
                            Phone
                            <input
                              value={newCustomerPhone}
                              onChange={(event) =>
                                setNewCustomerPhone(event.target.value)
                              }
                              placeholder="Optional"
                              style={{
                                padding: 10,
                                borderRadius: 10,
                                border: `1px solid ${MR_THEME.colors.border}`,
                              }}
                            />
                          </label>
                        </div>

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
                              setShowCreateCustomer(false);
                              setNewCustomerType("company");
                              setNewCustomerName("");
                              setNewCustomerEmail("");
                              setNewCustomerPhone("");
                            }}
                            disabled={creatingCustomer}
                            style={{
                              border: `1px solid ${MR_THEME.colors.borderStrong}`,
                              borderRadius: 999,
                              background: MR_THEME.colors.cardBg,
                              color: MR_THEME.colors.textSecondary,
                              padding: "8px 12px",
                              cursor: creatingCustomer ? "default" : "pointer",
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
                              borderRadius: 999,
                              background: MR_THEME.colors.primary,
                              color: "#fff",
                              padding: "8px 14px",
                              cursor: creatingCustomer ? "default" : "pointer",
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
                <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
                  Location
                  <select
                    value={newLocationId}
                    onChange={(event) => {
                      setNewLocationId(event.target.value);
                      setShowCreateLocation(false);
                    }}
                    disabled={!newCustomerId}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: `1px solid ${MR_THEME.colors.border}`,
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
                      borderRadius: 10,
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

                    <label style={{ display: "grid", gap: 5, fontWeight: 700 }}>
                      Location type
                      <select
                        value={newLocationType}
                        onChange={(event) =>
                          setNewLocationType(event.target.value as LocationType)
                        }
                        style={{
                          padding: 10,
                          borderRadius: 10,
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

                    <label style={{ display: "grid", gap: 5, fontWeight: 700 }}>
                      Label
                      <input
                        value={newLocationLabel}
                        onChange={(event) =>
                          setNewLocationLabel(event.target.value)
                        }
                        placeholder="Optional, for example Plant or Head Office"
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          border: `1px solid ${MR_THEME.colors.border}`,
                        }}
                      />
                    </label>

                    <label style={{ display: "grid", gap: 5, fontWeight: 700 }}>
                      Address
                      <input
                        value={newLocationAddress}
                        onChange={(event) =>
                          setNewLocationAddress(event.target.value)
                        }
                        placeholder="Street address, city, province, postal code"
                        style={{
                          padding: 10,
                          borderRadius: 10,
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
                          border: `1px solid ${MR_THEME.colors.borderStrong}`,
                          borderRadius: 999,
                          background: MR_THEME.colors.cardBg,
                          color: MR_THEME.colors.textSecondary,
                          padding: "8px 12px",
                          cursor: creatingLocation ? "default" : "pointer",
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
                          borderRadius: 999,
                          background: MR_THEME.colors.primary,
                          color: "#fff",
                          padding: "8px 14px",
                          cursor: creatingLocation ? "default" : "pointer",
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

              <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
                Request title
                <input
                  value={newTitle}
                  onChange={(event) => setNewTitle(event.target.value)}
                  placeholder="Example: Lobby door not closing"
                  style={{ padding: 10, borderRadius: 10, border: `1px solid ${MR_THEME.colors.border}` }}
                />
              </label>

              <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
                Priority
                <select
                  value={newPriority}
                  onChange={(event) => setNewPriority(event.target.value as CustomerRequestPriority)}
                  style={{ padding: 10, borderRadius: 10, border: `1px solid ${MR_THEME.colors.border}` }}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>
            </div>

            <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
              Description
              <textarea
                value={newDescription}
                onChange={(event) => setNewDescription(event.target.value)}
                placeholder="Describe what the customer is requesting..."
                rows={4}
                style={{
                  padding: 10,
                  borderRadius: 10,
                  border: `1px solid ${MR_THEME.colors.border}`,
                  resize: "vertical",
                }}
              />
            </label>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={() => setShowNewRequest(false)}
                disabled={saving}
                style={{
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: 999,
                  background: "white",
                  color: MR_THEME.colors.textPrimary,
                  fontWeight: 800,
                  padding: "10px 14px",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleCreateRequest}
                disabled={saving}
                style={{
                  border: "none",
                  borderRadius: 999,
                  background: MR_THEME.colors.primary,
                  color: "white",
                  fontWeight: 800,
                  padding: "10px 14px",
                  cursor: "pointer",
                  opacity: saving ? 0.7 : 1,
                }}
              >
                {saving ? "Saving..." : "Create Request"}
              </button>
            </div>
          </section>
        ) : null}

        <section
          style={{
            border: `1px solid ${MR_THEME.colors.border}`,
            borderRadius: MR_THEME.radius.card,
            background: MR_THEME.colors.cardBg,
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
                Intake pipeline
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
                Customer request register
              </h2>

              <div
                style={{
                  marginTop: 5,
                  color: MR_THEME.colors.textSecondary,
                  fontSize: 13,
                }}
              >
                Review incoming requests, commercial decisions, and conversion progress.
              </div>
            </div>

            <button
              type="button"
              onClick={loadCustomerRequests}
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

          {loading ? (
            <div style={{ padding: 16, color: MR_THEME.colors.textSecondary }}>
              Loading requests...
            </div>
          ) : requests.length === 0 ? (
            <div style={{ padding: 24, color: MR_THEME.colors.textSecondary }}>
              No customer requests yet.
            </div>
          ) : (
            <div style={{ display: "grid" }}>
              <div
                style={{
                  padding: "14px 16px",
                  borderBottom: `1px solid ${MR_THEME.colors.border}`,
                  background: MR_THEME.colors.cardBgSoft,
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                <RequestInboxTab
                  label="Needs Review"
                  count={needsReviewRequests.length}
                  active={activeInboxView === "needs_review"}
                  onClick={() => setActiveInboxView("needs_review")}
                />

                <RequestInboxTab
                  label="Ready to Convert"
                  count={readyToConvertRequests.length}
                  active={activeInboxView === "ready_to_convert"}
                  onClick={() => setActiveInboxView("ready_to_convert")}
                />

                <RequestInboxTab
                  label="Completed"
                  count={completedRequests.length}
                  active={activeInboxView === "completed"}
                  onClick={() => setActiveInboxView("completed")}
                />

                <RequestInboxTab
                  label="All"
                  count={visibleRequests.length}
                  active={activeInboxView === "all"}
                  onClick={() => setActiveInboxView("all")}
                />

                <div
                  style={{
                    flex: "1 1 260px",
                    minWidth: 220,
                  }}
                >
                  <input
                    value={requestSearch}
                    onChange={(event) => setRequestSearch(event.target.value)}
                    placeholder="Search requests"
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      border: `1px solid ${MR_THEME.colors.border}`,
                      borderRadius: MR_THEME.radius.control,
                      background: MR_THEME.colors.cardBg,
                      color: MR_THEME.colors.textPrimary,
                      fontWeight: 700,
                      padding: "10px 14px",
                      outline: "none",
                    }}
                  />
                </div>

                <select
                  value={customerFilterId}
                  onChange={(event) => setCustomerFilterId(event.target.value)}
                  style={{
                    minWidth: 190,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.control,
                    background: MR_THEME.colors.cardBg,
                    color: MR_THEME.colors.textPrimary,
                    fontWeight: 800,
                    padding: "10px 14px",
                    outline: "none",
                  }}
                >
                  <option value="">All customers</option>
                  {customers.map((customer) => (
                    <option key={customer.customer_id} value={customer.customer_id}>
                      {customer.name}
                    </option>
                  ))}
                </select>
              </div>

              <section>
                <div
                  style={{
                    padding: "16px 16px 10px",
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <h3
                      style={{
                        margin: 0,
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 20,
                        fontWeight: 900,
                      }}
                    >
                      {activeInboxTitle}{" "}
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          minWidth: 24,
                          height: 24,
                          borderRadius: 999,
                          background: "#F8FAFC",
                          border: `1px solid ${MR_THEME.colors.border}`,
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 12,
                          fontWeight: 900,
                        }}
                      >
                        {activeRequests.length}
                      </span>
                    </h3>

                    <div
                      style={{
                        marginTop: 4,
                        color: MR_THEME.colors.textSecondary,
                        fontSize: 13,
                        lineHeight: 1.45,
                      }}
                    >
                      {activeInboxDescription}
                    </div>
                  </div>
                </div>

                {activeRequests.length === 0 ? (
                  <div
                    style={{
                      margin: "0 16px 18px",
                      padding: "22px 18px",
                      borderRadius: MR_THEME.radius.control,
                      border: `1px dashed ${MR_THEME.colors.borderStrong}`,
                      background: MR_THEME.colors.cardBgSoft,
                      display: "grid",
                      justifyItems: "start",
                      gap: 7,
                    }}
                  >
                    <div
                      style={{
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 15,
                        fontWeight: 900,
                      }}
                    >
                      Nothing waiting here
                    </div>

                    <div
                      style={{
                        color: MR_THEME.colors.textSecondary,
                        fontSize: 13,
                        lineHeight: 1.5,
                      }}
                    >
                      {activeInboxEmptyMessage}
                    </div>

                    {activeInboxView !== "all" ? (
                      <button
                        type="button"
                        onClick={() => setActiveInboxView("all")}
                        style={{
                          marginTop: 3,
                          minHeight: 34,
                          padding: "7px 11px",
                          borderRadius: MR_THEME.radius.control,
                          border: `1px solid ${MR_THEME.colors.primary}`,
                          background: MR_THEME.colors.cardBg,
                          color: MR_THEME.colors.primary,
                          fontSize: 12,
                          fontWeight: 900,
                          cursor: "pointer",
                        }}
                      >
                        Show all requests
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div style={{ display: "grid" }}>
                    {activeRequests.map((request) => (
                      <RequestListItem key={request.customer_request_id} request={request} />
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function RequestInboxTab({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: `1px solid ${active ? MR_THEME.colors.primary : MR_THEME.colors.border}`,
        borderRadius: MR_THEME.radius.control,
        background: active ? MR_THEME.colors.primary : MR_THEME.colors.cardBg,
        color: active ? "#ffffff" : MR_THEME.colors.textPrimary,
        fontWeight: 900,
        fontSize: 13,
        padding: "9px 12px",
        cursor: "pointer",
        display: "inline-flex",
        gap: 8,
        alignItems: "center",
        boxShadow: active ? "0 4px 12px rgba(37, 99, 235, 0.14)" : "none",
      }}
    >
      <span>{label}</span>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          minWidth: 22,
          height: 22,
          borderRadius: 999,
          background: active ? "rgba(255,255,255,0.18)" : "#F8FAFC",
          border: active ? "1px solid rgba(255,255,255,0.24)" : `1px solid ${MR_THEME.colors.border}`,
          color: active ? "#ffffff" : MR_THEME.colors.textSecondary,
          fontSize: 12,
          fontWeight: 900,
        }}
      >
        {count}
      </span>
    </button>
  );
}

function RequestGroup({
  title,
  description,
  requests,
  emptyMessage,
  isLast = false,
}: {
  title: string;
  description: string;
  requests: CustomerRequestRow[];
  emptyMessage: string;
  isLast?: boolean;
}) {
  return (
    <section
      style={{
        borderBottom: isLast ? "none" : `1px solid ${MR_THEME.colors.border}`,
      }}
    >
      <div
        style={{
          padding: "16px 16px 10px",
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h3
            style={{
              margin: 0,
              color: MR_THEME.colors.textPrimary,
              fontSize: 17,
            }}
          >
            {title}{" "}
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                minWidth: 24,
                height: 24,
                borderRadius: 999,
                background: "#F8FAFC",
                border: `1px solid ${MR_THEME.colors.border}`,
                color: MR_THEME.colors.textSecondary,
                fontSize: 12,
                fontWeight: 900,
              }}
            >
              {requests.length}
            </span>
          </h3>

          <div
            style={{
              marginTop: 4,
              color: MR_THEME.colors.textSecondary,
              fontSize: 13,
              lineHeight: 1.45,
            }}
          >
            {description}
          </div>
        </div>
      </div>

      {requests.length === 0 ? (
        <div
          style={{
            padding: "0 16px 16px",
            color: MR_THEME.colors.textMuted,
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          {emptyMessage}
        </div>
      ) : (
        <div style={{ display: "grid" }}>
          {requests.map((request) => (
            <RequestListItem key={request.customer_request_id} request={request} />
          ))}
        </div>
      )}
    </section>
  );
}

function RequestListItem({ request }: { request: CustomerRequestRow }) {
  const isNeedsReview = ["submitted", "under_review", "needs_more_info"].includes(request.status);
  const isReadyToConvert = request.status === "accepted";
  const isCompleted = ["converted_to_work_order", "rejected", "closed"].includes(request.status);

  const actionLabel = isReadyToConvert
    ? "Continue"
    : request.status === "converted_to_work_order"
      ? "Open"
      : isNeedsReview
        ? "Open Review"
        : "Open Request";

  const statusTone =
    isReadyToConvert
      ? { background: "#ECFDF5", color: "#166534", border: "#BBF7D0" }
      : isCompleted
        ? { background: "#EEF2FF", color: "#3730A3", border: "#C7D2FE" }
        : { background: "#FFF7ED", color: "#9A3412", border: "#FED7AA" };

  const accentColor = isReadyToConvert
    ? "#16a34a"
    : isCompleted
      ? "#4f46e5"
      : "#d97706";

  return (
    <article
      style={{
        margin: "0 16px 14px",
        padding: 16,
        border: `1px solid ${MR_THEME.colors.border}`,
        borderLeft: `4px solid ${accentColor}`,
        borderRadius: MR_THEME.radius.card,
        background: MR_THEME.colors.cardBg,
        boxShadow: "0 8px 24px rgba(15, 23, 42, 0.04)",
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
        <div style={{ minWidth: 0 }}>
          <h4
            style={{
              margin: 0,
              color: MR_THEME.colors.textPrimary,
              fontSize: 17,
              fontWeight: 900,
              lineHeight: 1.25,
            }}
          >
            {request.request_title}
          </h4>

          <div
            style={{
              marginTop: 5,
              color: MR_THEME.colors.textSecondary,
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {request.customers?.name || request.customer_contact_name || "No customer"} ·{" "}
            {request.locations?.label || request.site_label || request.service_address || "No location"}
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <span
            style={{
              borderRadius: 999,
              background: statusTone.background,
              color: statusTone.color,
              border: `1px solid ${statusTone.border}`,
              fontSize: 12,
              fontWeight: 900,
              padding: "7px 10px",
              whiteSpace: "nowrap",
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
              padding: "7px 10px",
              whiteSpace: "nowrap",
            }}
          >
            {priorityLabel(request.priority)}
          </span>
        </div>
      </div>

      {request.request_description ? (
        <div
          style={{
            margin: 0,
            color: MR_THEME.colors.textSecondary,
            fontSize: 14,
            lineHeight: 1.5,
            background: "#F8FAFC",
            border: `1px solid ${MR_THEME.colors.border}`,
            borderRadius: 12,
            padding: "10px 12px",
          }}
        >
          {request.request_description}
        </div>
      ) : null}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
            flexWrap: "wrap",
            color: MR_THEME.colors.textSecondary,
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          <span>Submitted: {formatDate(request.submitted_at)}</span>

          {isNeedsReview ? (
            <span style={{ color: "#9A3412" }}>Needs decision</span>
          ) : isReadyToConvert ? (
            <span style={{ color: "#166534" }}>Ready for next step</span>
          ) : request.status === "converted_to_work_order" ? (
            <span style={{ color: "#3730A3" }}>Converted to Work Order</span>
          ) : null}
        </div>

        <Link
          href={`/customer-requests/${request.customer_request_id}`}
          style={{
            border: `1px solid ${isNeedsReview || isReadyToConvert ? MR_THEME.colors.primary : MR_THEME.colors.border}`,
            borderRadius: 999,
            background: isNeedsReview || isReadyToConvert ? MR_THEME.colors.primary : "white",
            color: isNeedsReview || isReadyToConvert ? "#ffffff" : MR_THEME.colors.textPrimary,
            fontWeight: 900,
            fontSize: 13,
            padding: "9px 13px",
            textDecoration: "none",
            boxShadow: isNeedsReview || isReadyToConvert ? "0 8px 18px rgba(37, 99, 235, 0.18)" : "none",
          }}
        >
          {actionLabel}
        </Link>
      </div>
    </article>
  );
}
