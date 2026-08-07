"use client";

import { useEffect, useState, type CSSProperties } from "react";

import type { WorkTimeMode } from "@/lib/payroll/calculations";
import { supabase } from "@/lib/supabaseClient";
import { MR_THEME } from "@/lib/theme";

export type { WorkTimeMode };

type MemberWorkTimeModeCardProps = {
  companyId: string;
  userId: string;
  workTimeMode: WorkTimeMode;
  hasSavedSchedule: boolean;
  onWorkTimeModeSaved: (workTimeMode: WorkTimeMode) => void;
  onConfigureSchedule: () => void;
};

function getErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;

  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  if (typeof error === "string") return error;

  return "Could not save the work time mode.";
}

export default function MemberWorkTimeModeCard({
  companyId,
  userId,
  workTimeMode,
  hasSavedSchedule,
  onWorkTimeModeSaved,
  onConfigureSchedule,
}: MemberWorkTimeModeCardProps) {
  const [selectedMode, setSelectedMode] =
    useState<WorkTimeMode>(workTimeMode);
  const [saving, setSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    setSelectedMode(workTimeMode);
  }, [workTimeMode]);

  async function saveWorkTimeMode() {
    setSuccessMessage("");
    setErrorMessage("");
    setSaving(true);

    try {
      const { data, error } = await supabase
        .from("company_members")
        .update({
          work_time_mode: selectedMode,
        })
        .eq("company_id", companyId)
        .eq("user_id", userId)
        .select("work_time_mode")
        .maybeSingle();

      if (error) throw error;

      const savedMode =
        (data?.work_time_mode as WorkTimeMode | null) ?? selectedMode;

      onWorkTimeModeSaved(savedMode);
      setSuccessMessage("Work time mode saved.");
    } catch (error) {
      const message = getErrorMessage(error);

      console.warn("[employee-payments] Could not save work time mode:", {
        companyId,
        userId,
        selectedMode,
        error,
      });

      setErrorMessage(message);
    } finally {
      setSaving(false);
    }
  }

  const hasChanges = selectedMode !== workTimeMode;

  return (
    <section style={styles.card}>
      <div style={styles.header}>
        <div>
          <p style={styles.eyebrow}>Time Calculation</p>
          <h2 style={styles.title}>Work Time Mode</h2>
          <p style={styles.subtitle}>
            Choose how recorded shifts become payable employee time.
          </p>
        </div>

        <span style={styles.modePill}>
          {workTimeMode === "scheduled"
            ? "Scheduled"
            : "Flexible hourly"}
        </span>
      </div>

      {errorMessage ? <div style={styles.error}>{errorMessage}</div> : null}
      {successMessage ? (
        <div style={styles.success}>{successMessage}</div>
      ) : null}

      {workTimeMode === "scheduled" && !hasSavedSchedule ? (
        <div style={styles.scheduleNotice}>
          <div>
            <strong style={styles.scheduleNoticeTitle}>
              Weekly schedule required
            </strong>
            <p style={styles.scheduleNoticeText}>
              This employee is set to Scheduled, but their weekly schedule has
              not been saved yet.
            </p>
          </div>

          <button
            type="button"
            onClick={onConfigureSchedule}
            style={styles.configureScheduleButton}
          >
            Configure Schedule
          </button>
        </div>
      ) : null}

      <div style={styles.options}>
        <label
          style={{
            ...styles.option,
            ...(selectedMode === "scheduled"
              ? styles.selectedOption
              : {}),
          }}
        >
          <input
            type="radio"
            name={`work-time-mode-${userId}`}
            value="scheduled"
            checked={selectedMode === "scheduled"}
            onChange={() => {
              setSelectedMode("scheduled");
              setSuccessMessage("");
              setErrorMessage("");
            }}
            disabled={saving}
          />

          <span>
            <strong style={styles.optionTitle}>Scheduled</strong>
            <span style={styles.optionText}>
              The assigned schedule separates recorded time within the
              schedule from additional time outside the schedule.
            </span>
          </span>
        </label>

        <label
          style={{
            ...styles.option,
            ...(selectedMode === "flexible_hourly"
              ? styles.selectedOption
              : {}),
          }}
        >
          <input
            type="radio"
            name={`work-time-mode-${userId}`}
            value="flexible_hourly"
            checked={selectedMode === "flexible_hourly"}
            onChange={() => {
              setSelectedMode("flexible_hourly");
              setSuccessMessage("");
              setErrorMessage("");
            }}
            disabled={saving}
          />

          <span>
            <strong style={styles.optionTitle}>Flexible hourly</strong>
            <span style={styles.optionText}>
              No weekly schedule is required. Payable time is based on closed
              check-in and check-out records.
            </span>
          </span>
        </label>
      </div>

      <div style={styles.footer}>
        <p style={styles.helperText}>
          Changing this setting does not modify existing shift timestamps or
          approved payment records.
        </p>

        <button
          type="button"
          onClick={saveWorkTimeMode}
          disabled={saving || !hasChanges}
          style={{
            ...styles.primaryButton,
            ...(saving || !hasChanges ? styles.disabledButton : {}),
          }}
        >
          {saving ? "Saving..." : "Save Work Time Mode"}
        </button>
      </div>
    </section>
  );
}

