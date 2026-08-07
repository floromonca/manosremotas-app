"use client";

import { useState, type CSSProperties } from "react";

import { supabase } from "@/lib/supabaseClient";
import { MR_THEME } from "@/lib/theme";

export type LocationType =
  | "apartment"
  | "house"
  | "factory"
  | "commercial"
  | "office"
  | "warehouse"
  | "other";

export type CreatedLocation = {
  location_id: string;
  customer_id: string | null;
  location_type: LocationType;
  label: string | null;
  address: string;
};

type LocationCreateFormProps = {
  companyId: string;
  customerId: string;
  customerName?: string;
  existingLocations?: Array<{
    location_id: string;
    address: string | null;
  }>;
  onCreated: (location: CreatedLocation) => void;
  onCancel: () => void;
};

export default function LocationCreateForm({
  companyId,
  customerId,
  customerName,
  existingLocations = [],
  onCreated,
  onCancel,
}: LocationCreateFormProps) {
  const [locationType, setLocationType] = useState<LocationType>("other");
  const [label, setLabel] = useState("");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSave() {
    const cleanAddress = address.trim();
    const cleanLabel = label.trim();

    setErrorMessage("");

    if (!cleanAddress) {
      setErrorMessage("Location address is required.");
      return;
    }

    const normalizedAddress = cleanAddress.toLowerCase();

    const existingLocation = existingLocations.find(
      (location) =>
        (location.address || "").trim().toLowerCase() === normalizedAddress,
    );

    if (existingLocation) {
      setErrorMessage(
        "A location with this exact address already exists for this customer.",
      );
      return;
    }

    setSaving(true);

    try {
      const { data, error } = await supabase
        .from("locations")
        .insert({
          company_id: companyId,
          customer_id: customerId,
          location_type: locationType,
          label: cleanLabel || null,
          address: cleanAddress,
        })
        .select(
          "location_id, customer_id, location_type, label, address",
        )
        .single();

      if (error) throw error;

      onCreated(data as CreatedLocation);
    } catch (error: any) {
      console.error("Error creating location:", error);
      setErrorMessage(error?.message || "Could not create location.");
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
        aria-labelledby="create-location-title"
      >
        <div style={styles.header}>
          <div>
            <p style={styles.eyebrow}>Customer Location</p>
            <h2 id="create-location-title" style={styles.title}>
              Add Location
            </h2>
            <p style={styles.subtitle}>
              Add a service location
              {customerName ? ` for ${customerName}` : " for this customer"}.
              A customer can have multiple locations.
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
            <span style={styles.label}>Location type</span>
            <select
              value={locationType}
              onChange={(event) =>
                setLocationType(event.target.value as LocationType)
              }
              disabled={saving}
              style={styles.input}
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

          <label style={styles.field}>
            <span style={styles.label}>Label</span>
            <input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="Optional, for example Main Office or Plant 1"
              disabled={saving}
              style={styles.input}
            />
          </label>

          <label style={styles.field}>
            <span style={styles.label}>Address *</span>
            <input
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="Street address, city, province, postal code"
              disabled={saving}
              autoFocus
              style={styles.input}
            />
          </label>

          <div style={styles.note}>
            <strong>This location belongs to this customer.</strong>
            <span>
              You can add additional locations later without changing the
              customer record.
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
            {saving ? "Saving..." : "Save Location"}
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
    maxWidth: 580,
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
  note: {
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
