"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { useParams, useRouter } from "next/navigation";

import { useActiveCompany } from "@/hooks/useActiveCompany";
import { useAuthState } from "@/hooks/useAuthState";
import { canManagePayroll } from "@/lib/security/roles";
import { getMemberWorkSchedule, type MemberWorkScheduleRow } from "@/lib/supabase/memberWorkSchedules";
import { supabase } from "@/lib/supabaseClient";
import { MR_THEME } from "@/lib/theme";
import MemberWorkScheduleCard from "../../components/MemberWorkScheduleCard";
import PayrollPayRateCard from "../../components/PayrollPayRateCard";
import { hasPlanFeature } from "@/lib/features/entitlements";
import {
  buildPayrollV1Row,
  type PayrollShiftInput,
  type PayrollV1Row,
} from "@/lib/payroll/calculations";

type MemberProfileRow = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
};

type PayRateRow = {
  hourly_rate: number | null;
  currency_code: string | null;
  effective_from: string | null;
};

type ShiftRow = PayrollShiftInput & {
  shift_id: string;
  user_id: string;
  note: string | null;
};

function humanRole(role: string | null) {
  if (!role) return "Member";

  return role
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatMoney(value: number | null | undefined, currencyCode?: string | null) {
  if (value === null || value === undefined) return "Not configured";

  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: currencyCode || "CAD",
  }).format(value);
}

function formatHours(value: number | null | undefined) {
  return `${Number(value ?? 0).toFixed(1)} h`;
}

function padDatePart(value: number) {
  return String(value).padStart(2, "0");
}

function toDateInputValue(date: Date) {
  return `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())}`;
}

function getThisWeekRange() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const day = today.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(today);
  monday.setDate(today.getDate() + diffToMonday);

  return {
    startDate: toDateInputValue(monday),
    endDate: toDateInputValue(today),
  };
}

function getRangeBounds(startDate: string, endDate: string) {
  const start = new Date(`${startDate}T00:00:00`);
  const endExclusive = new Date(`${endDate}T00:00:00`);
  endExclusive.setDate(endExclusive.getDate() + 1);

  return {
    start,
    endExclusive,
    startIso: start.toISOString(),
    endIso: endExclusive.toISOString(),
  };
}