const styles: Record<string, CSSProperties> = {
  card: {
    boxSizing: "border-box",
    padding: "18px 20px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: MR_THEME.colors.cardBg,
    boxShadow: MR_THEME.shadows.cardSoft,
    display: "grid",
    gap: 16,
  },
  scheduleNotice: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    padding: "14px 16px",
    borderRadius: MR_THEME.radius.control,
    border: "1px solid #f5d08a",
    background: "#fff8e8",
    flexWrap: "wrap",
  },
  scheduleNoticeTitle: {
    display: "block",
    color: "#92400e",
    fontSize: 14,
    fontWeight: 850,
  },
  scheduleNoticeText: {
    margin: "4px 0 0",
    color: "#92400e",
    fontSize: 13,
    lineHeight: 1.5,
  },
  configureScheduleButton: {
    minHeight: 38,
    padding: "0 14px",
    borderRadius: MR_THEME.radius.control,
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textPrimary,
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 800,
    whiteSpace: "nowrap",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 16,
    flexWrap: "wrap",
  },
  eyebrow: {
    margin: 0,
    color: MR_THEME.colors.textMuted,
    fontSize: 12,
    fontWeight: 800,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
  },
  title: {
    margin: "4px 0 0",
    color: MR_THEME.colors.textPrimary,
    fontSize: 24,
  },
  subtitle: {
    margin: "8px 0 0",
    color: MR_THEME.colors.textMuted,
    lineHeight: 1.5,
  },
  modePill: {
    borderRadius: 999,
    padding: "7px 11px",
    background: MR_THEME.colors.primarySoft,
    color: MR_THEME.colors.textPrimary,
    fontSize: 12,
    fontWeight: 800,
  },
  options: {
    display: "grid",
    gridTemplateColumns: "1fr",
    gap: 10,
  },
  option: {
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: 14,
    padding: 16,
    display: "flex",
    alignItems: "flex-start",
    gap: 12,
    cursor: "pointer",
    background: "#ffffff",
  },
  selectedOption: {
    border: `1px solid ${MR_THEME.colors.primary}`,
    background: MR_THEME.colors.primarySoft,
  },
  optionTitle: {
    display: "block",
    color: MR_THEME.colors.textPrimary,
    marginBottom: 6,
  },
  optionText: {
    display: "block",
    color: MR_THEME.colors.textMuted,
    fontSize: 14,
    lineHeight: 1.5,
  },
  footer: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 16,
    flexWrap: "wrap",
  },
  helperText: {
    margin: 0,
    color: MR_THEME.colors.textMuted,
    fontSize: 13,
    lineHeight: 1.5,
    maxWidth: 680,
  },
  primaryButton: {
    border: 0,
    borderRadius: 10,
    padding: "10px 16px",
    background: MR_THEME.colors.primary,
    color: "#ffffff",
    fontWeight: 800,
    cursor: "pointer",
  },
  disabledButton: {
    cursor: "not-allowed",
    opacity: 0.55,
  },
  error: {
    borderRadius: 12,
    padding: 12,
    background: "#fff1f2",
    color: "#9f1239",
    fontSize: 14,
  },
  success: {
    borderRadius: 12,
    padding: 12,
    background: "#ecfdf5",
    color: "#166534",
    fontSize: 14,
  },
};
