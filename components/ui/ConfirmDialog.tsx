"use client";

import type { CSSProperties } from "react";
import { MR_THEME } from "@/lib/theme";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "danger";
  busy?: boolean;
  showIrreversibleWarning?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  busy = false,
  showIrreversibleWarning = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  const destructive = variant === "danger";

  return (
    <div style={styles.overlay} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        style={styles.modal}
      >
        <div style={styles.header}>
          <div>
            <p
              style={{
                ...styles.eyebrow,
                color: destructive
                  ? MR_THEME.colors.danger
                  : MR_THEME.colors.primary,
              }}
            >
              Confirmation
            </p>

            <h2 id="confirm-dialog-title" style={styles.title}>
              {title}
            </h2>
          </div>

          <button
            type="button"
            aria-label="Close"
            onClick={onCancel}
            disabled={busy}
            style={styles.closeButton}
          >
            ×
          </button>
        </div>

        <p style={styles.message}>{message}</p>

        {destructive && showIrreversibleWarning ? (
          <div style={styles.warning}>
            This action cannot be undone.
          </div>
        ) : null}

        <div style={styles.footer}>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            style={styles.secondaryButton}
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            style={{
              ...styles.primaryButton,
              ...(destructive ? styles.dangerButton : {}),
              opacity: busy ? 0.7 : 1,
            }}
          >
            {busy ? "Working..." : confirmLabel}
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
    zIndex: 1100,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    background: "rgba(15, 23, 42, 0.42)",
  },
  modal: {
    width: "100%",
    maxWidth: 520,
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
    fontSize: 12,
    fontWeight: 850,
    textTransform: "uppercase",
  },
  title: {
    margin: "4px 0 0",
    color: MR_THEME.colors.textPrimary,
    fontSize: 25,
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
  message: {
    margin: "18px 0 0",
    color: MR_THEME.colors.textSecondary,
    lineHeight: 1.6,
    fontSize: 14,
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
  footer: {
    display: "flex",
    flexWrap: "wrap",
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
  dangerButton: {
    border: "1px solid #dc2626",
    background: "#dc2626",
  },
};
