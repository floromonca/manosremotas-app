"use client";

import { useState, type CSSProperties } from "react";
import { MR_THEME } from "@/lib/theme";

export type CustomerEditValues = {
  customer_type: "person" | "company";
  name: string;
  email: string | null;
  phone: string | null;
  billing_address: string | null;
};

type CustomerEditFormProps = {
  customer: CustomerEditValues;
  saving?: boolean;
  errorMessage?: string;
  onSave: (values: CustomerEditValues) => void;
  onCancel: () => void;
};

export default function CustomerEditForm({
  customer,
  saving = false,
  errorMessage = "",
  onSave,
  onCancel,
}: CustomerEditFormProps) {
  const [customerType, setCustomerType] = useState<"person" | "company">(
    customer.customer_type,
  );
  const [name, setName] = useState(customer.name);
  const [email, setEmail] = useState(customer.email || "");
  const [phone, setPhone] = useState(customer.phone || "");
  const [billingAddress, setBillingAddress] = useState(
    customer.billing_address || "",
  );
  const [validationError, setValidationError] = useState("");

  function handleSubmit() {
    const cleanName = name.trim();

    setValidationError("");

    if (!cleanName) {
      setValidationError("Customer name is required.");
      return;
    }

    onSave({
      customer_type: customerType,
      name: cleanName,
      email: email.trim() || null,
      phone: phone.trim() || null,
      billing_address: billingAddress.trim() || null,
    });
  }

  return (
    <div style={styles.overlay} role="presentation">
      <div
        style={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-customer-title"
      >
        <div style={styles.header}>
          <div>
            <p style={styles.eyebrow}>Customer</p>
            <h2 id="edit-customer-title" style={styles.title}>
              Edit Customer
            </h2>
            <p style={styles.subtitle}>
              Update the customer record. Service locations remain separate.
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

        {validationError || errorMessage ? (
          <div style={styles.error}>
            {validationError || errorMessage}
          </div>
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
                disabled={saving}
                placeholder="Optional"
                style={styles.input}
              />
            </label>

            <label style={styles.field}>
              <span style={styles.label}>Phone</span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                disabled={saving}
                placeholder="Optional"
                style={styles.input}
              />
            </label>
          </div>

          <label style={styles.field}>
            <span style={styles.label}>Billing address</span>
            <textarea
              value={billingAddress}
              onChange={(event) => setBillingAddress(event.target.value)}
              disabled={saving}
              rows={3}
              placeholder="Optional billing address"
              style={{
                ...styles.input,
                resize: "vertical",
                fontFamily: "inherit",
              }}
            />
          </label>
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
            onClick={handleSubmit}
            disabled={saving}
            style={{
              ...styles.primaryButton,
              opacity: saving ? 0.7 : 1,
            }}
          >
            {saving ? "Saving..." : "Save Changes"}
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
