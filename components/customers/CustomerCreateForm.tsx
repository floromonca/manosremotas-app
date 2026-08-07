"use client";

import { useState, type CSSProperties } from "react";

import { supabase } from "@/lib/supabaseClient";
import { MR_THEME } from "@/lib/theme";

export type CreatedCustomer = {
  customer_id: string;
  customer_type: "person" | "company";
  name: string;
  email: string | null;
  phone: string | null;
  billing_address: string | null;
};

type CustomerCreateFormProps = {
  companyId: string;
  existingCustomers?: Array<{
    customer_id: string;
    name: string;
  }>;
  initialName?: string;
  onCreated: (customer: CreatedCustomer) => void;
  onCancel: () => void;
};

export default function CustomerCreateForm({
  companyId,
  existingCustomers = [],
  initialName = "",
  onCreated,
  onCancel,
}: CustomerCreateFormProps) {
  const [customerType, setCustomerType] = useState<"person" | "company">(
    "company",
  );
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [billingAddress, setBillingAddress] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSave() {
    const normalizedName = name.trim();

    setErrorMessage("");

    if (!normalizedName) {
      setErrorMessage("Customer name is required.");
      return;
    }

    const existingCustomer = existingCustomers.find(
      (customer) =>
        customer.name.trim().toLowerCase() === normalizedName.toLowerCase(),
    );

    if (existingCustomer) {
      setErrorMessage(
        "A customer with this exact name already exists. Use the existing customer instead.",
      );
      return;
    }

    setSaving(true);

    try {
      const { data, error } = await supabase
        .from("customers")
        .insert({
          company_id: companyId,
          customer_type: customerType,
          name: normalizedName,
          email: email.trim() || null,
          phone: phone.trim() || null,
          billing_address: billingAddress.trim() || null,
        })
        .select(
          "customer_id, customer_type, name, email, phone, billing_address",
        )
        .single();

      if (error) throw error;

      onCreated(data as CreatedCustomer);
    } catch (error: any) {
      console.error("Error creating customer:", error);
      setErrorMessage(error?.message || "Could not create customer.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={styles.overlay} role="presentation">
      <div
        style={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-customer-title"
      >
        <div style={styles.header}>
          <div>
            <p style={styles.eyebrow}>Customer</p>
            <h2 id="create-customer-title" style={styles.title}>
              New Customer
            </h2>
            <p style={styles.subtitle}>
              Create the customer record first. Service locations can be added
              separately after the customer is saved.
            </p>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label="Close"
            style={styles.closeButton}
          >
            ×
          </button>
        </div>

        {errorMessage ? (
          <div style={styles.error}>{errorMessage}</div>
        ) : null}

        <div style={styles.form}>
          <label style={styles.field}>
            <span style={styles.label}>Customer type</span>
            <select
              value={customerType}
              onChange={(event) =>
                setCustomerType(event.target.value as "person" | "company")
              }
              disabled={saving}
              style={styles.input}
            >
              <option value="company">Company</option>
              <option value="person">Person</option>
            </select>
          </label>

          <label style={styles.field}>
            <span style={styles.label}>Name *</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={
                customerType === "company"
                  ? "Company name"
                  : "Customer name"
              }
              disabled={saving}
              autoFocus
              style={styles.input}
            />
          </label>

          <div style={styles.twoColumns}>
            <label style={styles.field}>
              <span style={styles.label}>Email</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Optional"
                disabled={saving}
                style={styles.input}
              />
            </label>

            <label style={styles.field}>
              <span style={styles.label}>Phone</span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="Optional"
                disabled={saving}
                style={styles.input}
              />
            </label>
          </div>

          <label style={styles.field}>
            <span style={styles.label}>Billing address</span>
            <textarea
              value={billingAddress}
              onChange={(event) => setBillingAddress(event.target.value)}
              placeholder="Optional billing address"
              disabled={saving}
              rows={3}
              style={{
                ...styles.input,
                resize: "vertical",
                fontFamily: "inherit",
              }}
            />
          </label>

          <div style={styles.locationNote}>
            <strong>Locations are managed separately.</strong>
            <span>
              After saving this customer, you can add one or multiple service
              locations from the customer record.
            </span>
          </div>
        </div>

        <div style={styles.footer}>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            style={styles.secondaryButton}
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{
              ...styles.primaryButton,
              opacity: saving ? 0.7 : 1,
            }}
          >
            {saving ? "Saving..." : "Save Customer"}
          </button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 1000,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    background: "rgba(15, 23, 42, 0.42)",
  },
  modal: {
    width: "100%",
    maxWidth: 620,
    maxHeight: "calc(100vh - 40px)",
    overflowY: "auto",
    boxSizing: "border-box",
    padding: 24,
    borderRadius: MR_THEME.radius.card,
    border: `1px solid ${MR_THEME.colors.border}`,
    background: MR_THEME.colors.cardBg,
    boxShadow: "0 24px 70px rgba(15, 23, 42, 0.22)",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 16,
  },
  eyebrow: {
    margin: 0,
    color: MR_THEME.colors.primary,
    fontSize: 12,
    fontWeight: 850,
    textTransform: "uppercase",
  },
  title: {
    margin: "4px 0 0",
    color: MR_THEME.colors.textPrimary,
    fontSize: 26,
    lineHeight: 1.2,
  },
  subtitle: {
    margin: "8px 0 0",
    color: MR_THEME.colors.textSecondary,
    fontSize: 14,
    lineHeight: 1.55,
  },
  closeButton: {
    width: 38,
    height: 38,
    flex: "0 0 auto",
    borderRadius: 999,
    border: `1px solid ${MR_THEME.colors.border}`,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textSecondary,
    cursor: "pointer",
    fontSize: 23,
    lineHeight: 1,
  },
  error: {
    marginTop: 16,
    padding: "11px 12px",
    borderRadius: MR_THEME.radius.control,
    border: "1px solid #fecaca",
    background: "#fef2f2",
    color: "#991b1b",
    fontSize: 13,
    fontWeight: 700,
  },
  form: {
    display: "grid",
    gap: 16,
    marginTop: 22,
  },
  field: {
    display: "grid",
    gap: 6,
  },
  label: {
    color: MR_THEME.colors.textPrimary,
    fontSize: 13,
    fontWeight: 800,
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    minHeight: 42,
    padding: "10px 12px",
    borderRadius: MR_THEME.radius.control,
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textPrimary,
    fontSize: 14,
  },
  twoColumns: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 14,
  },
  locationNote: {
    display: "grid",
    gap: 4,
    padding: "12px 14px",
    borderRadius: MR_THEME.radius.control,
    border: `1px solid ${MR_THEME.colors.border}`,
    background: MR_THEME.colors.cardBgSoft,
    color: MR_THEME.colors.textSecondary,
    fontSize: 13,
    lineHeight: 1.5,
  },
  footer: {
    display: "flex",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 22,
    paddingTop: 18,
    borderTop: `1px solid ${MR_THEME.colors.border}`,
  },
  secondaryButton: {
    minHeight: 42,
    padding: "0 16px",
    borderRadius: MR_THEME.radius.control,
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textPrimary,
    cursor: "pointer",
    fontWeight: 800,
  },
  primaryButton: {
    minHeight: 42,
    padding: "0 18px",
    borderRadius: MR_THEME.radius.control,
    border: `1px solid ${MR_THEME.colors.primary}`,
    background: MR_THEME.colors.primary,
    color: "#ffffff",
    cursor: "pointer",
    fontWeight: 850,
  },
};
