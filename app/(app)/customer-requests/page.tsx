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
  const [newLocationId, setNewLocationId] = useState("");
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

  const filteredLocations = useMemo(() => {
    if (!newCustomerId) return [];
    return locations.filter((location) => location.customer_id === newCustomerId);
  }, [locations, newCustomerId]);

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
      setNewLocationId("");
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
                Customer Requests
              </div>

              <h1
                style={{
                  ...MR_THEME.typography.pageTitle,
                  margin: 0,
                  color: MR_THEME.colors.textPrimary,
                }}
              >
                Customer Requests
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
                Intake requests from customers before they become Work Orders.
                {companyName ? ` Active company: ${companyName}.` : ""}
              </div>
            </div>

            {canCreateCustomerRequests ? (
              <button
                type="button"
                onClick={() => setShowNewRequest((value) => !value)}
                style={{
                  border: "none",
                  borderRadius: 999,
                  background: MR_THEME.colors.primary,
                  color: "white",
                  fontWeight: 800,
                  padding: "10px 14px",
                  cursor: "pointer",
                }}
              >
                {showNewRequest ? "Close" : "New Customer Request"}
              </button>
            ) : null}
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
              <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
                Customer
                <select
                  value={newCustomerId}
                  onChange={(event) => {
                    setNewCustomerId(event.target.value);
                    setNewLocationId("");
                  }}
                  style={{ padding: 10, borderRadius: 10, border: `1px solid ${MR_THEME.colors.border}` }}
                >
                  <option value="">No customer selected</option>
                  {customers.map((customer) => (
                    <option key={customer.customer_id} value={customer.customer_id}>
                      {customer.name}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
                Location
                <select
                  value={newLocationId}
                  onChange={(event) => setNewLocationId(event.target.value)}
                  disabled={!newCustomerId}
                  style={{ padding: 10, borderRadius: 10, border: `1px solid ${MR_THEME.colors.border}` }}
                >
                  <option value="">No location selected</option>
                  {filteredLocations.map((location) => (
                    <option key={location.location_id} value={location.location_id}>
                      {location.label || location.address}
                    </option>
                  ))}
                </select>
              </label>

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
              padding: 16,
              borderBottom: `1px solid ${MR_THEME.colors.border}`,
              display: "flex",
              justifyContent: "space-between",
              gap: 12,
              alignItems: "center",
            }}
          >
            <div>
              <h2 style={{ margin: 0, color: MR_THEME.colors.textPrimary, fontSize: 18 }}>
                Requests
              </h2>
              <div style={{ marginTop: 4, color: MR_THEME.colors.textSecondary, fontSize: 13 }}>
                {requests.length} request{requests.length === 1 ? "" : "s"}
              </div>
            </div>

            <button
              type="button"
              onClick={loadCustomerRequests}
              disabled={loading}
              style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                borderRadius: 999,
                background: "white",
                color: MR_THEME.colors.textPrimary,
                fontWeight: 800,
                padding: "8px 12px",
                cursor: "pointer",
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
                  padding: 16,
                  borderBottom: `1px solid ${MR_THEME.colors.border}`,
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
                      borderRadius: 999,
                      background: "#ffffff",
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
                    borderRadius: 999,
                    background: "#ffffff",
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
                      padding: "0 16px 20px",
                      color: MR_THEME.colors.textMuted,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    {activeInboxEmptyMessage}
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
        borderRadius: 999,
        background: active ? MR_THEME.colors.primary : "#ffffff",
        color: active ? "#ffffff" : MR_THEME.colors.textPrimary,
        fontWeight: 900,
        fontSize: 13,
        padding: "9px 12px",
        cursor: "pointer",
        display: "inline-flex",
        gap: 8,
        alignItems: "center",
        boxShadow: active ? "0 8px 18px rgba(37, 99, 235, 0.18)" : "none",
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

  return (
    <article
      style={{
        margin: "0 16px 14px",
        padding: 16,
        border: `1px solid ${MR_THEME.colors.border}`,
        borderRadius: 18,
        background: "#ffffff",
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