function formatShiftDate(value: string | null) {
  if (!value) return "—";

  return new Intl.DateTimeFormat("en-CA", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function formatShiftTime(value: string | null) {
  if (!value) return "—";

  return new Intl.DateTimeFormat("en-CA", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function getShiftDurationHours(
  shift: ShiftRow,
  rangeStart: Date,
  rangeEndExclusive: Date
) {
  if (!shift.check_in_at || !shift.check_out_at) return null;

  const rawStart = new Date(shift.check_in_at).getTime();
  const rawEnd = new Date(shift.check_out_at).getTime();

  if (
    Number.isNaN(rawStart) ||
    Number.isNaN(rawEnd) ||
    rawEnd <= rawStart
  ) {
    return null;
  }

  const rawHours = (rawEnd - rawStart) / 1000 / 60 / 60;
  if (rawHours >= 24) return null;

  const boundedStart = Math.max(rawStart, rangeStart.getTime());
  const boundedEnd = Math.min(rawEnd, rangeEndExclusive.getTime());

  if (boundedEnd <= boundedStart) return 0;

  return Math.round(
    ((boundedEnd - boundedStart) / 1000 / 60 / 60) * 100
  ) / 100;
}

function isLongShift(shift: ShiftRow) {
  if (!shift.check_in_at || !shift.check_out_at) return false;

  const start = new Date(shift.check_in_at).getTime();
  const end = new Date(shift.check_out_at).getTime();

  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return false;
  }

  return (end - start) / 1000 / 60 / 60 >= 24;
}

function formatDate(value: string | null | undefined) {
  if (!value) return null;

  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

function scheduleSummary(schedule: MemberWorkScheduleRow[]) {
  if (schedule.length === 0) return "Missing";

  const workingDays = schedule.filter((day) => day.is_working_day).length;
  if (workingDays === 0) return "No working days";

  return `${workingDays} working day${workingDays === 1 ? "" : "s"}`;
}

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

  return "Unable to load employee payment profile.";
}

export default function PayrollMemberProfilePage() {
  const router = useRouter();
  const params = useParams<{ memberId: string }>();
  const memberId = params.memberId;

  const { user, authLoading } = useAuthState();
  const {
    companyId,
    companyPlan,
    myRole,
    isLoadingCompany,
  } = useActiveCompany();

  const canAccessPayroll =
    canManagePayroll(myRole) &&
    hasPlanFeature(
      companyPlan,
      "payroll"
    );

  const [member, setMember] = useState<MemberProfileRow | null>(null);
  const [payRate, setPayRate] = useState<PayRateRow | null>(null);
  const [schedule, setSchedule] = useState<MemberWorkScheduleRow[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<PayrollV1Row | null>(null);
  const [shiftHistory, setShiftHistory] = useState<ShiftRow[]>([]);
  const [paymentPeriod, setPaymentPeriod] = useState(() => getThisWeekRange());
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);

  const isBooting = authLoading || isLoadingCompany;

  useEffect(() => {
    if (isBooting) return;
    if (!user) {
      router.replace("/auth");
      return;
    }

    if (!canAccessPayroll) {
      router.replace("/my-day");
    }
  }, [canAccessPayroll, isBooting, router, user]);

  const loadMemberPayrollProfile = useCallback(async () => {
    if (!companyId || !memberId || !user || !canAccessPayroll) return;

    setIsLoading(true);
    setErrorMessage(null);
    setWarningMessage(null);

    try {
      const memberRes = await supabase
        .from("company_members")
        .select("user_id, full_name, email, role")
        .eq("company_id", companyId)
        .eq("user_id", memberId)
        .maybeSingle();

      if (memberRes.error) throw memberRes.error;

      const memberRow = memberRes.data as MemberProfileRow | null;
      if (!memberRow) {
        setMember(null);
        setPayRate(null);
        setSchedule([]);
        setErrorMessage("Employee not found in the active company.");
        return;
      }

      setMember({
        ...memberRow,
        email: memberRow.email,
      });

      const warnings: string[] = [];

      if (!memberRow.email) {
        const { data: profileEmailRow, error: profileEmailError } = await supabase
          .from("profiles")
          .select("email")
          .eq("company_id", companyId)
          .eq("user_id", memberId)
          .maybeSingle();

        if (profileEmailError) {
          const message = getErrorMessage(profileEmailError);
          console.warn("[payroll-profile] Could not load fallback profile email:", {
            companyId,
            memberId,
            error: profileEmailError,
          });
          warnings.push(`Profile email could not load: ${message}`);
        } else {
          const profileEmail =
            (profileEmailRow as { email?: string | null } | null)?.email ?? null;

          if (profileEmail) {
            setMember({
              ...memberRow,
              email: profileEmail,
            });
          }
        }
      }

      const payRateRes = await supabase
        .from("member_pay_rates")
        .select("hourly_rate, currency_code, effective_from")
        .eq("company_id", companyId)
        .eq("user_id", memberId)
        .is("effective_to", null)
        .order("effective_from", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (payRateRes.error) {
        const message = getErrorMessage(payRateRes.error);
        console.warn("[payroll-profile] Could not load active pay rate:", {
          companyId,
          memberId,
          error: payRateRes.error,
        });
        warnings.push(`Hourly rate could not load: ${message}`);
        setPayRate(null);
      } else {
        setPayRate((payRateRes.data as PayRateRow | null) ?? null);
      }

      try {
        const scheduleRows = await getMemberWorkSchedule(companyId, memberId);
        setSchedule(scheduleRows);
      } catch (scheduleError) {
        const message = getErrorMessage(scheduleError);
        console.warn("[payroll-profile] Could not load weekly schedule:", {
          companyId,
          memberId,
          error: scheduleError,
        });
        warnings.push(`Weekly schedule could not load: ${message}`);
        setSchedule([]);
      }

      setWarningMessage(warnings.length > 0 ? warnings.join(" ") : null);
    } catch (error) {
      const message = getErrorMessage(error);
      console.error("[payroll-profile] Could not load member profile:", {
        companyId,
        memberId,
        error,
      });
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  }, [canAccessPayroll, companyId, memberId, user]);

  useEffect(() => {
    void loadMemberPayrollProfile();
  }, [loadMemberPayrollProfile]);

  const loadPaymentSummary = useCallback(async () => {
    if (!companyId || !memberId || !member) {
      setPaymentSummary(null);
      return;
    }

    setIsLoadingSummary(true);

    try {
      const { startDate, endDate } = getThisWeekRange();
      const bounds = getRangeBounds(startDate, endDate);
      setPaymentPeriod({ startDate, endDate });

      const { data: shifts, error: shiftsError } = await supabase
        .from("shifts")
        .select("shift_id, user_id, check_in_at, check_out_at, note")
        .eq("company_id", companyId)
        .eq("user_id", memberId)
        .lt("check_in_at", bounds.endIso)
        .or(`check_out_at.is.null,check_out_at.gt.${bounds.startIso}`)
        .order("check_in_at", { ascending: false });

      if (shiftsError) throw shiftsError;

      const shiftRows = (shifts ?? []) as ShiftRow[];
      setShiftHistory(shiftRows);

      setPaymentSummary(
        buildPayrollV1Row({
          user_id: member.user_id,
          full_name: member.full_name,
          role: member.role,
          scheduleRows: schedule.map((row) => ({
            day_of_week: row.day_of_week,
            is_working_day: row.is_working_day,
            start_time: row.start_time,
            end_time: row.end_time,
            unpaid_break_minutes: row.unpaid_break_minutes,
          })),
          shifts: shiftRows.map((shift) => ({
            check_in_at: shift.check_in_at,
            check_out_at: shift.check_out_at,
          })),
          rate: {
            hourly_rate:
              payRate?.hourly_rate != null
                ? Number(payRate.hourly_rate)
                : null,
            currency_code: payRate?.currency_code ?? "CAD",
          },
          startDate,
          endDate,
        })
      );
    } catch (error) {
      console.error("[payroll-profile] Could not load payment summary:", {
        companyId,
        memberId,
        error,
      });
      setPaymentSummary(null);
      setShiftHistory([]);
    } finally {
      setIsLoadingSummary(false);
    }
  }, [companyId, member, memberId, payRate, schedule]);

  useEffect(() => {
    void loadPaymentSummary();
  }, [loadPaymentSummary]);

  const memberName = useMemo(() => {
    if (!member) return "Employee";
    return member.full_name || member.email || "Employee";
  }, [member]);

  if (isBooting || (user && !canAccessPayroll)) {
    return <PageState title="Employee Payment Profile" message="Checking employee payment access..." />;
  }

  if (!companyId) {
    return (
      <PageState
        title="Employee Payment Profile"
        message="No active company selected."
        actionLabel="Back to Employee Payments"
        onAction={() => router.push("/payroll")}
      />
    );
  }

  return (
    <main style={styles.page}>
      <section style={styles.header}>
        <div>
          <p style={styles.eyebrow}>Employee Payments</p>
          <h1 style={styles.title}>Employee Payment Profile</h1>
          <p style={styles.subtitle}>
            {member ? memberName : "Review payment setup for this employee."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => router.push("/payroll")}
          style={styles.secondaryButton}
        >
          Back to Employee Payments
        </button>
      </section>

      {errorMessage ? <div style={styles.alert}>{errorMessage}</div> : null}
      {warningMessage && !errorMessage ? (
        <div style={styles.warning}>{warningMessage}</div>
      ) : null}

      {isLoading ? (
        <section style={styles.card}>
          <p style={styles.muted}>Loading payroll profile...</p>
        </section>
      ) : null}

      {member ? (
        <>
          <section style={styles.memberCard}>
            <div style={styles.avatar}>{memberName.charAt(0).toUpperCase()}</div>
            <div>
              <h2 style={styles.memberName}>{memberName}</h2>
              <p style={styles.muted}>{member.email || "No email on file"}</p>
              <span style={styles.rolePill}>{humanRole(member.role)}</span>
            </div>
          </section>

          <section style={styles.grid}>
            <InfoCard
              label="Hourly Rate"
              value={formatMoney(payRate?.hourly_rate, payRate?.currency_code)}
              detail={
                payRate?.effective_from
                  ? `Effective ${formatDate(payRate.effective_from)}`
                  : "Set the hourly rate used to estimate employee payments."
              }
              status={payRate?.hourly_rate ? "Configured" : "Missing"}
              tone={payRate?.hourly_rate ? "success" : "warning"}
            />
            <InfoCard
              label="Weekly Schedule"
              value={scheduleSummary(schedule)}
              detail={
                schedule.length > 0
                  ? "Used for scheduled hours."
                  : "Set a weekly schedule to calculate scheduled hours."
              }
              status={schedule.length > 0 ? "Configured" : "Missing"}
              tone={schedule.length > 0 ? "success" : "warning"}
            />
            <InfoCard
              label="This Week"
              value={
                isLoadingSummary
                  ? "Loading..."
                  : paymentSummary
                    ? formatMoney(
                        paymentSummary.estimated_pay,
                        paymentSummary.currency_code
                      )
                    : "Unavailable"
              }
              detail={
                paymentSummary
                  ? `${formatHours(paymentSummary.worked_hours)} closed and valid recorded hours.`
                  : "Current employee payment information could not be loaded."
              }
              status={paymentSummary?.status ?? "Checking"}
              tone={
                paymentSummary?.status === "Ready"
                  ? "success"
                  : paymentSummary?.status === "No Activity"
                    ? "neutral"
                    : "warning"
              }
            />
            <InfoCard
              label="Required Action"
              value={
                isLoadingSummary
                  ? "Checking..."
                  : paymentSummary?.flags.length
                    ? paymentSummary.flags.join(", ")
                    : "No action required"
              }
              detail={
                paymentSummary?.flags.includes("Open shift")
                  ? "Payment remains unchanged until the employee checks out."
                  : paymentSummary?.flags.includes("Long shift")
                    ? "Review the time entry before including it in an employee payment."
                    : paymentSummary?.flags.includes("Missing rate")
                      ? "Set an hourly rate before calculating the employee payment."
                      : "No payment exceptions were detected for this week."
              }
              status={
                paymentSummary?.flags.length
                  ? "Needs attention"
                  : "Clear"
              }
              tone={
                paymentSummary?.flags.length
                  ? "warning"
                  : "success"
              }
            />
          </section>

          <PayrollPayRateCard
            companyId={companyId}
            userId={member.user_id}
            activePayRate={payRate}
            onPayRateSaved={setPayRate}
          />

          <MemberWorkScheduleCard
            companyId={companyId}
            userId={member.user_id}
            schedule={schedule}
            onScheduleSaved={setSchedule}
          />

          <PaymentShiftHistoryCard
            loading={isLoadingSummary}
            shifts={shiftHistory}
            hourlyRate={
              payRate?.hourly_rate != null
                ? Number(payRate.hourly_rate)
                : null
            }
            currencyCode={payRate?.currency_code ?? "CAD"}
            startDate={paymentPeriod.startDate}
            endDate={paymentPeriod.endDate}
          />
        </>
      ) : null}
    </main>
  );
}

function InfoCard({
  label,
  value,
  detail,
  status,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  status: string;
  tone: "success" | "warning" | "neutral";
}) {
  const toneStyle =
    tone === "success"
      ? styles.successPill
      : tone === "warning"
        ? styles.warningPill
        : styles.neutralPill;

  return (
    <article style={styles.card}>
      <div style={styles.cardHeader}>
        <p style={styles.cardLabel}>{label}</p>
        <span style={{ ...styles.statusPill, ...toneStyle }}>{status}</span>
      </div>
      <p style={styles.cardValue}>{value}</p>
      <p style={styles.cardDetail}>{detail}</p>
    </article>
  );
}

function PaymentShiftHistoryCard({
  loading,
  shifts,
  hourlyRate,
  currencyCode,
  startDate,
  endDate,
}: {
  loading: boolean;
  shifts: ShiftRow[];
  hourlyRate: number | null;
  currencyCode: string;
  startDate: string;
  endDate: string;
}) {
  const bounds = getRangeBounds(startDate, endDate);

  return (
    <section style={{ ...styles.card, marginTop: 16 }}>
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 16,
          marginBottom: 14,
        }}
      >
        <div>
          <p style={styles.eyebrow}>Recorded Time</p>
          <h2 style={{ margin: "4px 0 0", fontSize: 24 }}>
            Shift History
          </h2>
          <p style={{ ...styles.muted, marginTop: 6 }}>
            Current week: {formatDate(startDate)} – {formatDate(endDate)}
          </p>
        </div>

        <span style={styles.neutralPill}>
          {loading
            ? "Loading..."
            : `${shifts.length} shift${shifts.length === 1 ? "" : "s"}`}
        </span>
      </div>

      {loading ? (
        <p style={styles.muted}>Loading shift history...</p>
      ) : shifts.length === 0 ? (
        <p style={styles.muted}>
          No recorded shifts were found for this week.
        </p>
      ) : (
        <div
          style={{
            overflowX: "auto",
            border: `1px solid ${MR_THEME.colors.border}`,
            borderRadius: MR_THEME.radius.control,
          }}
        >
          <table
            style={{
              width: "100%",
              minWidth: 820,
              borderCollapse: "collapse",
            }}
          >
            <thead>
              <tr style={{ background: MR_THEME.colors.cardBgSoft }}>
                {[
                  "Date",
                  "Check-in",
                  "Check-out",
                  "Valid hours",
                  "Rate",
                  "Estimated payment",
                  "Status",
                ].map((label) => (
                  <th
                    key={label}
                    style={{
                      padding: "11px 12px",
                      borderBottom: `1px solid ${MR_THEME.colors.border}`,
                      color: MR_THEME.colors.textMuted,
                      fontSize: 12,
                      textAlign: "left",
                      textTransform: "uppercase",
                    }}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {shifts.map((shift) => {
                const open = !shift.check_out_at;
                const long = isLongShift(shift);
                const validHours = getShiftDurationHours(
                  shift,
                  bounds.start,
                  bounds.endExclusive
                );

                const estimatedPayment =
                  validHours != null && hourlyRate != null
                    ? validHours * hourlyRate
                    : null;

                const status = open
                  ? "Open shift"
                  : long
                    ? "Review required"
                    : validHours == null
                      ? "Invalid time"
                      : "Closed";

                const paymentValue = open
                  ? "Pending checkout"
                  : long
                    ? "Excluded"
                    : hourlyRate == null
                      ? "Rate not set"
                      : estimatedPayment != null
                        ? formatMoney(estimatedPayment, currencyCode)
                        : "Unavailable";

                return (
                  <tr key={shift.shift_id}>
                    <td style={historyCellStyle}>
                      <strong>{formatShiftDate(shift.check_in_at)}</strong>
                    </td>
                    <td style={historyCellStyle}>
                      {formatShiftTime(shift.check_in_at)}
                    </td>
                    <td style={historyCellStyle}>
                      {open
                        ? "Running"
                        : formatShiftTime(shift.check_out_at)}
                    </td>
                    <td style={historyCellStyle}>
                      {open
                        ? "Pending"
                        : long
                          ? "Excluded"
                          : validHours != null
                            ? formatHours(validHours)
                            : "—"}
                    </td>
                    <td style={historyCellStyle}>
                      {hourlyRate != null
                        ? formatMoney(hourlyRate, currencyCode)
                        : "Rate not set"}
                    </td>
                    <td style={{ ...historyCellStyle, fontWeight: 800 }}>
                      {paymentValue}
                    </td>
                    <td style={historyCellStyle}>
                      <span
                        style={{
                          ...styles.statusPill,
                          ...(open || long
                            ? styles.warningPill
                            : styles.successPill),
                        }}
                      >
                        {status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const historyCellStyle: CSSProperties = {
  padding: "12px",
  borderBottom: `1px solid ${MR_THEME.colors.border}`,
  color: MR_THEME.colors.textPrimary,
  fontSize: 14,
  whiteSpace: "nowrap",
};

function PageState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <main style={styles.page}>
      <section style={styles.card}>
        <p style={styles.eyebrow}>Employee Payments</p>
        <h1 style={styles.title}>{title}</h1>
        <p style={styles.muted}>{message}</p>
        {actionLabel && onAction ? (
          <button type="button" onClick={onAction} style={styles.secondaryButton}>
            {actionLabel}
          </button>
        ) : null}
      </section>
    </main>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    width: "100%",
    maxWidth: 1180,
    margin: "0 auto",
    padding: "24px",
    color: MR_THEME.colors.textPrimary,
  },
  header: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 16,
    padding: "20px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: MR_THEME.colors.cardBg,
    boxShadow: MR_THEME.shadows.cardSoft,
  },
  eyebrow: {
    margin: 0,
    color: MR_THEME.colors.primary,
    fontSize: 13,
    fontWeight: 800,
    letterSpacing: 0,
    textTransform: "uppercase",
  },
  title: {
    margin: "6px 0 0",
    fontSize: 34,
    lineHeight: 1.1,
    fontWeight: 800,
  },
  subtitle: {
    margin: "8px 0 0",
    color: MR_THEME.colors.textSecondary,
    fontSize: 16,
    lineHeight: 1.4,
  },
  secondaryButton: {
    minHeight: 42,
    padding: "0 18px",
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textPrimary,
    fontSize: 15,
    fontWeight: 800,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  alert: {
    marginBottom: 16,
    padding: "14px 16px",
    border: `1px solid ${MR_THEME.colors.warning}`,
    borderRadius: MR_THEME.radius.control,
    background: "#fff8e6",
    color: "#92400e",
    fontSize: 15,
    fontWeight: 700,
  },
  warning: {
    marginBottom: 16,
    padding: "14px 16px",
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBgSoft,
    color: MR_THEME.colors.textSecondary,
    fontSize: 14,
    fontWeight: 700,
  },
  memberCard: {
    display: "flex",
    alignItems: "center",
    gap: 16,
    marginBottom: 16,
    padding: "18px 20px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: MR_THEME.colors.cardBg,
    boxShadow: MR_THEME.shadows.cardSoft,
  },
  avatar: {
    width: 58,
    height: 58,
    display: "grid",
    placeItems: "center",
    borderRadius: 18,
    background: MR_THEME.colors.primarySoft,
    color: MR_THEME.colors.primary,
    fontSize: 26,
    fontWeight: 900,
  },
  memberName: {
    margin: 0,
    fontSize: 24,
    lineHeight: 1.2,
    fontWeight: 850,
  },
  rolePill: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: 28,
    marginTop: 10,
    padding: "0 12px",
    borderRadius: 999,
    background: MR_THEME.colors.cardBgSoft,
    color: MR_THEME.colors.textSecondary,
    fontSize: 13,
    fontWeight: 800,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 14,
  },
  card: {
    padding: "18px 20px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: MR_THEME.colors.cardBg,
    boxShadow: MR_THEME.shadows.cardSoft,
  },
  cardHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 14,
  },
  cardLabel: {
    margin: 0,
    color: MR_THEME.colors.textMuted,
    fontSize: 12,
    fontWeight: 850,
    letterSpacing: 0,
    textTransform: "uppercase",
  },
  cardValue: {
    margin: 0,
    fontSize: 24,
    lineHeight: 1.2,
    fontWeight: 850,
  },
  cardDetail: {
    margin: "8px 0 0",
    color: MR_THEME.colors.textSecondary,
    fontSize: 14,
    lineHeight: 1.4,
  },
  muted: {
    margin: 0,
    color: MR_THEME.colors.textSecondary,
    fontSize: 15,
    lineHeight: 1.45,
  },
  statusPill: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: 24,
    padding: "0 10px",
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 850,
    whiteSpace: "nowrap",
  },
  successPill: {
    background: "#e7f7ee",
    color: MR_THEME.colors.success,
  },
  warningPill: {
    background: "#fff4db",
    color: MR_THEME.colors.warning,
  },
  neutralPill: {
    background: MR_THEME.colors.cardBgSoft,
    color: MR_THEME.colors.textSecondary,
  },
};
