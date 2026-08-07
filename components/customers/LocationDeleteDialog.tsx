"use client";

import type { CSSProperties } from "react";
import { MR_THEME } from "@/lib/theme";

type LocationDeleteDialogProps = {
  label: string | null;
  address: string | null;
  deleting?: boolean;
  errorMessage?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function LocationDeleteDialog({
  label,
  address,
  deleting = false,
  errorMessage = "",
  onConfirm,
  onCancel,
}: LocationDeleteDialogProps) {
  return (
    <div style={styles.overlay} role="presentation">
      <div
        style={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-location-title"
      >
        <div style={styles.header}>
          <div>
            <p style={styles.eyebrow}>Customer Location</p>
            <h2 id="delete-location-title" style={styles.title}>
              Delete Location?
            </h2>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            aria-label="Close"
            style={styles.closeButton}
          >
            ×
          </button>
        </div>

        <p style={styles.description}>
          This location will be permanently removed from this customer.
        </p>

        <div style={styles.locationCard}>
          <div style={styles.locationLabel}>
            {label || "Location"}
          </div>
          <div style={styles.locationAddress}>
            {address || "No address"}
          </div>
        </div>

        <div style={styles.warning}>
          This action cannot be undone.
        </div>

        {errorMessage ? (
          <div style={styles.error}>
            {errorMessage}
          </div>
        ) : null}

        <div style={styles.footer}>
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            style={styles.secondaryButton}
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            style={{
              ...styles.deleteButton,
              opacity: deleting ? 0.7 : 1,
            }}
          >
            {deleting ? "Deleting..." : "Delete Location"}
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
    maxWidth: 520,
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
    color: "#b91c1c",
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
  description: {
    margin: "16px 0 0",
    color: MR_THEME.colors.textSecondary,
    fontSize: 14,
    lineHeight: 1.55,
  },
  locationCard: {
    marginTop: 18,
    padding: 14,
    borderRadius: MR_THEME.radius.control,
    border: `1px solid ${MR_THEME.colors.border}`,
    background: MR_THEME.colors.cardBgSoft,
  },
  locationLabel: {
    color: MR_THEME.colors.textPrimary,
    fontWeight: 900,
    fontSize: 15,
  },
  locationAddress: {
    marginTop: 5,
    color: MR_THEME.colors.textSecondary,
    lineHeight: 1.5,
    wordBreak: "break-word",
  },
  warning: {
    marginTop: 14,
    padding: "10px 12px",
    borderRadius: MR_THEME.radius.control,
    border: "1px solid #fecaca",
    background: "#fff7f7",
    color: "#991b1b",
    fontSize: 13,
    fontWeight: 800,
  },
  error: {
    marginTop: 12,
    padding: "10px 12px",
    borderRadius: MR_THEME.radius.control,
    border: "1px solid #fecaca",
    background: "#fef2f2",
    color: "#991b1b",
    fontSize: 13,
    fontWeight: 700,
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
  deleteButton: {
    minHeight: 42,
    padding: "0 18px",
    borderRadius: MR_THEME.radius.control,
    border: "1px solid #dc2626",
    background: "#dc2626",
    color: "#ffffff",
    cursor: "pointer",
    fontWeight: 850,
  },
};
