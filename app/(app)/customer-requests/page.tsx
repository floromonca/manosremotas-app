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
              {requests.map((request) => (
                <article
                  key={request.customer_request_id}
                  style={{
                    padding: 16,
                    borderBottom: `1px solid ${MR_THEME.colors.border}`,
                    display: "grid",
                    gap: 8,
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
                      <h3 style={{ margin: 0, color: MR_THEME.colors.textPrimary, fontSize: 16 }}>
                        {request.request_title}
                      </h3>

                      <div style={{ marginTop: 4, color: MR_THEME.colors.textSecondary, fontSize: 13 }}>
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

                  {request.request_description ? (
                    <p style={{ margin: 0, color: MR_THEME.colors.textSecondary, fontSize: 14, lineHeight: 1.5 }}>
                      {request.request_description}
                    </p>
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
                    <div style={{ color: MR_THEME.colors.textSecondary, fontSize: 12, fontWeight: 700 }}>
                      Submitted: {formatDate(request.submitted_at)}
                    </div>

                    <Link
                      href={`/customer-requests/${request.customer_request_id}`}
                      style={{
                        border: `1px solid ${MR_THEME.colors.border}`,
                        borderRadius: 999,
                        background: "white",
                        color: MR_THEME.colors.textPrimary,
                        fontWeight: 800,
                        fontSize: 13,
                        padding: "8px 12px",
                        textDecoration: "none",
                      }}
                    >
                      Open Request
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
