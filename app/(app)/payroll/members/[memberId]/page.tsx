"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import {
  useParams,
  useRouter,
  useSearchParams,
} from "next/navigation";

import { useActiveCompany } from "@/hooks/useActiveCompany";
import { useAuthState } from "@/hooks/useAuthState";
import {
  formatInCompanyTimeZone,
  getCompanyDateRangeBounds,
} from "@/lib/companyTime";
import { canManagePayroll } from "@/lib/security/roles";
import { getMemberWorkSchedule, type MemberWorkScheduleRow } from "@/lib/supabase/memberWorkSchedules";
import { supabase } from "@/lib/supabaseClient";
import { MR_THEME } from "@/lib/theme";
import MemberWorkScheduleCard from "../../components/MemberWorkScheduleCard";
import MemberWorkTimeModeCard from "../../components/MemberWorkTimeModeCard";
import PayrollPayRateCard from "../../components/PayrollPayRateCard";
import { hasPlanFeature } from "@/lib/features/entitlements";
import {
  buildPayrollV1Row,
  calculateScheduledShiftBreakdown,
  canApproveRecordedShiftDirectly,
  type PayrollScheduleInput,
  type PayrollShiftInput,
  type PayrollV1Row,
  type WorkTimeMode,
} from "@/lib/payroll/calculations";

type ProfileTab =
  | "review_hours"
  | "payments"
  | "employee_setup";

type MemberProfileRow = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  work_time_mode: WorkTimeMode;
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

type PaymentPeriodBalanceRow = {
  payment_period_id: string;
  period_start: string;
  period_end: string;
  approved_hours: number;
  hourly_rate: number;
  currency_code: string;
  approved_amount: number;
  approval_status: "draft" | "approved";
  approved_at: string | null;
  amount_paid: number;
  balance_due: number;
  payment_status: "draft" | "approved" | "partially_paid" | "paid";
};

type PaymentRangeBalanceRow = {
  period_start: string;
  period_end: string;
  approved_batch_count: number;
  draft_batch_count: number;
  approved_hours: number;
  approved_amount: number;
  amount_paid: number;
  balance_due: number;
  payment_status: "draft" | "approved" | "partially_paid" | "paid";
};

type ApprovedShiftSnapshot = {
  shift_id: string;
  hourly_rate: number;
  currency_code: string;
  approved_amount: number;
};

type EmployeePaymentApprovalShiftRow = {
  payment_period_shift_id: string;
  payment_period_id: string;
  shift_id: string;
  original_check_in_at: string;
  original_check_out_at: string;
  original_hours: number;
  approved_check_in_at: string;
  approved_check_out_at: string;
  approved_hours: number;
  hourly_rate: number;
  currency_code: string;
  approved_amount: number;
  approval_mode: "recorded_time" | "adjusted_time";
  adjustment_reason: string | null;
  approved_by: string;
  approved_at: string;
  approved_by_name: string;
};

type EmployeePaymentTransactionRow = {
  payment_transaction_id: string;
  amount: number;
  currency_code: string;
  payment_date: string;
  payment_method:
    | "cash"
    | "e_transfer"
    | "cheque"
    | "bank_transfer"
    | "other";
  reference: string | null;
  notes: string | null;
  recorded_by: string | null;
  created_at: string;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
  recorded_by_name: string;
  voided_by_name: string | null;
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

function formatPaymentMethod(
  value: EmployeePaymentTransactionRow["payment_method"]
) {
  const labels: Record<
    EmployeePaymentTransactionRow["payment_method"],
    string
  > = {
    cash: "Cash",
    e_transfer: "E-transfer",
    cheque: "Cheque",
    bank_transfer: "Bank transfer",
    other: "Other",
  };

  return labels[value];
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

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  return {
    startDate: toDateInputValue(monday),
    endDate: toDateInputValue(sunday),
  };
}

function getProfilePeriodPreset(
  preset: "this_week" | "last_week" | "this_month"
) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (preset === "this_month") {
    const monthStart = new Date(
      today.getFullYear(),
      today.getMonth(),
      1
    );

    return {
      startDate: toDateInputValue(monthStart),
      endDate: toDateInputValue(today),
    };
  }

  const currentWeek = getThisWeekRange();

  if (preset === "this_week") {
    return currentWeek;
  }

  const lastWeekStart = new Date(
    `${currentWeek.startDate}T00:00:00`
  );
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);

  const lastWeekEnd = new Date(lastWeekStart);
  lastWeekEnd.setDate(lastWeekStart.getDate() + 6);

  return {
    startDate: toDateInputValue(lastWeekStart),
    endDate: toDateInputValue(lastWeekEnd),
  };
}

function getRequestedPaymentRange(
  startDate: string | null,
  endDate: string | null
) {
  const fallbackRange = getThisWeekRange();
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;

  if (
    !startDate ||
    !endDate ||
    !datePattern.test(startDate) ||
    !datePattern.test(endDate)
  ) {
    return fallbackRange;
  }

  const startTime = new Date(`${startDate}T00:00:00`).getTime();
  const endTime = new Date(`${endDate}T00:00:00`).getTime();

  if (
    Number.isNaN(startTime) ||
    Number.isNaN(endTime) ||
    endTime < startTime
  ) {
    return fallbackRange;
  }

  return {
    startDate,
    endDate,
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

function toDateTimeLocalInputValue(value: string) {
  const date = new Date(value);

  return [
    date.getFullYear(),
    "-",
    padDatePart(date.getMonth() + 1),
    "-",
    padDatePart(date.getDate()),
    "T",
    padDatePart(date.getHours()),
    ":",
    padDatePart(date.getMinutes()),
  ].join("");
}

function formatShiftDate(
  value: string | null,
  companyTimezone: string
) {
  if (!value) return "—";

  return formatInCompanyTimeZone(
    value,
    companyTimezone,
    "MMM d, yyyy"
  );
}

function formatShiftTime(
  value: string | null,
  companyTimezone: string
) {
  if (!value) return "—";

  return formatInCompanyTimeZone(
    value,
    companyTimezone,
    "h:mm a"
  );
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
  const searchParams = useSearchParams();
  const params = useParams<{ memberId: string }>();
  const memberId = params.memberId;

  const requestedPaymentPeriod = useMemo(
    () =>
      getRequestedPaymentRange(
        searchParams.get("start"),
        searchParams.get("end")
      ),
    [searchParams]
  );

  const payrollReturnPath = useMemo(() => {
    const query = new URLSearchParams({
      start: requestedPaymentPeriod.startDate,
      end: requestedPaymentPeriod.endDate,
    });

    return `/payroll?${query.toString()}`;
  }, [
    requestedPaymentPeriod.endDate,
    requestedPaymentPeriod.startDate,
  ]);

  const { user, authLoading } = useAuthState();
  const {
    companyId,
    companyPlan,
    companyTimezone,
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
  const [effectivePayRate, setEffectivePayRate] =
    useState<PayRateRow | null>(null);
  const [schedule, setSchedule] = useState<MemberWorkScheduleRow[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<PayrollV1Row | null>(null);
  const [paymentApproval, setPaymentApproval] =
    useState<PaymentPeriodBalanceRow | null>(null);
  const [paymentApprovals, setPaymentApprovals] = useState<
    PaymentPeriodBalanceRow[]
  >([]);
  const [
    selectedPaymentPeriodId,
    setSelectedPaymentPeriodId,
  ] = useState<string | null>(null);
  const [paymentRangeBalance, setPaymentRangeBalance] =
    useState<PaymentRangeBalanceRow | null>(null);
  const [paymentTransactions, setPaymentTransactions] = useState<
    EmployeePaymentTransactionRow[]
  >([]);
  const [paymentApprovalShifts, setPaymentApprovalShifts] = useState<
    EmployeePaymentApprovalShiftRow[]
  >([]);
  const [shiftHistory, setShiftHistory] = useState<ShiftRow[]>([]);
  const [approvedShiftIds, setApprovedShiftIds] = useState<Set<string>>(
    () => new Set()
  );
  const [approvedShiftSnapshots, setApprovedShiftSnapshots] = useState<
    Map<string, ApprovedShiftSnapshot>
  >(() => new Map());
  const [paymentPeriod, setPaymentPeriod] = useState(
    requestedPaymentPeriod
  );
  const [periodStartInput, setPeriodStartInput] = useState(
    requestedPaymentPeriod.startDate
  );
  const [periodEndInput, setPeriodEndInput] = useState(
    requestedPaymentPeriod.endDate
  );
  const [periodInputError, setPeriodInputError] =
    useState<string | null>(null);
  const [activeProfileTab, setActiveProfileTab] =
    useState<ProfileTab>("review_hours");
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [isSavingApproval, setIsSavingApproval] = useState(false);
  const [approvalMessage, setApprovalMessage] = useState<string | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);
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
        .select("user_id, full_name, email, role, work_time_mode")
        .eq("company_id", companyId)
        .eq("user_id", memberId)
        .maybeSingle();

      if (memberRes.error) throw memberRes.error;

      const memberRow = memberRes.data as MemberProfileRow | null;
      if (!memberRow) {
        setMember(null);
        setPayRate(null);
        setEffectivePayRate(null);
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

      if (!companyTimezone) {
        throw new Error(
          "Configure the company timezone before loading employee pay rates."
        );
      }

      const companyToday = formatInCompanyTimeZone(
        new Date(),
        companyTimezone,
        "yyyy-MM-dd"
      );

      const [latestPayRateRes, effectivePayRateRes] = await Promise.all([
        supabase
          .from("member_pay_rates")
          .select("hourly_rate, currency_code, effective_from")
          .eq("company_id", companyId)
          .eq("user_id", memberId)
          .is("effective_to", null)
          .order("effective_from", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("member_pay_rates")
          .select("hourly_rate, currency_code, effective_from")
          .eq("company_id", companyId)
          .eq("user_id", memberId)
          .lte("effective_from", companyToday)
          .or(
            `effective_to.is.null,effective_to.gte.${companyToday}`
          )
          .order("effective_from", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (latestPayRateRes.error) {
        const message = getErrorMessage(latestPayRateRes.error);
        console.warn(
          "[payroll-profile] Could not load latest configured pay rate:",
          {
            companyId,
            memberId,
            error: latestPayRateRes.error,
          }
        );
        warnings.push(`Hourly rate could not load: ${message}`);
        setPayRate(null);
      } else {
        setPayRate(
          (latestPayRateRes.data as PayRateRow | null) ?? null
        );
      }

      if (effectivePayRateRes.error) {
        const message = getErrorMessage(effectivePayRateRes.error);
        console.warn(
          "[payroll-profile] Could not load effective pay rate:",
          {
            companyId,
            memberId,
            companyToday,
            error: effectivePayRateRes.error,
          }
        );
        warnings.push(`Effective hourly rate could not load: ${message}`);
        setEffectivePayRate(null);
      } else {
        setEffectivePayRate(
          (effectivePayRateRes.data as PayRateRow | null) ?? null
        );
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
  }, [
    canAccessPayroll,
    companyId,
    companyTimezone,
    memberId,
    user,
  ]);

  useEffect(() => {
    void loadMemberPayrollProfile();
  }, [loadMemberPayrollProfile]);

  useEffect(() => {
    setPeriodStartInput(requestedPaymentPeriod.startDate);
    setPeriodEndInput(requestedPaymentPeriod.endDate);
    setPeriodInputError(null);
  }, [
    requestedPaymentPeriod.endDate,
    requestedPaymentPeriod.startDate,
  ]);

  const loadPaymentSummary = useCallback(async () => {
    if (!companyId || !memberId || !member) {
      setPaymentSummary(null);
      return;
    }

    setIsLoadingSummary(true);

    try {
      const {
        startDate,
        endDate,
      } = requestedPaymentPeriod;
      if (!companyTimezone) {
        throw new Error(
          "Configure the company timezone before reviewing employee payments."
        );
      }

      const bounds = getCompanyDateRangeBounds(
        startDate,
        endDate,
        companyTimezone
      );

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

      const shiftIds = shiftRows.map((shift) => shift.shift_id);

      if (shiftIds.length === 0) {
        setApprovedShiftIds(new Set());
        setApprovedShiftSnapshots(new Map());
      } else {
        const {
          data: approvedShiftData,
          error: approvedShiftLoadError,
        } = await supabase
          .from("employee_payment_period_shifts")
          .select(
            "shift_id, hourly_rate, currency_code, approved_amount"
          )
          .eq("company_id", companyId)
          .eq("employee_user_id", memberId)
          .in("shift_id", shiftIds);

        if (approvedShiftLoadError) throw approvedShiftLoadError;

        const approvedSnapshots =
          (approvedShiftData ?? []) as ApprovedShiftSnapshot[];

        setApprovedShiftIds(
          new Set(
            approvedSnapshots.map((item) => item.shift_id)
          )
        );

        setApprovedShiftSnapshots(
          new Map(
            approvedSnapshots.map((item) => [
              item.shift_id,
              {
                ...item,
                hourly_rate: Number(item.hourly_rate),
                approved_amount: Number(item.approved_amount),
              },
            ])
          )
        );
      }

      const nextSummary = buildPayrollV1Row({
        user_id: member.user_id,
        full_name: member.full_name,
        role: member.role,
        workTimeMode: member.work_time_mode,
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
            effectivePayRate?.hourly_rate != null
              ? Number(effectivePayRate.hourly_rate)
              : null,
          currency_code:
            effectivePayRate?.currency_code ?? "CAD",
        },
        startDate,
        endDate,
        companyTimezone,
      });

      setPaymentSummary(nextSummary);

      const { data: approvalData, error: approvalLoadError } = await supabase
        .from("employee_payment_period_balances")
        .select(
          "payment_period_id, period_start, period_end, approved_hours, hourly_rate, currency_code, approved_amount, approval_status, approved_at, amount_paid, balance_due, payment_status"
        )
        .eq("company_id", companyId)
        .eq("employee_user_id", memberId)
        .gte("period_start", startDate)
        .lte("period_end", endDate)
        .eq("approval_status", "approved")
        .order("approved_at", { ascending: false });

      if (approvalLoadError) throw approvalLoadError;

      const approvalRows =
        (approvalData ?? []) as PaymentPeriodBalanceRow[];

      const approvalRow = approvalRows[0] ?? null;

      setPaymentApprovals(approvalRows);
      setPaymentApproval(approvalRow);

      setSelectedPaymentPeriodId((currentId) => {
        const currentStillExists = approvalRows.some(
          (approval) =>
            approval.payment_period_id === currentId &&
            Number(approval.balance_due) > 0
        );

        if (currentStillExists) {
          return currentId;
        }

        return (
          approvalRows.find(
            (approval) => Number(approval.balance_due) > 0
          )?.payment_period_id ??
          approvalRows[0]?.payment_period_id ??
          null
        );
      });

      if (approvalRows.length === 0) {
        setPaymentRangeBalance(null);
      } else {
        const approvedHours = approvalRows.reduce(
          (total, approval) =>
            total + Number(approval.approved_hours),
          0
        );

        const approvedAmount = approvalRows.reduce(
          (total, approval) =>
            total + Number(approval.approved_amount),
          0
        );

        const amountPaid = approvalRows.reduce(
          (total, approval) =>
            total + Number(approval.amount_paid),
          0
        );

        const balanceDue = approvalRows.reduce(
          (total, approval) =>
            total + Number(approval.balance_due),
          0
        );

        const paymentStatus:
          | "approved"
          | "partially_paid"
          | "paid" =
          balanceDue <= 0
            ? "paid"
            : amountPaid > 0
              ? "partially_paid"
              : "approved";

        setPaymentRangeBalance({
          period_start: startDate,
          period_end: endDate,
          approved_batch_count: approvalRows.length,
          draft_batch_count: 0,
          approved_hours: Number(approvedHours.toFixed(2)),
          approved_amount: Number(approvedAmount.toFixed(2)),
          amount_paid: Number(amountPaid.toFixed(2)),
          balance_due: Number(balanceDue.toFixed(2)),
          payment_status: paymentStatus,
        });
      }

      setPaymentTransactions([]);
    } catch (error) {
      console.error("[payroll-profile] Could not load payment summary:", {
        companyId,
        memberId,
        error,
      });
      setPaymentSummary(null);
      setPaymentApproval(null);
      setPaymentApprovals([]);
      setSelectedPaymentPeriodId(null);
      setPaymentRangeBalance(null);
      setPaymentTransactions([]);
      setPaymentApprovalShifts([]);
      setShiftHistory([]);
      setApprovedShiftIds(new Set());
    } finally {
      setIsLoadingSummary(false);
    }
  }, [
    companyId,
    member,
    memberId,
    payRate,
    requestedPaymentPeriod.endDate,
    requestedPaymentPeriod.startDate,
    schedule,
    companyTimezone,
  ]);

  useEffect(() => {
    void loadPaymentSummary();
  }, [loadPaymentSummary]);

  const approveRecordedShifts = useCallback(
    async (shiftIds: string[]) => {
      if (
        !companyId ||
        !memberId ||
        !user ||
        shiftIds.length === 0
      ) {
        return;
      }

      setIsSavingApproval(true);
      setApprovalMessage(null);
      setApprovalError(null);

      try {
        const { error } = await supabase.rpc(
          "approve_recorded_employee_shifts",
          {
            p_company_id: companyId,
            p_employee_user_id: memberId,
            p_period_start: paymentPeriod.startDate,
            p_period_end: paymentPeriod.endDate,
            p_shift_ids: shiftIds,
          }
        );

        if (error) throw error;

        setApprovalMessage(
          `${shiftIds.length} recorded shift${
            shiftIds.length === 1 ? "" : "s"
          } approved.`
        );

        await loadPaymentSummary();
      } catch (error) {
        setApprovalError(getErrorMessage(error));
        throw error;
      } finally {
        setIsSavingApproval(false);
      }
    },
    [
      companyId,
      loadPaymentSummary,
      memberId,
      paymentPeriod.endDate,
      paymentPeriod.startDate,
      user,
    ]
  );

  const adjustAndApproveShift = useCallback(
    async ({
      shiftId,
      approvedCheckInAt,
      approvedCheckOutAt,
      adjustmentReason,
    }: {
      shiftId: string;
      approvedCheckInAt: string;
      approvedCheckOutAt: string;
      adjustmentReason: string;
    }) => {
      if (!companyId || !memberId || !user) {
        throw new Error(
          "Company, employee, and authenticated user are required."
        );
      }

      const approvedCheckIn = new Date(approvedCheckInAt);
      const approvedCheckOut = new Date(approvedCheckOutAt);
      const reason = adjustmentReason.trim();

      if (
        Number.isNaN(approvedCheckIn.getTime()) ||
        Number.isNaN(approvedCheckOut.getTime())
      ) {
        throw new Error(
          "Enter valid approved check-in and check-out times."
        );
      }

      if (approvedCheckOut <= approvedCheckIn) {
        throw new Error(
          "Approved check-out must be after approved check-in."
        );
      }

      if (!reason) {
        throw new Error("Enter a reason for the time adjustment.");
      }

      setIsSavingApproval(true);
      setApprovalMessage(null);
      setApprovalError(null);

      try {
        const { error } = await supabase.rpc(
          "adjust_and_approve_employee_shift",
          {
            p_company_id: companyId,
            p_employee_user_id: memberId,
            p_period_start: paymentPeriod.startDate,
            p_period_end: paymentPeriod.endDate,
            p_shift_id: shiftId,
            p_approved_check_in_at:
              approvedCheckIn.toISOString(),
            p_approved_check_out_at:
              approvedCheckOut.toISOString(),
            p_adjustment_reason: reason,
          }
        );

        if (error) throw error;

        setApprovalMessage(
          "Adjusted employee shift approved successfully."
        );

        await loadPaymentSummary();
      } catch (error) {
        setApprovalError(getErrorMessage(error));
        throw error;
      } finally {
        setIsSavingApproval(false);
      }
    },
    [
      companyId,
      loadPaymentSummary,
      memberId,
      paymentPeriod.endDate,
      paymentPeriod.startDate,
      user,
    ]
  );

  const correctShift = useCallback(
    async ({
      shiftId,
      correctedCheckInAt,
      correctedCheckOutAt,
      correctionReason,
    }: {
      shiftId: string;
      correctedCheckInAt: string;
      correctedCheckOutAt: string;
      correctionReason: string;
    }) => {
      if (!companyId || !memberId || !user) {
        throw new Error(
          "Company, employee, and authenticated user are required."
        );
      }

      const correctedCheckIn = new Date(correctedCheckInAt);
      const correctedCheckOut = new Date(correctedCheckOutAt);
      const reason = correctionReason.trim();

      if (
        Number.isNaN(correctedCheckIn.getTime()) ||
        Number.isNaN(correctedCheckOut.getTime())
      ) {
        throw new Error(
          "Enter valid corrected check-in and check-out times."
        );
      }

      if (correctedCheckOut <= correctedCheckIn) {
        throw new Error(
          "Corrected check-out must be after corrected check-in."
        );
      }

      const correctedHours =
        (correctedCheckOut.getTime() - correctedCheckIn.getTime()) /
        1000 /
        60 /
        60;

      if (correctedHours >= 24) {
        throw new Error(
          "A corrected shift must be shorter than 24 hours."
        );
      }

      if (!reason) {
        throw new Error("Enter a reason for correcting this shift.");
      }

      setIsSavingApproval(true);
      setApprovalMessage(null);
      setApprovalError(null);

      try {
        const { error } = await supabase.rpc(
          "correct_employee_shift",
          {
            p_shift_id: shiftId,
            p_corrected_check_in_at:
              correctedCheckIn.toISOString(),
            p_corrected_check_out_at:
              correctedCheckOut.toISOString(),
            p_correction_reason: reason,
          }
        );

        if (error) throw error;

        setApprovalMessage(
          "Employee shift corrected successfully. The original times remain available in the audit history."
        );

        await loadPaymentSummary();
      } catch (error) {
        setApprovalError(getErrorMessage(error));
        throw error;
      } finally {
        setIsSavingApproval(false);
      }
    },
    [
      companyId,
      loadPaymentSummary,
      memberId,
      user,
    ]
  );

  const selectedPaymentApproval = useMemo(
    () =>
      paymentApprovals.find(
        (approval) =>
          approval.payment_period_id === selectedPaymentPeriodId
      ) ??
      paymentApproval ??
      null,
    [
      paymentApproval,
      paymentApprovals,
      selectedPaymentPeriodId,
    ]
  );

  const recordEmployeePayment = useCallback(
    async ({
      amount,
      paymentDate,
      paymentMethod,
      reference,
      notes,
    }: {
      amount: number;
      paymentDate: string;
      paymentMethod:
        | "cash"
        | "e_transfer"
        | "cheque"
        | "bank_transfer"
        | "other";
      reference: string;
      notes: string;
    }) => {
      if (!companyId || !user || !selectedPaymentApproval) {
        throw new Error("Select an approved employee payment batch.");
      }

      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error("Enter a payment amount greater than zero.");
      }

      if (amount > Number(selectedPaymentApproval.balance_due)) {
        throw new Error(
          `Payment cannot exceed the remaining balance of ${formatMoney(
            selectedPaymentApproval.balance_due,
            selectedPaymentApproval.currency_code
          )}.`
        );
      }

      setApprovalMessage(null);
      setApprovalError(null);

      const { error } = await supabase
        .from("employee_payment_transactions")
        .insert({
          payment_period_id: selectedPaymentApproval.payment_period_id,
          company_id: companyId,
          amount,
          currency_code: selectedPaymentApproval.currency_code.toUpperCase(),
          payment_date: paymentDate,
          payment_method: paymentMethod,
          reference: reference.trim() || null,
          notes: notes.trim() || null,
          recorded_by: user.id,
        });

      if (error) throw error;

      await loadPaymentSummary();
    },
    [
      companyId,
      loadPaymentSummary,
      selectedPaymentApproval,
      user,
    ]
  );

  const voidEmployeePayment = useCallback(
    async ({
      paymentTransactionId,
      voidReason,
    }: {
      paymentTransactionId: string;
      voidReason: string;
    }) => {
      if (!companyId || !user || !selectedPaymentApproval) {
        throw new Error("Select an approved employee payment batch.");
      }

      const reason = voidReason.trim();

      if (!reason) {
        throw new Error("Enter a reason for voiding this payment.");
      }

      setIsSavingApproval(true);
      setApprovalMessage(null);
      setApprovalError(null);

      try {
        const { error } = await supabase.rpc(
          "void_employee_payment_transaction",
          {
            p_payment_transaction_id: paymentTransactionId,
            p_void_reason: reason,
          }
        );

        if (error) throw error;

        setApprovalMessage(
          "Employee payment voided successfully. The original record remains available for audit."
        );

        await loadPaymentSummary();
      } catch (error) {
        setApprovalError(getErrorMessage(error));
        throw error;
      } finally {
        setIsSavingApproval(false);
      }
    },
    [
      companyId,
      loadPaymentSummary,
      selectedPaymentApproval,
      user,
    ]
  );

  useEffect(() => {
    if (!companyId || !selectedPaymentApproval) {
      setPaymentTransactions([]);
      return;
    }

    let cancelled = false;

    const loadSelectedPaymentTransactions = async () => {
      try {
        const {
          data: transactionData,
          error: transactionLoadError,
        } = await supabase
          .from("employee_payment_transactions")
          .select(
            "payment_transaction_id, amount, currency_code, payment_date, payment_method, reference, notes, recorded_by, created_at, voided_at, voided_by, void_reason"
          )
          .eq("company_id", companyId)
          .eq(
            "payment_period_id",
            selectedPaymentApproval.payment_period_id
          )
          .order("payment_date", { ascending: false })
          .order("created_at", { ascending: false });

        if (transactionLoadError) throw transactionLoadError;

        const transactionRows =
          (transactionData ?? []) as Omit<
            EmployeePaymentTransactionRow,
            "recorded_by_name" | "voided_by_name"
          >[];

        const memberIds = Array.from(
          new Set(
            transactionRows
              .flatMap((transaction) => [
                transaction.recorded_by,
                transaction.voided_by,
              ])
              .filter((value): value is string => Boolean(value))
          )
        );

        const memberNames = new Map<string, string>();

        if (memberIds.length > 0) {
          const {
            data: memberData,
            error: memberLoadError,
          } = await supabase
            .from("company_members")
            .select("user_id, full_name, email")
            .eq("company_id", companyId)
            .in("user_id", memberIds);

          if (memberLoadError) throw memberLoadError;

          for (const memberRow of memberData ?? []) {
            memberNames.set(
              memberRow.user_id,
              memberRow.full_name ||
                memberRow.email ||
                "Company administrator"
            );
          }
        }

        if (cancelled) return;

        setPaymentTransactions(
          transactionRows.map((transaction) => ({
            ...transaction,
            recorded_by_name: transaction.recorded_by
              ? memberNames.get(transaction.recorded_by) ||
                "Company administrator"
              : "Company administrator",
            voided_by_name: transaction.voided_by
              ? memberNames.get(transaction.voided_by) ||
                "Company administrator"
              : null,
          }))
        );
      } catch (error) {
        if (cancelled) return;

        console.error(
          "[payroll-profile] Could not load selected payment transactions:",
          {
            companyId,
            paymentPeriodId:
              selectedPaymentApproval.payment_period_id,
            error,
          }
        );

        setPaymentTransactions([]);
      }
    };

    setPaymentTransactions([]);
    void loadSelectedPaymentTransactions();

    return () => {
      cancelled = true;
    };
  }, [companyId, selectedPaymentApproval]);

  useEffect(() => {
    if (!companyId || !selectedPaymentApproval) {
      setPaymentApprovalShifts([]);
      return;
    }

    let cancelled = false;

    const loadSelectedPaymentApprovalShifts = async () => {
      try {
        const {
          data: approvalShiftData,
          error: approvalShiftLoadError,
        } = await supabase
          .from("employee_payment_period_shifts")
          .select(
            [
              "payment_period_shift_id",
              "payment_period_id",
              "shift_id",
              "original_check_in_at",
              "original_check_out_at",
              "original_hours",
              "approved_check_in_at",
              "approved_check_out_at",
              "approved_hours",
              "hourly_rate",
              "currency_code",
              "approved_amount",
              "approval_mode",
              "adjustment_reason",
              "approved_by",
              "approved_at",
            ].join(",")
          )
          .eq("company_id", companyId)
          .eq(
            "payment_period_id",
            selectedPaymentApproval.payment_period_id
          )
          .order("approved_check_in_at", { ascending: true });

        if (approvalShiftLoadError) {
          throw approvalShiftLoadError;
        }

        const approvalShiftRows =
          (approvalShiftData ?? []) as unknown as Omit<
            EmployeePaymentApprovalShiftRow,
            "approved_by_name"
          >[];

        const approverIds = Array.from(
          new Set(
            approvalShiftRows
              .map((item) => item.approved_by)
              .filter((value): value is string => Boolean(value))
          )
        );

        const approverNames = new Map<string, string>();

        if (approverIds.length > 0) {
          const {
            data: approverData,
            error: approverLoadError,
          } = await supabase
            .from("company_members")
            .select("user_id, full_name, email")
            .eq("company_id", companyId)
            .in("user_id", approverIds);

          if (approverLoadError) throw approverLoadError;

          for (const approver of approverData ?? []) {
            approverNames.set(
              approver.user_id,
              approver.full_name ||
                approver.email ||
                "Company administrator"
            );
          }
        }

        if (cancelled) return;

        setPaymentApprovalShifts(
          approvalShiftRows.map((item) => ({
            ...item,
            approved_by_name:
              approverNames.get(item.approved_by) ||
              "Company administrator",
          }))
        );
      } catch (error) {
        if (cancelled) return;

        console.error(
          "[payroll-profile] Could not load selected approval shifts:",
          {
            companyId,
            paymentPeriodId:
              selectedPaymentApproval.payment_period_id,
            error,
          }
        );

        setPaymentApprovalShifts([]);
      }
    };

    setPaymentApprovalShifts([]);
    void loadSelectedPaymentApprovalShifts();

    return () => {
      cancelled = true;
    };
  }, [companyId, selectedPaymentApproval]);

  const memberName = useMemo(() => {
    if (!member) return "Employee";
    return member.full_name || member.email || "Employee";
  }, [member]);

  const readyToApproveCount = useMemo(() => {
    if (
      !member ||
      !companyTimezone ||
      effectivePayRate?.hourly_rate == null
    ) {
      return 0;
    }

    const bounds = getCompanyDateRangeBounds(
      paymentPeriod.startDate,
      paymentPeriod.endDate,
      companyTimezone
    );

    const scheduleRows = schedule.map((row) => ({
      day_of_week: row.day_of_week,
      is_working_day: row.is_working_day,
      start_time: row.start_time,
      end_time: row.end_time,
      unpaid_break_minutes: row.unpaid_break_minutes,
    }));

    return shiftHistory.filter((shift) => {
      const validHours = getShiftDurationHours(
        shift,
        bounds.start,
        bounds.endExclusive
      );

      return (
        !approvedShiftIds.has(shift.shift_id) &&
        Boolean(shift.check_out_at) &&
        !isLongShift(shift) &&
        validHours != null &&
        validHours > 0 &&
        canApproveRecordedShiftDirectly({
          workTimeMode: member.work_time_mode,
          shift,
          scheduleRows,
          companyTimezone,
        })
      );
    }).length;
  }, [
    approvedShiftIds,
    companyTimezone,
    effectivePayRate?.hourly_rate,
    member,
    paymentPeriod.endDate,
    paymentPeriod.startDate,
    schedule,
    shiftHistory,
  ]);

  const navigateToPaymentPeriod = useCallback(
    (startDate: string, endDate: string) => {
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;

      if (
        !datePattern.test(startDate) ||
        !datePattern.test(endDate)
      ) {
        setPeriodInputError(
          "Enter a valid start and end date."
        );
        return;
      }

      const startTime = new Date(
        `${startDate}T00:00:00`
      ).getTime();
      const endTime = new Date(
        `${endDate}T00:00:00`
      ).getTime();

      if (
        Number.isNaN(startTime) ||
        Number.isNaN(endTime) ||
        endTime < startTime
      ) {
        setPeriodInputError(
          "End date cannot be before start date."
        );
        return;
      }

      setPeriodInputError(null);

      const query = new URLSearchParams({
        start: startDate,
        end: endDate,
      });

      router.replace(
        `/payroll/members/${memberId}?${query.toString()}`
      );
    },
    [memberId, router]
  );

  const applyPeriodPreset = useCallback(
    (
      preset:
        | "this_week"
        | "last_week"
        | "this_month"
    ) => {
      const range = getProfilePeriodPreset(preset);

      setPeriodStartInput(range.startDate);
      setPeriodEndInput(range.endDate);
      navigateToPaymentPeriod(
        range.startDate,
        range.endDate
      );
    },
    [navigateToPaymentPeriod]
  );

  if (isBooting || (user && !canAccessPayroll)) {
    return <PageState title="Employee Payment Profile" message="Checking employee payment access..." />;
  }

  if (!companyId) {
    return (
      <PageState
        title="Employee Payment Profile"
        message="No active company selected."
        actionLabel="Back to Employee Payments"
        onAction={() => router.push(payrollReturnPath)}
      />
    );
  }

  return (
    <main style={styles.page}>
      <section style={styles.profileHeader}>
        <div style={styles.profileHeaderContent}>
          <p style={styles.eyebrow}>Employee Payments</p>
          <h1 style={styles.title}>Employee Payment Profile</h1>

          {member ? (
            <div style={styles.profileHeaderIdentity}>
              <strong style={styles.profileHeaderName}>
                {memberName}
              </strong>

              <div style={styles.profileHeaderMeta}>
                <span>
                  {member.email || "No email on file"}
                </span>
                <span style={styles.rolePill}>
                  {humanRole(member.role)}
                </span>
              </div>
            </div>
          ) : (
            <p style={styles.subtitle}>
              Review payment setup for this employee.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => router.push(payrollReturnPath)}
          style={styles.secondaryButton}
        >
          ← Back to Employee Payments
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
          <nav
            style={styles.profileTabs}
            aria-label="Employee payment profile sections"
          >
            <button
              type="button"
              onClick={() => setActiveProfileTab("review_hours")}
              style={{
                ...styles.profileTabButton,
                ...(activeProfileTab === "review_hours"
                  ? styles.profileTabButtonActive
                  : {}),
              }}
              aria-current={
                activeProfileTab === "review_hours"
                  ? "page"
                  : undefined
              }
            >
              Review Hours
            </button>

            <button
              type="button"
              onClick={() => setActiveProfileTab("payments")}
              style={{
                ...styles.profileTabButton,
                ...(activeProfileTab === "payments"
                  ? styles.profileTabButtonActive
                  : {}),
              }}
              aria-current={
                activeProfileTab === "payments"
                  ? "page"
                  : undefined
              }
            >
              Payments
            </button>

            <button
              type="button"
              onClick={() => setActiveProfileTab("employee_setup")}
              style={{
                ...styles.profileTabButton,
                ...(activeProfileTab === "employee_setup"
                  ? styles.profileTabButtonActive
                  : {}),
              }}
              aria-current={
                activeProfileTab === "employee_setup"
                  ? "page"
                  : undefined
              }
            >
              Employee Setup
            </button>
          </nav>

          {activeProfileTab !== "employee_setup" ? (
            <section style={styles.periodSelector}>
              <div style={styles.periodPresetGroup}>
                <button
                  type="button"
                  onClick={() => applyPeriodPreset("this_week")}
                  style={styles.periodPresetButton}
                >
                  This week
                </button>

                <button
                  type="button"
                  onClick={() => applyPeriodPreset("last_week")}
                  style={styles.periodPresetButton}
                >
                  Last week
                </button>

                <button
                  type="button"
                  onClick={() => applyPeriodPreset("this_month")}
                  style={styles.periodPresetButton}
                >
                  This month
                </button>

                <button
                  type="button"
                  onClick={() => {
                    document
                      .getElementById("custom-period-start")
                      ?.focus();
                  }}
                  style={styles.periodPresetButton}
                >
                  Custom
                </button>
              </div>

              <div style={styles.periodDateControls}>
                <label style={styles.periodField}>
                  <span style={styles.periodLabel}>Start</span>
                  <input
                    id="custom-period-start"
                    type="date"
                    value={periodStartInput}
                    onChange={(event) =>
                      setPeriodStartInput(event.target.value)
                    }
                    style={styles.periodInput}
                  />
                </label>

                <label style={styles.periodField}>
                  <span style={styles.periodLabel}>End</span>
                  <input
                    type="date"
                    value={periodEndInput}
                    onChange={(event) =>
                      setPeriodEndInput(event.target.value)
                    }
                    style={styles.periodInput}
                  />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    navigateToPaymentPeriod(
                      periodStartInput,
                      periodEndInput
                    )
                  }
                  style={styles.primaryButton}
                >
                  Apply
                </button>
              </div>

              <div style={styles.periodCurrentRange}>
                Viewing: {formatDate(paymentPeriod.startDate)} –{" "}
                {formatDate(paymentPeriod.endDate)}
              </div>

              {periodInputError ? (
                <div style={styles.periodError}>
                  {periodInputError}
                </div>
              ) : null}
            </section>
          ) : null}

          {activeProfileTab === "review_hours" ? (
            <div style={styles.profileTabPanel}>
              <section style={styles.reviewSummarySection}>
                <p style={styles.reviewSectionLabel}>
                  Summary for this period
                </p>

                <div style={styles.grid}>
                <InfoCard
                  label="Recorded Hours"
                  value={formatHours(paymentSummary?.worked_hours)}
                  detail={
                    paymentSummary
                      ? `${shiftHistory.length} shift${
                          shiftHistory.length === 1 ? "" : "s"
                        } found in this period.`
                      : "Recorded shift information is loading."
                  }
                  status={paymentSummary?.status ?? "Checking"}
                  tone={
                    paymentSummary?.worked_hours
                      ? "success"
                      : "neutral"
                  }
                />

                <InfoCard
                  label="Within Schedule"
                  value={formatHours(
                    paymentSummary?.standard_payable_hours
                  )}
                  detail={
                    member.work_time_mode === "scheduled"
                      ? "Recorded time inside the assigned schedule."
                      : "Flexible hourly employees use recorded time."
                  }
                  status={
                    member.work_time_mode === "scheduled"
                      ? "Scheduled"
                      : "Flexible"
                  }
                  tone="neutral"
                />

                <InfoCard
                  label="Additional"
                  value={formatHours(paymentSummary?.extra_hours)}
                  detail="Recorded time outside the assigned schedule."
                  status={
                    Number(paymentSummary?.extra_hours ?? 0) > 0
                      ? "Review"
                      : "None"
                  }
                  tone={
                    Number(paymentSummary?.extra_hours ?? 0) > 0
                      ? "warning"
                      : "success"
                  }
                />

                <InfoCard
                  label="Estimated Payment"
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
                  detail="Based on valid recorded hours and the active rate."
                  status={
                    effectivePayRate?.hourly_rate
                      ? "Estimated"
                      : "Missing rate"
                  }
                  tone={
                    effectivePayRate?.hourly_rate
                      ? "success"
                      : "warning"
                  }
                />

                <InfoCard
                  label="Ready to Approve"
                  value={String(readyToApproveCount)}
                  detail={
                    readyToApproveCount === 1
                      ? "1 shift is ready for approval."
                      : `${readyToApproveCount} shifts are ready for approval.`
                  }
                  status={
                    readyToApproveCount > 0
                      ? "Ready"
                      : "None"
                  }
                  tone={
                    readyToApproveCount > 0
                      ? "success"
                      : "neutral"
                  }
                />
                </div>
              </section>

              {approvalMessage ? (
                <div style={styles.approvalSuccess}>
                  {approvalMessage}
                </div>
              ) : null}

              {approvalError ? (
                <div style={styles.approvalError}>
                  {approvalError}
                </div>
              ) : null}

              <div style={styles.reviewMainLayout}>
                <div style={styles.reviewPrimaryColumn}>
                  <div style={styles.reviewHistoryArea}>
              <PaymentShiftHistoryCard
                loading={isLoadingSummary}
                shifts={shiftHistory}
                approvedShiftIds={approvedShiftIds}
                approvedShiftSnapshots={approvedShiftSnapshots}
                hourlyRate={
                  effectivePayRate?.hourly_rate != null
                    ? Number(effectivePayRate.hourly_rate)
                    : null
                }
                currencyCode={
                  effectivePayRate?.currency_code ?? "CAD"
                }
                startDate={paymentPeriod.startDate}
                endDate={paymentPeriod.endDate}
                companyTimezone={companyTimezone!}
                workTimeMode={member.work_time_mode}
                scheduleRows={schedule.map((row) => ({
                  day_of_week: row.day_of_week,
                  is_working_day: row.is_working_day,
                  start_time: row.start_time,
                  end_time: row.end_time,
                  unpaid_break_minutes: row.unpaid_break_minutes,
                }))}
                savingApproval={isSavingApproval}
                approvalError={approvalError}
                onClearApprovalError={() => setApprovalError(null)}
                onApproveRecordedShifts={approveRecordedShifts}
                onAdjustAndApproveShift={adjustAndApproveShift}
                onCorrectShift={correctShift}
              />
                  </div>

              <section style={styles.setupOverviewGrid}>
                <article
                  style={{
                    ...styles.setupOverviewCard,
                    ...styles.setupOverviewCardOne,
                  }}
                >
                  <div style={styles.setupOverviewIcon}>◷</div>

                  <div style={styles.setupOverviewContent}>
                    <p style={styles.cardLabel}>
                      Work Time Mode
                    </p>

                    <strong style={styles.setupOverviewValue}>
                      {member.work_time_mode === "scheduled"
                        ? "Scheduled"
                        : "Flexible hourly"}
                    </strong>

                    <p style={styles.setupOverviewDetail}>
                      {member.work_time_mode === "scheduled"
                        ? "Recorded time is compared against the weekly schedule."
                        : "Closed check-in and check-out records determine payable time."}
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveProfileTab("employee_setup")
                      }
                      style={styles.setupOverviewLink}
                    >
                      Change mode →
                    </button>
                  </div>
                </article>

                <article
                  style={{
                    ...styles.setupOverviewCard,
                    ...styles.setupOverviewCardTwo,
                  }}
                >
                  <div style={styles.setupOverviewIcon}>▦</div>

                  <div style={styles.setupOverviewContent}>
                    <p style={styles.cardLabel}>
                      Weekly Schedule
                    </p>

                    <strong style={styles.setupOverviewValue}>
                      {member.work_time_mode !== "scheduled"
                        ? "Not required"
                        : schedule.length === 0
                          ? "Not configured"
                          : `${schedule.filter(
                              (row) => row.is_working_day
                            ).length} working days`}
                    </strong>

                    <p style={styles.setupOverviewDetail}>
                      {member.work_time_mode !== "scheduled"
                        ? "Flexible hourly employees do not require a weekly schedule."
                        : schedule.length === 0
                          ? "Add the employee’s expected working days and hours."
                          : "Used to separate time within schedule from additional time."}
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveProfileTab("employee_setup")
                      }
                      style={styles.setupOverviewLink}
                    >
                      {schedule.length === 0
                        ? "Configure schedule →"
                        : "Review schedule →"}
                    </button>
                  </div>
                </article>

                <article
                  style={{
                    ...styles.setupOverviewCard,
                    ...styles.setupOverviewCardThree,
                  }}
                >
                  <div style={styles.setupOverviewIcon}>$</div>

                  <div style={styles.setupOverviewContent}>
                    <p style={styles.cardLabel}>
                      Hourly Rate
                    </p>

                    <strong style={styles.setupOverviewValue}>
                      {effectivePayRate?.hourly_rate != null
                        ? `${formatMoney(
                            effectivePayRate.hourly_rate,
                            effectivePayRate.currency_code ?? "CAD"
                          )} / hour`
                        : "Not configured"}
                    </strong>

                    <p style={styles.setupOverviewDetail}>
                      {effectivePayRate?.effective_from
                        ? `Effective ${formatDate(
                            effectivePayRate.effective_from
                          )}. Used for current payment estimates.`
                        : "Set an hourly rate before approving employee time."}
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveProfileTab("employee_setup")
                      }
                      style={styles.setupOverviewLink}
                    >
                      {effectivePayRate?.hourly_rate != null
                        ? "View rate setup →"
                        : "Set hourly rate →"}
                    </button>
                  </div>
                </article>
              </section>
                </div>

                <aside style={styles.reviewSidebar}>
                  <section
                    style={{
                      ...styles.sidebarCard,
                      ...styles.reviewApprovalArea,
                    }}
                  >
                    <div style={styles.sidebarCardHeader}>
                      <div>
                        <p style={styles.eyebrow}>
                          Approval Overview
                        </p>
                        <h2 style={styles.sidebarTitle}>
                          {formatDate(paymentPeriod.startDate)} –{" "}
                          {formatDate(paymentPeriod.endDate)}
                        </h2>
                      </div>

                      <span
                        style={{
                          ...styles.statusPill,
                          ...(Number(
                            paymentRangeBalance?.balance_due ?? 0
                          ) > 0
                            ? styles.warningPill
                            : styles.successPill),
                        }}
                      >
                        {Number(
                          paymentRangeBalance?.balance_due ?? 0
                        ) > 0
                          ? "Balance due"
                          : "Up to date"}
                      </span>
                    </div>

                    <div style={styles.sidebarMetrics}>
                      <div style={styles.sidebarMetricRow}>
                        <span>Approved hours</span>
                        <strong>
                          {formatHours(
                            paymentRangeBalance?.approved_hours ?? 0
                          )}
                        </strong>
                      </div>

                      <div style={styles.sidebarMetricRow}>
                        <span>Approved amount</span>
                        <strong>
                          {formatMoney(
                            paymentRangeBalance?.approved_amount ?? 0,
                            paymentApproval?.currency_code ??
                              effectivePayRate?.currency_code ??
                              "CAD"
                          )}
                        </strong>
                      </div>

                      <div style={styles.sidebarMetricRow}>
                        <span>Amount paid</span>
                        <strong>
                          {formatMoney(
                            paymentRangeBalance?.amount_paid ?? 0,
                            paymentApproval?.currency_code ??
                              effectivePayRate?.currency_code ??
                              "CAD"
                          )}
                        </strong>
                      </div>

                      <div style={styles.sidebarMetricRow}>
                        <span>Balance due</span>
                        <strong>
                          {formatMoney(
                            paymentRangeBalance?.balance_due ?? 0,
                            paymentApproval?.currency_code ??
                              effectivePayRate?.currency_code ??
                              "CAD"
                          )}
                        </strong>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveProfileTab("payments")}
                      style={{
                        ...styles.primaryButton,
                        width: "100%",
                        marginTop: 16,
                      }}
                    >
                      View payment details
                    </button>
                  </section>

                  <section
                    style={{
                      ...styles.sidebarCard,
                      ...styles.reviewQuickActionsArea,
                    }}
                  >
                    <p style={styles.eyebrow}>Quick Actions</p>

                    <div style={styles.quickActionList}>
                      <button
                        type="button"
                        onClick={() =>
                          document
                            .getElementById("shift-history")
                            ?.scrollIntoView({
                              behavior: "smooth",
                              block: "start",
                            })
                        }
                        style={styles.quickActionButton}
                      >
                        <span style={styles.quickActionContent}>
                          <strong>Select ready shifts</strong>
                          <small style={styles.quickActionDescription}>
                            Review shifts ready for approval
                          </small>
                        </span>
                        <span>→</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveProfileTab("payments")}
                        style={styles.quickActionButton}
                      >
                        <span style={styles.quickActionContent}>
                          <strong>Record a payment</strong>
                          <small style={styles.quickActionDescription}>
                            Record a full or partial payment
                          </small>
                        </span>
                        <span>→</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveProfileTab("employee_setup")
                        }
                        style={styles.quickActionButton}
                      >
                        <span style={styles.quickActionContent}>
                          <strong>Employee setup</strong>
                          <small style={styles.quickActionDescription}>
                            Review mode, schedule and rate
                          </small>
                        </span>
                        <span>→</span>
                      </button>
                    </div>
                  </section>
                </aside>
              </div>

            </div>
          ) : null}

          {activeProfileTab === "payments" ? (
            <div style={styles.profileTabPanel}>
              <div style={styles.paymentsMainLayout}>
                <div style={styles.paymentsPrimaryColumn}>
                  <PaymentBatchList
                    approvals={paymentApprovals}
                    selectedPaymentPeriodId={selectedPaymentPeriodId}
                    onSelectPaymentPeriod={(paymentPeriodId) => {
                      setApprovalMessage(null);
                      setApprovalError(null);
                      setSelectedPaymentPeriodId(paymentPeriodId);
                    }}
                  />

                  <PaymentApprovalCard
                    summary={paymentSummary}
                    approval={selectedPaymentApproval}
                    approvalShifts={paymentApprovalShifts}
                    transactions={paymentTransactions}
                    loading={isLoadingSummary}
                    saving={isSavingApproval}
                    successMessage={approvalMessage}
                    errorMessage={approvalError}
                    startDate={paymentPeriod.startDate}
                    endDate={paymentPeriod.endDate}
                    companyTimezone={companyTimezone!}
                    recordingEnabled={
                      Boolean(selectedPaymentApproval) &&
                      Number(
                        selectedPaymentApproval?.balance_due ?? 0
                      ) > 0
                    }
                    onRecordPayment={recordEmployeePayment}
                    onVoidPayment={voidEmployeePayment}
                  />
                </div>

                <aside style={styles.paymentsSidebar}>
                  <section style={styles.sidebarCard}>
                    <div style={styles.sidebarCardHeader}>
                      <div>
                        <p style={styles.eyebrow}>
                          Period Summary
                        </p>

                        <h2 style={styles.sidebarTitle}>
                          {formatDate(paymentPeriod.startDate)} –{" "}
                          {formatDate(paymentPeriod.endDate)}
                        </h2>
                      </div>

                      <span
                        style={{
                          ...styles.statusPill,
                          ...(Number(
                            paymentRangeBalance?.balance_due ?? 0
                          ) > 0
                            ? styles.warningPill
                            : styles.successPill),
                        }}
                      >
                        {Number(
                          paymentRangeBalance?.balance_due ?? 0
                        ) > 0
                          ? "Balance due"
                          : "Up to date"}
                      </span>
                    </div>

                    <div style={styles.sidebarMetrics}>
                      <div style={styles.sidebarMetricRow}>
                        <span>Approved batches</span>
                        <strong>
                          {paymentRangeBalance?.approved_batch_count ?? 0}
                        </strong>
                      </div>

                      <div style={styles.sidebarMetricRow}>
                        <span>Approved hours</span>
                        <strong>
                          {formatHours(
                            paymentRangeBalance?.approved_hours ?? 0
                          )}
                        </strong>
                      </div>

                      <div style={styles.sidebarMetricRow}>
                        <span>Approved amount</span>
                        <strong>
                          {formatMoney(
                            paymentRangeBalance?.approved_amount ?? 0,
                            paymentApproval?.currency_code ??
                              paymentSummary?.currency_code ??
                              "CAD"
                          )}
                        </strong>
                      </div>

                      <div style={styles.sidebarMetricRow}>
                        <span>Amount paid</span>
                        <strong>
                          {formatMoney(
                            paymentRangeBalance?.amount_paid ?? 0,
                            paymentApproval?.currency_code ??
                              paymentSummary?.currency_code ??
                              "CAD"
                          )}
                        </strong>
                      </div>

                      <div style={styles.sidebarMetricRow}>
                        <span>Balance due</span>
                        <strong>
                          {formatMoney(
                            paymentRangeBalance?.balance_due ?? 0,
                            paymentApproval?.currency_code ??
                              paymentSummary?.currency_code ??
                              "CAD"
                          )}
                        </strong>
                      </div>
                    </div>
                  </section>

                  <section style={styles.sidebarCard}>
                    <p style={styles.eyebrow}>Payment Workflow</p>

                    <div style={styles.paymentWorkflowList}>
                      <div style={styles.paymentWorkflowItem}>
                        <span style={styles.paymentWorkflowNumber}>
                          1
                        </span>
                        <div>
                          <strong>Select a batch</strong>
                          <p style={styles.quickActionDescription}>
                            Choose an approved batch with a remaining balance.
                          </p>
                        </div>
                      </div>

                      <div style={styles.paymentWorkflowItem}>
                        <span style={styles.paymentWorkflowNumber}>
                          2
                        </span>
                        <div>
                          <strong>Record payment</strong>
                          <p style={styles.quickActionDescription}>
                            Enter a full or partial payment against that batch.
                          </p>
                        </div>
                      </div>

                      <div style={styles.paymentWorkflowItem}>
                        <span style={styles.paymentWorkflowNumber}>
                          3
                        </span>
                        <div>
                          <strong>Review history</strong>
                          <p style={styles.quickActionDescription}>
                            Confirm recorded or canceled payment transactions.
                          </p>
                        </div>
                      </div>
                    </div>
                  </section>
                </aside>
              </div>
            </div>
          ) : null}

          {activeProfileTab === "employee_setup" ? (
            <div style={styles.profileTabPanel}>
              <div style={styles.employeeSetupTopGrid}>
                <PayrollPayRateCard
                  companyId={companyId}
                  userId={member.user_id}
                  activePayRate={payRate}
                  onPayRateSaved={setPayRate}
                />

                <MemberWorkTimeModeCard
                  companyId={companyId}
                  userId={member.user_id}
                  workTimeMode={member.work_time_mode}
                  hasSavedSchedule={schedule.length > 0}
                  onWorkTimeModeSaved={(workTimeMode) => {
                    setMember((current) =>
                      current
                        ? {
                            ...current,
                            work_time_mode: workTimeMode,
                          }
                        : current
                    );

                    if (workTimeMode === "scheduled" && schedule.length === 0) {
                      window.setTimeout(() => {
                        document
                          .getElementById("employee-weekly-schedule")
                          ?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          });
                      }, 0);
                    }
                  }}
                  onConfigureSchedule={() => {
                    document
                      .getElementById("employee-weekly-schedule")
                      ?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      });
                  }}
                />
              </div>

              {member.work_time_mode === "scheduled" ? (
                <MemberWorkScheduleCard
                  companyId={companyId}
                  userId={member.user_id}
                  schedule={schedule}
                  onScheduleSaved={setSchedule}
                />
              ) : null}
            </div>
          ) : null}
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

function PaymentRangeSummaryCard({
  balance,
  currencyCode,
  startDate,
  endDate,
}: {
  balance: PaymentRangeBalanceRow | null;
  currencyCode: string;
  startDate: string;
  endDate: string;
}) {
  if (!balance || Number(balance.approved_batch_count) <= 0) {
    return null;
  }

  return (
    <section
      style={{
        ...styles.card,
        marginTop: 16,
      }}
    >
      <div style={styles.approvalHeader}>
        <div>
          <p style={styles.eyebrow}>Payment Range Summary</p>
          <h2 style={styles.approvalTitle}>
            Approved totals for this period
          </h2>
          <p style={{ ...styles.muted, marginTop: 6 }}>
            {formatDate(startDate)} – {formatDate(endDate)}
          </p>
        </div>

        <span style={styles.successPill}>
          {balance.payment_status.replaceAll("_", " ")}
        </span>
      </div>

      <div style={styles.approvalMetrics}>
        <ApprovalMetric
          label="Approved batches"
          value={String(balance.approved_batch_count)}
        />
        <ApprovalMetric
          label="Approved hours"
          value={formatHours(balance.approved_hours)}
        />
        <ApprovalMetric
          label="Approved amount"
          value={formatMoney(
            balance.approved_amount,
            currencyCode
          )}
        />
        <ApprovalMetric
          label="Amount paid"
          value={formatMoney(
            balance.amount_paid,
            currencyCode
          )}
        />
        <ApprovalMetric
          label="Balance due"
          value={formatMoney(
            balance.balance_due,
            currencyCode
          )}
        />
      </div>

      <p style={styles.approvalNote}>
        These totals combine every approved payment batch for the selected
        employee and date range.
      </p>
    </section>
  );
}


function PaymentBatchList({
  approvals,
  selectedPaymentPeriodId,
  onSelectPaymentPeriod,
}: {
  approvals: PaymentPeriodBalanceRow[];
  selectedPaymentPeriodId: string | null;
  onSelectPaymentPeriod: (paymentPeriodId: string) => void;
}) {
  if (approvals.length === 0) {
    return null;
  }

  return (
    <section
      style={{
        ...styles.card,
        marginTop: 16,
      }}
    >
      <div style={styles.approvalHeader}>
        <div>
          <p style={styles.eyebrow}>Payment Batches</p>
          <h2 style={styles.approvalTitle}>
            Approved batches in this period
          </h2>
          <p style={{ ...styles.muted, marginTop: 6 }}>
            Each batch keeps its own approved amount, payments, and balance.
          </p>
        </div>

        <span style={styles.neutralPill}>
          {approvals.length} batch
          {approvals.length === 1 ? "" : "es"}
        </span>
      </div>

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
            minWidth: 780,
            borderCollapse: "collapse",
          }}
        >
          <thead>
            <tr style={{ background: MR_THEME.colors.cardBgSoft }}>
              {[
                "Select",
                "Approved at",
                "Hours",
                "Approved",
                "Paid",
                "Balance",
                "Status",
              ].map((label) => (
                <th
                  key={label}
                  style={styles.paymentHistoryHeadCell}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {approvals.map((approval, index) => {
              const selected =
                approval.payment_period_id === selectedPaymentPeriodId;

              const selectable =
                Number(approval.balance_due) > 0;

              return (
              <tr
                key={approval.payment_period_id}
                style={{
                  background: selected
                    ? MR_THEME.colors.cardBgSoft
                    : undefined,
                }}
              >
                <td
                  style={{
                    ...historyCellStyle,
                    width: 72,
                    textAlign: "center",
                  }}
                >
                  <input
                    type="radio"
                    name="selected-payment-batch"
                    checked={selected}
                    disabled={!selectable}
                    onChange={() =>
                      onSelectPaymentPeriod(
                        approval.payment_period_id
                      )
                    }
                    aria-label={`Select payment batch approved ${
                      approval.approved_at
                        ? new Intl.DateTimeFormat("en-CA", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          }).format(new Date(approval.approved_at))
                        : "without date"
                    }`}
                    style={{
                      width: 17,
                      height: 17,
                      cursor: selectable
                        ? "pointer"
                        : "not-allowed",
                    }}
                  />
                </td>

                <td style={historyCellStyle}>
                  <strong>
                    {approval.approved_at
                      ? new Intl.DateTimeFormat("en-CA", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        }).format(new Date(approval.approved_at))
                      : "—"}
                  </strong>
                  {index === 0 ? (
                    <span
                      style={{
                        ...styles.neutralPill,
                        marginLeft: 8,
                      }}
                    >
                      Latest
                    </span>
                  ) : null}
                </td>

                <td style={historyCellStyle}>
                  {formatHours(approval.approved_hours)}
                </td>

                <td style={historyCellStyle}>
                  {formatMoney(
                    approval.approved_amount,
                    approval.currency_code
                  )}
                </td>

                <td style={historyCellStyle}>
                  {formatMoney(
                    approval.amount_paid,
                    approval.currency_code
                  )}
                </td>

                <td
                  style={{
                    ...historyCellStyle,
                    fontWeight: 850,
                  }}
                >
                  {formatMoney(
                    approval.balance_due,
                    approval.currency_code
                  )}
                </td>

                <td style={historyCellStyle}>
                  <span
                    style={{
                      ...styles.statusPill,
                      ...(approval.payment_status === "paid"
                        ? styles.successPill
                        : Number(approval.balance_due) > 0
                          ? styles.warningPill
                          : styles.neutralPill),
                    }}
                  >
                    {approval.payment_status.replaceAll("_", " ")}
                  </span>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p style={styles.approvalNote}>
        Select any batch with a remaining balance to review it in the payment
        form below. Fully paid batches cannot be selected.
      </p>
    </section>
  );
}


function PaymentApprovalCard({
  summary,
  approval,
  approvalShifts,
  transactions,
  loading,
  saving,
  successMessage,
  errorMessage,
  startDate,
  endDate,
  companyTimezone,
  recordingEnabled,
  onRecordPayment,
  onVoidPayment,
}: {
  summary: PayrollV1Row | null;
  approval: PaymentPeriodBalanceRow | null;
  approvalShifts: EmployeePaymentApprovalShiftRow[];
  transactions: EmployeePaymentTransactionRow[];
  loading: boolean;
  saving: boolean;
  successMessage: string | null;
  errorMessage: string | null;
  startDate: string;
  endDate: string;
  companyTimezone: string;
  recordingEnabled: boolean;
  onRecordPayment: (input: {
    amount: number;
    paymentDate: string;
    paymentMethod:
      | "cash"
      | "e_transfer"
      | "cheque"
      | "bank_transfer"
      | "other";
    reference: string;
    notes: string;
  }) => Promise<void>;
  onVoidPayment: (input: {
    paymentTransactionId: string;
    voidReason: string;
  }) => Promise<void>;
}) {
  const hasOpenShift = summary?.flags.includes("Open shift") ?? false;
  const hasLongShift = summary?.flags.includes("Long shift") ?? false;
  const hasMissingRate = summary?.flags.includes("Missing rate") ?? false;
  const hasValidHours = Number(summary?.worked_hours ?? 0) > 0;

  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(() =>
    toDateInputValue(new Date())
  );
  const [paymentMethod, setPaymentMethod] = useState<
    "cash" | "e_transfer" | "cheque" | "bank_transfer" | "other"
  >("e_transfer");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [isRecordingPayment, setIsRecordingPayment] = useState(false);
  const [recordPaymentMessage, setRecordPaymentMessage] =
    useState<string | null>(null);
  const [recordPaymentError, setRecordPaymentError] =
    useState<string | null>(null);

  useEffect(() => {
    setRecordPaymentMessage(null);
    setRecordPaymentError(null);

    if (!approval || Number(approval.balance_due) <= 0) {
      setPaymentAmount("");
      return;
    }

    setPaymentAmount(Number(approval.balance_due).toFixed(2));
  }, [approval?.payment_period_id, approval?.balance_due]);

  const canApproveFromShiftHistory =
    !approval &&
    hasValidHours &&
    !hasMissingRate;

  let unavailableMessage =
    "No valid closed hours are available to approve for this period.";

  if (hasOpenShift && hasLongShift) {
    unavailableMessage =
      "Resolve the open shift and review the long shift before approving this employee payment.";
  } else if (hasOpenShift) {
    unavailableMessage =
      "Resolve the open shift before approving this employee payment.";
  } else if (hasLongShift) {
    unavailableMessage =
      "Review the long shift before approving this employee payment.";
  } else if (hasMissingRate) {
    unavailableMessage =
      "Set an hourly rate before approving this employee payment.";
  }

  const submitRecordedPayment = async () => {
    if (!approval) return;

    const amount = Number(paymentAmount);

    setIsRecordingPayment(true);
    setRecordPaymentMessage(null);
    setRecordPaymentError(null);

    try {
      await onRecordPayment({
        amount,
        paymentDate,
        paymentMethod,
        reference: paymentReference,
        notes: paymentNotes,
      });

      setRecordPaymentMessage("Payment recorded successfully.");
      setPaymentReference("");
      setPaymentNotes("");
    } catch (error) {
      setRecordPaymentError(getErrorMessage(error));
    } finally {
      setIsRecordingPayment(false);
    }
  };

  return (
    <section style={styles.approvalCard}>
      <div style={styles.approvalHeader}>
        <div>
          <p style={styles.eyebrow}>Selected Batch</p>
          <h2 style={styles.approvalTitle}>
            {approval
              ? "Payment details"
              : "No approved payment for this period"}
          </h2>
          <p style={{ ...styles.muted, marginTop: 6 }}>
            {formatDate(startDate)} – {formatDate(endDate)}
          </p>
        </div>

        <span
          style={{
            ...styles.statusPill,
            ...(approval
              ? styles.successPill
              : canApproveFromShiftHistory
                ? styles.neutralPill
                : styles.warningPill),
          }}
        >
          {approval
            ? approval.payment_status.replaceAll("_", " ")
            : "Not approved"}
        </span>
      </div>

      {successMessage ? (
        <div style={styles.approvalSuccess}>{successMessage}</div>
      ) : null}

      {errorMessage ? (
        <div style={styles.approvalError}>{errorMessage}</div>
      ) : null}

      {loading ? (
        <p style={styles.muted}>Loading payment approval...</p>
      ) : approval ? (
        <>
          <div style={styles.approvalMetrics}>
            <ApprovalMetric
              label="Approved hours"
              value={formatHours(approval.approved_hours)}
            />
            <ApprovalMetric
              label="Approved amount"
              value={formatMoney(
                approval.approved_amount,
                approval.currency_code
              )}
            />
            <ApprovalMetric
              label="Amount paid"
              value={formatMoney(
                approval.amount_paid,
                approval.currency_code
              )}
            />
            <ApprovalMetric
              label="Balance due"
              value={formatMoney(
                approval.balance_due,
                approval.currency_code
              )}
            />
          </div>

          <p style={styles.approvalNote}>
            These frozen values belong to the selected approval batch.
            Payments are recorded against its remaining balance.
          </p>

          {Number(approval.balance_due) > 0 ? (
            <div style={styles.recordPaymentPanel}>
              <div style={styles.recordPaymentHeader}>
                <div>
                  <p style={styles.cardLabel}>Record Payment</p>
                  <h3 style={styles.recordPaymentTitle}>
                    Add a full or partial payment
                  </h3>
                  <p style={styles.cardDetail}>
                    This records the payment only. It does not transfer money.
                  </p>
                </div>

                <span style={styles.neutralPill}>
                  {formatMoney(
                    approval.balance_due,
                    approval.currency_code
                  )}{" "}
                  due
                </span>
              </div>

              {recordPaymentMessage ? (
                <div style={styles.approvalSuccess}>
                  {recordPaymentMessage}
                </div>
              ) : null}

              {recordPaymentError ? (
                <div style={styles.approvalError}>
                  {recordPaymentError}
                </div>
              ) : null}

              <div style={styles.recordPaymentGrid}>
                <label style={styles.formField}>
                  <span style={styles.formLabel}>Amount</span>
                  <input
                    type="number"
                    min="0.01"
                    max={Number(approval.balance_due)}
                    step="0.01"
                    value={paymentAmount}
                    onFocus={() => {
                      if (
                        paymentAmount ===
                        String(Number(approval.balance_due).toFixed(2))
                      ) {
                        setPaymentAmount("");
                      }
                    }}
                    onChange={(event) =>
                      setPaymentAmount(event.target.value)
                    }
                    style={styles.formControl}
                  />
                </label>

                <label style={styles.formField}>
                  <span style={styles.formLabel}>Payment date</span>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(event) =>
                      setPaymentDate(event.target.value)
                    }
                    style={styles.formControl}
                  />
                </label>

                <label style={styles.formField}>
                  <span style={styles.formLabel}>Method</span>
                  <select
                    value={paymentMethod}
                    onChange={(event) =>
                      setPaymentMethod(
                        event.target.value as
                          | "cash"
                          | "e_transfer"
                          | "cheque"
                          | "bank_transfer"
                          | "other"
                      )
                    }
                    style={styles.formControl}
                  >
                    <option value="e_transfer">E-transfer</option>
                    <option value="cash">Cash</option>
                    <option value="cheque">Cheque</option>
                    <option value="bank_transfer">Bank transfer</option>
                    <option value="other">Other</option>
                  </select>
                </label>

                <label style={styles.formField}>
                  <span style={styles.formLabel}>
                    Reference — optional
                  </span>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(event) =>
                      setPaymentReference(event.target.value)
                    }
                    placeholder="Confirmation or cheque number"
                    style={styles.formControl}
                  />
                </label>
              </div>

              <label style={{ ...styles.formField, marginTop: 12 }}>
                <span style={styles.formLabel}>Notes — optional</span>
                <textarea
                  value={paymentNotes}
                  onChange={(event) =>
                    setPaymentNotes(event.target.value)
                  }
                  rows={2}
                  placeholder="Internal payment note"
                  style={{
                    ...styles.formControl,
                    minHeight: 64,
                    paddingTop: 10,
                    resize: "vertical",
                  }}
                />
              </label>

              <div style={styles.recordPaymentActions}>
                <p style={styles.approvalActionText}>
                  The database prevents payments above the approved balance.
                </p>

                <button
                  type="button"
                  onClick={() => void submitRecordedPayment()}
                  disabled={
                    !recordingEnabled ||
                    isRecordingPayment ||
                    !paymentDate ||
                    !Number.isFinite(Number(paymentAmount)) ||
                    Number(paymentAmount) <= 0 ||
                    Number(paymentAmount) > Number(approval.balance_due)
                  }
                  style={{
                    ...styles.primaryButton,
                    opacity:
                      !recordingEnabled ||
                      isRecordingPayment ||
                      !paymentDate ||
                      !Number.isFinite(Number(paymentAmount)) ||
                      Number(paymentAmount) <= 0 ||
                      Number(paymentAmount) >
                        Number(approval.balance_due)
                        ? 0.55
                        : 1,
                  }}
                >
                  {!recordingEnabled
                    ? "Payment selection ready"
                    : isRecordingPayment
                      ? "Recording..."
                      : "Record Payment"}
                </button>
              </div>
            </div>
          ) : (
            <div style={styles.paidPanel}>
              <strong>Payment completed</strong>
              <p style={styles.approvalActionText}>
                The approved amount has been fully recorded as paid.
              </p>
            </div>
          )}

          <ApprovedShiftAudit
            shifts={approvalShifts}
            currencyCode={approval.currency_code}
            companyTimezone={companyTimezone}
          />

          <PaymentTransactionHistory
            transactions={transactions}
            saving={saving}
            onVoidPayment={onVoidPayment}
          />
        </>
      ) : (
        <div style={styles.paymentEmptyState}>
          <div>
            <strong style={styles.paymentEmptyTitle}>
              Employee hours must be approved first
            </strong>

            <p style={styles.paymentEmptyText}>
              Approve employee hours in Review Hours before recording a
              payment for this period.
            </p>
          </div>

          {hasOpenShift || hasLongShift || hasMissingRate ? (
            <div style={styles.paymentEmptyNotice}>
              {unavailableMessage}
            </div>
          ) : canApproveFromShiftHistory ? (
            <div style={styles.paymentEmptyNotice}>
              Ready hours are available in Review Hours.
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function ApprovedShiftAudit({
  shifts,
  currencyCode,
  companyTimezone,
}: {
  shifts: EmployeePaymentApprovalShiftRow[];
  currencyCode: string;
  companyTimezone: string;
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  const totalApprovedHours = shifts.reduce(
    (total, shift) => total + Number(shift.approved_hours),
    0
  );

  const adjustedShiftCount = shifts.filter(
    (shift) => shift.approval_mode === "adjusted_time"
  ).length;

  return (
    <div
      style={{
        marginTop: 18,
        padding: 16,
        border: `1px solid ${MR_THEME.colors.border}`,
        borderRadius: MR_THEME.radius.control,
        background: MR_THEME.colors.cardBg,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <p style={styles.cardLabel}>Approved Time</p>

          <h3 style={styles.recordPaymentTitle}>
            {formatHours(totalApprovedHours)} across {shifts.length} shift
            {shifts.length === 1 ? "" : "s"}
          </h3>

          <p style={styles.cardDetail}>
            {adjustedShiftCount > 0
              ? `${adjustedShiftCount} shift${
                  adjustedShiftCount === 1 ? " includes" : "s include"
                } an approved time adjustment.`
              : "The approved time used to calculate this payment."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((current) => !current)}
          aria-expanded={isExpanded}
          style={styles.secondaryButton}
        >
          {isExpanded ? "Hide approved time" : "View approved time"}
        </button>
      </div>

      {isExpanded ? (
        <div
          style={{
            display: "grid",
            gap: 12,
            marginTop: 16,
            paddingTop: 16,
            borderTop: `1px solid ${MR_THEME.colors.border}`,
          }}
        >
          {shifts.length === 0 ? (
            <p style={styles.muted}>
              No approved shift details were found for this payment.
            </p>
          ) : (
            shifts.map((shift) => {
              const adjusted =
                shift.approval_mode === "adjusted_time";

              return (
                <article
                  key={shift.payment_period_shift_id}
                  style={{
                    padding: 14,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    borderRadius: MR_THEME.radius.control,
                    background: MR_THEME.colors.cardBgSoft,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap",
                      marginBottom: 12,
                    }}
                  >
                    <div>
                      <strong>
                        {formatShiftDate(
                          shift.original_check_in_at,
                          companyTimezone
                        )}
                      </strong>

                      <p
                        style={{
                          ...styles.muted,
                          marginTop: 4,
                          fontSize: 13,
                        }}
                      >
                        Approved by {shift.approved_by_name}
                      </p>
                    </div>

                    <span
                      style={{
                        ...styles.statusPill,
                        ...(adjusted
                          ? styles.warningPill
                          : styles.successPill),
                      }}
                    >
                      {adjusted
                        ? "Time adjusted"
                        : "Recorded time"}
                    </span>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(180px, 1fr))",
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        padding: 12,
                        borderRadius: MR_THEME.radius.control,
                        background: MR_THEME.colors.cardBg,
                      }}
                    >
                      <p style={styles.cardLabel}>
                        Recorded time
                      </p>
                      <strong>
                        {formatShiftTime(
                          shift.original_check_in_at,
                          companyTimezone
                        )}{" "}
                        –{" "}
                        {formatShiftTime(
                          shift.original_check_out_at,
                          companyTimezone
                        )}
                      </strong>
                      <p
                        style={{
                          ...styles.muted,
                          marginTop: 4,
                          fontSize: 13,
                        }}
                      >
                        {formatHours(shift.original_hours)}
                      </p>
                    </div>

                    <div
                      style={{
                        padding: 12,
                        borderRadius: MR_THEME.radius.control,
                        background: MR_THEME.colors.cardBg,
                      }}
                    >
                      <p style={styles.cardLabel}>
                        Approved time
                      </p>
                      <strong>
                        {formatShiftTime(
                          shift.approved_check_in_at,
                          companyTimezone
                        )}{" "}
                        –{" "}
                        {formatShiftTime(
                          shift.approved_check_out_at,
                          companyTimezone
                        )}
                      </strong>
                      <p
                        style={{
                          ...styles.muted,
                          marginTop: 4,
                          fontSize: 13,
                        }}
                      >
                        {formatHours(shift.approved_hours)}
                      </p>
                    </div>

                    <div
                      style={{
                        padding: 12,
                        borderRadius: MR_THEME.radius.control,
                        background: MR_THEME.colors.cardBg,
                      }}
                    >
                      <p style={styles.cardLabel}>Amount</p>
                      <strong>
                        {formatMoney(
                          shift.approved_amount,
                          shift.currency_code || currencyCode
                        )}
                      </strong>
                      <p
                        style={{
                          ...styles.muted,
                          marginTop: 4,
                          fontSize: 13,
                        }}
                      >
                        {formatMoney(
                          shift.hourly_rate,
                          shift.currency_code || currencyCode
                        )}{" "}
                        per hour
                      </p>
                    </div>
                  </div>

                  {adjusted && shift.adjustment_reason ? (
                    <div
                      style={{
                        marginTop: 12,
                        padding: "10px 12px",
                        borderLeft: `3px solid ${MR_THEME.colors.warning}`,
                        borderRadius: MR_THEME.radius.control,
                        background: "#fff8e6",
                      }}
                    >
                      <strong style={{ fontSize: 13 }}>
                        Why the time was adjusted
                      </strong>
                      <p
                        style={{
                          margin: "4px 0 0",
                          color: MR_THEME.colors.textPrimary,
                          fontSize: 14,
                          lineHeight: 1.5,
                        }}
                      >
                        {shift.adjustment_reason}
                      </p>
                    </div>
                  ) : null}

                  <p
                    style={{
                      ...styles.muted,
                      marginTop: 10,
                      fontSize: 12,
                    }}
                  >
                    Approved{" "}
                    {new Intl.DateTimeFormat("en-CA", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(shift.approved_at))}
                  </p>
                </article>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}

function PaymentTransactionHistory({
  transactions,
  saving,
  onVoidPayment,
}: {
  transactions: EmployeePaymentTransactionRow[];
  saving: boolean;
  onVoidPayment: (input: {
    paymentTransactionId: string;
    voidReason: string;
  }) => Promise<void>;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [voidingPaymentId, setVoidingPaymentId] =
    useState<string | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidError, setVoidError] = useState<string | null>(null);

  const voidedCount = transactions.filter(
    (transaction) => Boolean(transaction.voided_at)
  ).length;

  const activeCount = transactions.length - voidedCount;

  const beginVoidingPayment = (paymentTransactionId: string) => {
    setVoidingPaymentId(paymentTransactionId);
    setVoidReason("");
    setVoidError(null);
  };

  const cancelVoidingPayment = () => {
    setVoidingPaymentId(null);
    setVoidReason("");
    setVoidError(null);
  };

  const submitVoidPayment = async (
    paymentTransactionId: string
  ) => {
    const reason = voidReason.trim();

    if (!reason) {
      setVoidError("Enter a reason for voiding this payment.");
      return;
    }

    setVoidError(null);

    try {
      await onVoidPayment({
        paymentTransactionId,
        voidReason: reason,
      });

      setVoidingPaymentId(null);
      setVoidReason("");
    } catch (error) {
      setVoidError(getErrorMessage(error));
    }
  };

  return (
    <div
      style={{
        marginTop: 18,
        padding: 16,
        border: `1px solid ${MR_THEME.colors.border}`,
        borderRadius: MR_THEME.radius.control,
        background: MR_THEME.colors.cardBg,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <p style={styles.cardLabel}>Payment History</p>

          <h3 style={styles.recordPaymentTitle}>
            {transactions.length === 0
              ? "No payments recorded yet"
              : `${transactions.length} payment record${
                  transactions.length === 1 ? "" : "s"
                }`}
          </h3>

          <p style={styles.cardDetail}>
            {transactions.length === 0
              ? "Payments recorded for this batch will appear here."
              : activeCount === 0 && voidedCount > 0
                ? `${voidedCount} canceled payment${
                    voidedCount === 1 ? "" : "s"
                  }`
                : voidedCount === 0
                  ? `${activeCount} recorded payment${
                      activeCount === 1 ? "" : "s"
                    }`
                  : `${activeCount} recorded · ${voidedCount} canceled`}
          </p>
        </div>

        {transactions.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setIsExpanded((current) => !current);
              setVoidingPaymentId(null);
              setVoidReason("");
              setVoidError(null);
            }}
            aria-expanded={isExpanded}
            style={styles.secondaryButton}
          >
            {isExpanded
              ? "Hide payment history"
              : "View payment history"}
          </button>
        ) : null}
      </div>

      {isExpanded && transactions.length > 0 ? (
        <div
          style={{
            display: "grid",
            gap: 12,
            marginTop: 16,
            paddingTop: 16,
            borderTop: `1px solid ${MR_THEME.colors.border}`,
          }}
        >
          {transactions.map((transaction) => {
            const isVoided = Boolean(transaction.voided_at);
            const isVoiding =
              voidingPaymentId ===
              transaction.payment_transaction_id;

            return (
              <article
                key={transaction.payment_transaction_id}
                style={{
                  padding: 16,
                  border: `1px solid ${MR_THEME.colors.border}`,
                  borderRadius: MR_THEME.radius.control,
                  background: isVoided
                    ? MR_THEME.colors.cardBgSoft
                    : MR_THEME.colors.cardBg,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 14,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <p style={styles.cardLabel}>Payment</p>

                    <h4
                      style={{
                        margin: "5px 0 0",
                        fontSize: 20,
                        lineHeight: 1.2,
                        fontWeight: 850,
                        textDecoration: isVoided
                          ? "line-through"
                          : "none",
                        opacity: isVoided ? 0.65 : 1,
                      }}
                    >
                      {formatMoney(
                        transaction.amount,
                        transaction.currency_code
                      )}
                    </h4>

                    <p
                      style={{
                        ...styles.cardDetail,
                        marginTop: 6,
                      }}
                    >
                      {formatDate(transaction.payment_date)} ·{" "}
                      {formatPaymentMethod(
                        transaction.payment_method
                      )}
                    </p>
                  </div>

                  <span
                    style={{
                      ...styles.statusPill,
                      ...(isVoided
                        ? styles.warningPill
                        : styles.successPill),
                    }}
                  >
                    {isVoided ? "Canceled" : "Recorded"}
                  </span>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: 10,
                    marginTop: 14,
                  }}
                >
                  <div
                    style={{
                      padding: 12,
                      borderRadius: MR_THEME.radius.control,
                      background: MR_THEME.colors.cardBgSoft,
                    }}
                  >
                    <p style={styles.cardLabel}>Reference</p>
                    <p
                      style={{
                        margin: "5px 0 0",
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 14,
                        lineHeight: 1.45,
                      }}
                    >
                      {transaction.reference || "Not provided"}
                    </p>
                  </div>

                  <div
                    style={{
                      padding: 12,
                      borderRadius: MR_THEME.radius.control,
                      background: MR_THEME.colors.cardBgSoft,
                    }}
                  >
                    <p style={styles.cardLabel}>Recorded by</p>
                    <p
                      style={{
                        margin: "5px 0 0",
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 14,
                        lineHeight: 1.45,
                      }}
                    >
                      {transaction.recorded_by_name}
                    </p>
                  </div>

                  <div
                    style={{
                      padding: 12,
                      borderRadius: MR_THEME.radius.control,
                      background: MR_THEME.colors.cardBgSoft,
                    }}
                  >
                    <p style={styles.cardLabel}>Notes</p>
                    <p
                      style={{
                        margin: "5px 0 0",
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 14,
                        lineHeight: 1.45,
                      }}
                    >
                      {transaction.notes || "No notes"}
                    </p>
                  </div>
                </div>

                {isVoided && transaction.voided_at ? (
                  <div
                    style={{
                      marginTop: 14,
                      padding: 12,
                      borderLeft: `3px solid ${MR_THEME.colors.warning}`,
                      borderRadius: MR_THEME.radius.control,
                      background: "#fff8e6",
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>
                      Payment cancellation details
                    </strong>

                    <p
                      style={{
                        margin: "6px 0 0",
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 14,
                        lineHeight: 1.5,
                      }}
                    >
                      Canceled by{" "}
                      {transaction.voided_by_name ||
                        "Company administrator"}
                    </p>

                    <p
                      style={{
                        margin: "3px 0 0",
                        color: MR_THEME.colors.textSecondary,
                        fontSize: 13,
                        lineHeight: 1.45,
                      }}
                    >
                      {new Intl.DateTimeFormat("en-CA", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(transaction.voided_at))}
                    </p>

                    <p
                      style={{
                        margin: "6px 0 0",
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 14,
                        lineHeight: 1.5,
                      }}
                    >
                      Reason: {transaction.void_reason || "Not provided"}
                    </p>
                  </div>
                ) : null}

                {!isVoided && !isVoiding ? (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      marginTop: 14,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        beginVoidingPayment(
                          transaction.payment_transaction_id
                        )
                      }
                      disabled={saving}
                      style={{
                        ...styles.secondaryButton,
                        color: "#b42318",
                        borderColor: "#f3b4ad",
                        opacity: saving ? 0.65 : 1,
                        cursor: saving
                          ? "not-allowed"
                          : "pointer",
                      }}
                    >
                      Cancel payment
                    </button>
                  </div>
                ) : null}

                {isVoiding ? (
                  <div
                    style={{
                      display: "grid",
                      gap: 12,
                      marginTop: 14,
                      padding: 14,
                      borderRadius: MR_THEME.radius.control,
                      background: "#fff8f7",
                    }}
                  >
                    <div>
                      <strong style={{ color: "#991b1b" }}>
                        Cancel recorded payment
                      </strong>

                      <p
                        style={{
                          margin: "5px 0 0",
                          color: MR_THEME.colors.textSecondary,
                          fontSize: 13,
                          lineHeight: 1.45,
                        }}
                      >
                        The original payment will remain visible,
                        but it will no longer count toward the paid
                        balance.
                      </p>
                    </div>

                    <label
                      style={{
                        display: "grid",
                        gap: 6,
                        color: MR_THEME.colors.textPrimary,
                        fontSize: 13,
                        fontWeight: 750,
                      }}
                    >
                      Reason for cancellation
                      <textarea
                        value={voidReason}
                        onChange={(event) => {
                          setVoidReason(event.target.value);
                          setVoidError(null);
                        }}
                        rows={3}
                        placeholder="Explain why this payment must be canceled."
                        disabled={saving}
                        style={{
                          width: "100%",
                          padding: "10px 12px",
                          border: `1px solid ${
                            voidError
                              ? "#fca5a5"
                              : MR_THEME.colors.borderStrong
                          }`,
                          borderRadius:
                            MR_THEME.radius.control,
                          background:
                            MR_THEME.colors.cardBg,
                          color:
                            MR_THEME.colors.textPrimary,
                          font: "inherit",
                          resize: "vertical",
                          boxSizing: "border-box",
                        }}
                      />
                    </label>

                    {voidError ? (
                      <div style={styles.approvalError}>
                        {voidError}
                      </div>
                    ) : null}

                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void submitVoidPayment(
                            transaction.payment_transaction_id
                          )
                        }
                        disabled={saving}
                        style={{
                          ...styles.primaryButton,
                          background: "#b42318",
                          opacity: saving ? 0.65 : 1,
                          cursor: saving
                            ? "not-allowed"
                            : "pointer",
                        }}
                      >
                        {saving
                          ? "Canceling..."
                          : "Confirm cancellation"}
                      </button>

                      <button
                        type="button"
                        onClick={cancelVoidingPayment}
                        disabled={saving}
                        style={{
                          ...styles.secondaryButton,
                          opacity: saving ? 0.65 : 1,
                          cursor: saving
                            ? "not-allowed"
                            : "pointer",
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function ApprovalMetric({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div style={styles.approvalMetric}>
      <p style={styles.cardLabel}>{label}</p>
      <p style={styles.approvalMetricValue}>{value}</p>
    </div>
  );
}

function PaymentShiftHistoryCard({
  loading,
  shifts,
  approvedShiftIds,
  approvedShiftSnapshots,
  hourlyRate,
  currencyCode,
  startDate,
  endDate,
  companyTimezone,
  workTimeMode,
  scheduleRows,
  savingApproval,
  approvalError,
  onClearApprovalError,
  onApproveRecordedShifts,
  onAdjustAndApproveShift,
  onCorrectShift,
}: {
  loading: boolean;
  shifts: ShiftRow[];
  approvedShiftIds: Set<string>;
  approvedShiftSnapshots: Map<string, ApprovedShiftSnapshot>;
  hourlyRate: number | null;
  currencyCode: string;
  startDate: string;
  endDate: string;
  companyTimezone: string;
  workTimeMode: WorkTimeMode;
  scheduleRows: PayrollScheduleInput[];
  savingApproval: boolean;
  approvalError: string | null;
  onClearApprovalError: () => void;
  onApproveRecordedShifts: (shiftIds: string[]) => Promise<void>;
  onAdjustAndApproveShift: (input: {
    shiftId: string;
    approvedCheckInAt: string;
    approvedCheckOutAt: string;
    adjustmentReason: string;
  }) => Promise<void>;
  onCorrectShift: (input: {
    shiftId: string;
    correctedCheckInAt: string;
    correctedCheckOutAt: string;
    correctionReason: string;
  }) => Promise<void>;
}) {
  const bounds = getCompanyDateRangeBounds(
    startDate,
    endDate,
    companyTimezone
  );

  const [selectedShiftIds, setSelectedShiftIds] = useState<Set<string>>(
    () => new Set()
  );
  const [adjustingShiftId, setAdjustingShiftId] =
    useState<string | null>(null);
  const [adjustedCheckInAt, setAdjustedCheckInAt] = useState("");
  const [adjustedCheckOutAt, setAdjustedCheckOutAt] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [adjustmentFormError, setAdjustmentFormError] =
    useState<string | null>(null);
  const [correctingShiftId, setCorrectingShiftId] =
    useState<string | null>(null);
  const [correctedCheckInAt, setCorrectedCheckInAt] = useState("");
  const [correctedCheckOutAt, setCorrectedCheckOutAt] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionFormError, setCorrectionFormError] =
    useState<string | null>(null);

  const selectableShiftIds = useMemo(() => {
    const nextIds = new Set<string>();

    for (const shift of shifts) {
      const open = !shift.check_out_at;
      const long = isLongShift(shift);
      const alreadyApproved = approvedShiftIds.has(shift.shift_id);
      const validHours = getShiftDurationHours(
        shift,
        bounds.start,
        bounds.endExclusive
      );

      const directApprovalAllowed =
        canApproveRecordedShiftDirectly({
          workTimeMode,
          shift,
          scheduleRows,
          companyTimezone,
        });

      if (
        !open &&
        !long &&
        !alreadyApproved &&
        validHours != null &&
        validHours > 0 &&
        hourlyRate != null &&
        directApprovalAllowed
      ) {
        nextIds.add(shift.shift_id);
      }
    }

    return nextIds;
  }, [
    approvedShiftIds,
    bounds.endExclusive,
    bounds.start,
    companyTimezone,
    hourlyRate,
    scheduleRows,
    shifts,
    workTimeMode,
  ]);

  useEffect(() => {
    setSelectedShiftIds((current) => {
      const next = new Set(
        [...current].filter((shiftId) =>
          selectableShiftIds.has(shiftId)
        )
      );

      if (
        next.size === current.size &&
        [...next].every((shiftId) => current.has(shiftId))
      ) {
        return current;
      }

      return next;
    });
  }, [selectableShiftIds]);

  const selectedTotals = useMemo(() => {
    let hours = 0;

    for (const shift of shifts) {
      if (!selectedShiftIds.has(shift.shift_id)) continue;

      const validHours = getShiftDurationHours(
        shift,
        bounds.start,
        bounds.endExclusive
      );

      if (validHours != null && validHours > 0) {
        hours += validHours;
      }
    }

    const roundedHours = Math.round(hours * 100) / 100;

    return {
      count: selectedShiftIds.size,
      hours: roundedHours,
      amount:
        hourlyRate != null
          ? Math.round(roundedHours * hourlyRate * 100) / 100
          : null,
    };
  }, [
    bounds.endExclusive,
    bounds.start,
    hourlyRate,
    selectedShiftIds,
    shifts,
  ]);

  const allSelectableSelected =
    selectableShiftIds.size > 0 &&
    [...selectableShiftIds].every((shiftId) =>
      selectedShiftIds.has(shiftId)
    );

  const toggleShiftSelection = (shiftId: string) => {
    if (!selectableShiftIds.has(shiftId)) return;

    setSelectedShiftIds((current) => {
      const next = new Set(current);

      if (next.has(shiftId)) {
        next.delete(shiftId);
      } else {
        next.add(shiftId);
      }

      return next;
    });
  };

  const openAdjustmentForm = (shift: ShiftRow) => {
    if (!shift.check_in_at || !shift.check_out_at) return;

    onClearApprovalError();
    setAdjustingShiftId(shift.shift_id);
    setAdjustedCheckInAt(
      toDateTimeLocalInputValue(shift.check_in_at)
    );
    setAdjustedCheckOutAt(
      toDateTimeLocalInputValue(shift.check_out_at)
    );
    setAdjustmentReason("");
    setAdjustmentFormError(null);
    setSelectedShiftIds(new Set());
  };

  const closeAdjustmentForm = () => {
    setAdjustingShiftId(null);
    setAdjustedCheckInAt("");
    setAdjustedCheckOutAt("");
    setAdjustmentReason("");
    setAdjustmentFormError(null);
  };

  const openCorrectionForm = (shift: ShiftRow) => {
    onClearApprovalError();
    setCorrectingShiftId(shift.shift_id);
    setCorrectedCheckInAt(
      shift.check_in_at
        ? toDateTimeLocalInputValue(shift.check_in_at)
        : ""
    );
    setCorrectedCheckOutAt(
      shift.check_out_at
        ? toDateTimeLocalInputValue(shift.check_out_at)
        : ""
    );
    setCorrectionReason("");
    setCorrectionFormError(null);
    setAdjustingShiftId(null);
    setSelectedShiftIds(new Set());
  };

  const closeCorrectionForm = () => {
    setCorrectingShiftId(null);
    setCorrectedCheckInAt("");
    setCorrectedCheckOutAt("");
    setCorrectionReason("");
    setCorrectionFormError(null);
  };

  const submitShiftCorrection = async () => {
    if (!correctingShiftId) return;

    setCorrectionFormError(null);

    try {
      await onCorrectShift({
        shiftId: correctingShiftId,
        correctedCheckInAt,
        correctedCheckOutAt,
        correctionReason,
      });

      closeCorrectionForm();
    } catch (error) {
      setCorrectionFormError(getErrorMessage(error));
    }
  };

  const submitAdjustedApproval = async () => {
    if (!adjustingShiftId) return;

    setAdjustmentFormError(null);

    try {
      await onAdjustAndApproveShift({
        shiftId: adjustingShiftId,
        approvedCheckInAt: adjustedCheckInAt,
        approvedCheckOutAt: adjustedCheckOutAt,
        adjustmentReason,
      });

      closeAdjustmentForm();
    } catch (error) {
      setAdjustmentFormError(getErrorMessage(error));
    }
  };

  const toggleAllSelectableShifts = () => {
    setSelectedShiftIds(
      allSelectableSelected
        ? new Set()
        : new Set(selectableShiftIds)
    );
  };

  return (
    <section
      id="shift-history"
      style={{
        ...styles.card,
        marginTop: 0,
        scrollMarginTop: 24,
      }}
    >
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
            Period: {formatDate(startDate)} – {formatDate(endDate)}
          </p>
        </div>

        <span style={styles.neutralPill}>
          {loading
            ? "Loading..."
            : `${shifts.length} shift${shifts.length === 1 ? "" : "s"}`}
        </span>
      </div>

      {!loading && shifts.length > 0 ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            marginBottom: 14,
            padding: "14px 16px",
            border: `1px solid ${MR_THEME.colors.border}`,
            borderRadius: MR_THEME.radius.control,
            background: MR_THEME.colors.cardBgSoft,
            flexWrap: "wrap",
          }}
        >
          <div>
            <strong>
              {selectedTotals.count} shift
              {selectedTotals.count === 1 ? "" : "s"} selected
            </strong>
            <p style={{ ...styles.muted, marginTop: 4, fontSize: 13 }}>
              {formatHours(selectedTotals.hours)} ·{" "}
              {selectedTotals.amount != null
                ? formatMoney(selectedTotals.amount, currencyCode)
                : "Set an hourly rate to calculate the amount"}
            </p>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
          <button
            type="button"
            onClick={toggleAllSelectableShifts}
            disabled={
              selectableShiftIds.size === 0 ||
              savingApproval
            }
            style={{
              ...styles.secondaryButton,
              minHeight: 38,
              opacity: selectableShiftIds.size === 0 ? 0.55 : 1,
              cursor:
                selectableShiftIds.size === 0
                  ? "not-allowed"
                  : "pointer",
            }}
          >
            {allSelectableSelected
              ? "Clear selection"
              : "Select ready shifts"}
          </button>

          <button
            type="button"
            onClick={() =>
              void onApproveRecordedShifts(
                [...selectedShiftIds]
              )
                .then(() => {
                  setSelectedShiftIds(new Set());
                })
                .catch(() => undefined)
            }
            disabled={
              selectedShiftIds.size === 0 ||
              savingApproval
            }
            style={{
              ...styles.primaryButton,
              minHeight: 38,
              opacity:
                selectedShiftIds.size === 0 ||
                savingApproval
                  ? 0.55
                  : 1,
              cursor:
                selectedShiftIds.size === 0 ||
                savingApproval
                  ? "not-allowed"
                  : "pointer",
            }}
          >
            {savingApproval
              ? "Approving..."
              : `Approve selected (${selectedShiftIds.size})`}
          </button>
          </div>
        </div>
      ) : null}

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
              minWidth: 700,
              borderCollapse: "collapse",
              tableLayout: "auto",
            }}
          >
            <thead>
              <tr style={{ background: MR_THEME.colors.cardBgSoft }}>
                {[
                  "Select",
                  "Date",
                  "Check-in",
                  "Check-out",
                  "Valid hours",
                  "Rate",
                  "Est. payment",
                  "Status",
                  "Actions",
                ].map((label) => (
                  <th
                    key={label}
                    style={{
                      padding: "10px 8px",
                      borderBottom: `1px solid ${MR_THEME.colors.border}`,
                      color: MR_THEME.colors.textMuted,
                      fontSize: 11,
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
                const openHours =
                  open && shift.check_in_at
                    ? (Date.now() -
                        new Date(shift.check_in_at).getTime()) /
                      1000 /
                      60 /
                      60
                    : 0;
                const staleOpen = open && openHours >= 24;
                const alreadyApproved = approvedShiftIds.has(
                  shift.shift_id
                );
                const approvedSnapshot =
                  approvedShiftSnapshots.get(shift.shift_id) ?? null;
                const validHours = getShiftDurationHours(
                  shift,
                  bounds.start,
                  bounds.endExclusive
                );

                const estimatedPayment =
                  validHours != null && hourlyRate != null
                    ? validHours * hourlyRate
                    : null;

                const scheduledBreakdown =
                  workTimeMode === "scheduled"
                    ? calculateScheduledShiftBreakdown(
                        shift,
                        scheduleRows,
                        companyTimezone
                      )
                    : null;

                const directApprovalAllowed =
                  canApproveRecordedShiftDirectly({
                    workTimeMode,
                    shift,
                    scheduleRows,
                    companyTimezone,
                  });

                const selectable =
                  !alreadyApproved &&
                  !open &&
                  !long &&
                  validHours != null &&
                  validHours > 0 &&
                  hourlyRate != null &&
                  directApprovalAllowed;

                const selected = selectedShiftIds.has(
                  shift.shift_id
                );

                const status = alreadyApproved
                  ? "Already approved"
                  : open
                    ? "Open — not selectable"
                    : long || validHours == null
                      ? "Review required"
                      : workTimeMode === "scheduled" &&
                          !directApprovalAllowed
                        ? "Adjust before approval"
                        : "Ready to approve";

                const displayedRate =
                  alreadyApproved && approvedSnapshot
                    ? approvedSnapshot.hourly_rate
                    : hourlyRate;

                const displayedCurrency =
                  alreadyApproved && approvedSnapshot
                    ? approvedSnapshot.currency_code
                    : currencyCode;

                const paymentValue =
                  alreadyApproved && approvedSnapshot
                    ? formatMoney(
                        approvedSnapshot.approved_amount,
                        approvedSnapshot.currency_code
                      )
                    : open
                      ? "Pending checkout"
                      : long
                        ? "Excluded"
                        : hourlyRate == null
                          ? "Rate not set"
                          : estimatedPayment != null
                            ? formatMoney(
                                estimatedPayment,
                                currencyCode
                              )
                            : "Unavailable";

                return (
                  <Fragment key={shift.shift_id}>
                  <tr
                    key={shift.shift_id}
                    style={{
                      background: selected
                        ? MR_THEME.colors.cardBgSoft
                        : undefined,
                    }}
                  >
                    <td
                      style={{
                        ...historyCellStyle,
                        width: 72,
                        textAlign: "center",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={!selectable}
                        onChange={() =>
                          toggleShiftSelection(shift.shift_id)
                        }
                        aria-label={`Select shift from ${formatShiftDate(
                          shift.check_in_at,
                          companyTimezone
                        )}`}
                        style={{
                          width: 17,
                          height: 17,
                          cursor: selectable
                            ? "pointer"
                            : "not-allowed",
                        }}
                      />
                    </td>
                    <td style={historyCellStyle}>
                      <strong>{formatShiftDate(
                        shift.check_in_at,
                        companyTimezone
                      )}</strong>
                    </td>
                    <td style={historyCellStyle}>
                      {formatShiftTime(
                        shift.check_in_at,
                        companyTimezone
                      )}
                    </td>
                    <td style={historyCellStyle}>
                      {open
                        ? "Running"
                        : formatShiftTime(
                            shift.check_out_at,
                            companyTimezone
                          )}
                    </td>
                    <td
                      style={{
                        ...historyCellStyle,
                        width: 145,
                        maxWidth: 165,
                        whiteSpace: "normal",
                      }}
                    >
                      {open
                        ? "Pending"
                        : long
                          ? "Excluded"
                          : validHours != null
                            ? (
                                <div>
                                  <strong>{formatHours(validHours)}</strong>
                                  {scheduledBreakdown ? (
                                    <div
                                      style={{
                                        marginTop: 4,
                                        fontSize: 11,
                                        color: MR_THEME.colors.textMuted,
                                        lineHeight: 1.45,
                                      }}
                                    >
                                      Within{" "}
                                      {formatHours(
                                        scheduledBreakdown.standard_hours
                                      )}
                                      {scheduledBreakdown.extra_hours > 0
                                        ? ` · Addl. ${formatHours(
                                            scheduledBreakdown.extra_hours
                                          )}`
                                        : ""}

                                    </div>
                                  ) : null}
                                </div>
                              )
                            : "—"}
                    </td>
                    <td
                      style={{
                        ...historyCellStyle,
                        width: 72,
                      }}
                    >
                      {displayedRate != null
                        ? formatMoney(
                            displayedRate,
                            displayedCurrency
                          )
                        : "Rate not set"}
                    </td>
                    <td
                      style={{
                        ...historyCellStyle,
                        width: 92,
                        fontWeight: 800,
                      }}
                    >
                      {paymentValue}
                    </td>
                    <td
                      style={{
                        ...historyCellStyle,
                        width: 116,
                      }}
                    >
                      <span
                        style={{
                          ...styles.statusPill,
                          ...(alreadyApproved
                            ? styles.neutralPill
                            : open || long || validHours == null
                              ? styles.warningPill
                              : styles.successPill),
                        }}
                      >
                        {status}
                      </span>
                    </td>

                    <td
                      style={{
                        ...historyCellStyle,
                        width: 118,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                          flexWrap: "nowrap",
                        }}
                      >
                        {!alreadyApproved &&
                        !open &&
                        !long &&
                        validHours != null &&
                        validHours > 0 &&
                        hourlyRate != null ? (
                          <button
                            type="button"
                            disabled={savingApproval}
                            onClick={() => openAdjustmentForm(shift)}
                            style={{
                              ...styles.secondaryButton,
                              minHeight: 30,
                              padding: "4px 8px",
                              fontSize: 12,
                              opacity: savingApproval ? 0.55 : 1,
                              cursor: savingApproval
                                ? "not-allowed"
                                : "pointer",
                            }}
                          >
                            Adjust
                          </button>
                        ) : null}

                        {!alreadyApproved &&
                        (staleOpen || !open) ? (
                          <button
                            type="button"
                            disabled={savingApproval}
                            onClick={() => openCorrectionForm(shift)}
                            style={{
                              ...styles.secondaryButton,
                              minHeight: 30,
                              padding: "4px 8px",
                              fontSize: 12,
                              opacity: savingApproval ? 0.55 : 1,
                              cursor: savingApproval
                                ? "not-allowed"
                                : "pointer",
                            }}
                          >
                            Correct
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>

                  {adjustingShiftId === shift.shift_id ? (
                    <tr key={`${shift.shift_id}-adjustment`}>
                      <td
                        colSpan={9}
                        style={{
                          padding: 16,
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          background: MR_THEME.colors.cardBgSoft,
                        }}
                      >
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns:
                              "repeat(auto-fit, minmax(210px, 1fr))",
                            gap: 14,
                          }}
                        >
                          <label
                            style={{
                              display: "grid",
                              gap: 7,
                              minWidth: 0,
                              color: MR_THEME.colors.textPrimary,
                              fontSize: 13,
                              fontWeight: 700,
                            }}
                          >
                            Approved check-in
                            <input
                              type="datetime-local"
                              value={adjustedCheckInAt}
                              onChange={(event) =>
                                setAdjustedCheckInAt(
                                  event.target.value
                                )
                              }
                              style={{
                                width: "100%",
                                minWidth: 0,
                                minHeight: 42,
                                padding: "9px 11px",
                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                borderRadius: MR_THEME.radius.control,
                                background: MR_THEME.colors.cardBg,
                                color: MR_THEME.colors.textPrimary,
                                fontSize: 14,
                                boxSizing: "border-box",
                              }}
                            />
                          </label>

                          <label
                            style={{
                              display: "grid",
                              gap: 7,
                              minWidth: 0,
                              color: MR_THEME.colors.textPrimary,
                              fontSize: 13,
                              fontWeight: 700,
                            }}
                          >
                            Approved check-out
                            <input
                              type="datetime-local"
                              value={adjustedCheckOutAt}
                              onChange={(event) =>
                                setAdjustedCheckOutAt(
                                  event.target.value
                                )
                              }
                              style={{
                                width: "100%",
                                minWidth: 0,
                                minHeight: 42,
                                padding: "9px 11px",
                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                borderRadius: MR_THEME.radius.control,
                                background: MR_THEME.colors.cardBg,
                                color: MR_THEME.colors.textPrimary,
                                fontSize: 14,
                                boxSizing: "border-box",
                              }}
                            />
                          </label>

                          <label
                            style={{
                              display: "grid",
                              gap: 7,
                              minWidth: 0,
                              color: MR_THEME.colors.textPrimary,
                              fontSize: 13,
                              fontWeight: 700,
                            }}
                          >
                            Adjustment reason
                            <input
                              type="text"
                              value={adjustmentReason}
                              onChange={(event) =>
                                setAdjustmentReason(
                                  event.target.value
                                )
                              }
                              placeholder="Explain why payable time changed"
                              style={{
                                width: "100%",
                                minWidth: 0,
                                minHeight: 42,
                                padding: "9px 11px",
                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                borderRadius: MR_THEME.radius.control,
                                background: MR_THEME.colors.cardBg,
                                color: MR_THEME.colors.textPrimary,
                                fontSize: 14,
                                boxSizing: "border-box",
                              }}
                            />
                          </label>
                        </div>

                        {adjustmentFormError ? (
                          <div
                            style={{
                              ...styles.approvalError,
                              marginTop: 12,
                            }}
                          >
                            {adjustmentFormError}
                          </div>
                        ) : null}

                        <div
                          style={{
                            display: "flex",
                            justifyContent: "flex-end",
                            gap: 10,
                            marginTop: 14,
                            flexWrap: "wrap",
                          }}
                        >
                          <button
                            type="button"
                            onClick={closeAdjustmentForm}
                            disabled={savingApproval}
                            style={styles.secondaryButton}
                          >
                            Cancel
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void submitAdjustedApproval()
                            }
                            disabled={
                              savingApproval ||
                              !adjustedCheckInAt ||
                              !adjustedCheckOutAt ||
                              !adjustmentReason.trim()
                            }
                            style={{
                              ...styles.primaryButton,
                              opacity:
                                savingApproval ||
                                !adjustedCheckInAt ||
                                !adjustedCheckOutAt ||
                                !adjustmentReason.trim()
                                  ? 0.55
                                  : 1,
                            }}
                          >
                            {savingApproval
                              ? "Approving..."
                              : "Adjust and approve"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : null}

                  {correctingShiftId === shift.shift_id ? (
                    <tr key={`${shift.shift_id}-correction`}>
                      <td
                        colSpan={9}
                        style={{
                          padding: 16,
                          borderBottom: `1px solid ${MR_THEME.colors.border}`,
                          background: MR_THEME.colors.cardBgSoft,
                        }}
                      >
                        <div style={{ marginBottom: 14 }}>
                          <p style={styles.cardLabel}>Correct recorded shift</p>
                          <p
                            style={{
                              ...styles.muted,
                              marginTop: 5,
                              fontSize: 13,
                            }}
                          >
                            Update the recorded check-in and check-out. The
                            original times and correction reason will remain in
                            the audit history.
                          </p>
                        </div>

                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns:
                              "repeat(auto-fit, minmax(210px, 1fr))",
                            gap: 14,
                          }}
                        >
                          <label
                            style={{
                              display: "grid",
                              gap: 7,
                              minWidth: 0,
                              color: MR_THEME.colors.textPrimary,
                              fontSize: 13,
                              fontWeight: 700,
                            }}
                          >
                            Corrected check-in
                            <input
                              type="datetime-local"
                              value={correctedCheckInAt}
                              onChange={(event) =>
                                setCorrectedCheckInAt(event.target.value)
                              }
                              style={{
                                width: "100%",
                                minWidth: 0,
                                minHeight: 42,
                                padding: "9px 11px",
                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                borderRadius: MR_THEME.radius.control,
                                background: MR_THEME.colors.cardBg,
                                color: MR_THEME.colors.textPrimary,
                                fontSize: 14,
                                boxSizing: "border-box",
                              }}
                            />
                          </label>

                          <label
                            style={{
                              display: "grid",
                              gap: 7,
                              minWidth: 0,
                              color: MR_THEME.colors.textPrimary,
                              fontSize: 13,
                              fontWeight: 700,
                            }}
                          >
                            Corrected check-out
                            <input
                              type="datetime-local"
                              value={correctedCheckOutAt}
                              onChange={(event) =>
                                setCorrectedCheckOutAt(event.target.value)
                              }
                              style={{
                                width: "100%",
                                minWidth: 0,
                                minHeight: 42,
                                padding: "9px 11px",
                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                borderRadius: MR_THEME.radius.control,
                                background: MR_THEME.colors.cardBg,
                                color: MR_THEME.colors.textPrimary,
                                fontSize: 14,
                                boxSizing: "border-box",
                              }}
                            />
                          </label>

                          <label
                            style={{
                              display: "grid",
                              gap: 7,
                              minWidth: 0,
                              color: MR_THEME.colors.textPrimary,
                              fontSize: 13,
                              fontWeight: 700,
                            }}
                          >
                            Correction reason
                            <input
                              type="text"
                              value={correctionReason}
                              onChange={(event) =>
                                setCorrectionReason(event.target.value)
                              }
                              placeholder="Example: Employee forgot to check out"
                              style={{
                                width: "100%",
                                minWidth: 0,
                                minHeight: 42,
                                padding: "9px 11px",
                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                borderRadius: MR_THEME.radius.control,
                                background: MR_THEME.colors.cardBg,
                                color: MR_THEME.colors.textPrimary,
                                fontSize: 14,
                                boxSizing: "border-box",
                              }}
                            />
                          </label>
                        </div>

                        {correctionFormError ? (
                          <div
                            style={{
                              ...styles.approvalError,
                              marginTop: 12,
                            }}
                          >
                            {correctionFormError}
                          </div>
                        ) : null}

                        <div
                          style={{
                            display: "flex",
                            justifyContent: "flex-end",
                            gap: 10,
                            marginTop: 14,
                            flexWrap: "wrap",
                          }}
                        >
                          <button
                            type="button"
                            onClick={closeCorrectionForm}
                            disabled={savingApproval}
                            style={styles.secondaryButton}
                          >
                            Cancel
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void submitShiftCorrection()
                            }
                            disabled={
                              savingApproval ||
                              !correctedCheckInAt ||
                              !correctedCheckOutAt ||
                              !correctionReason.trim()
                            }
                            style={{
                              ...styles.primaryButton,
                              opacity:
                                savingApproval ||
                                !correctedCheckInAt ||
                                !correctedCheckOutAt ||
                                !correctionReason.trim()
                                  ? 0.55
                                  : 1,
                            }}
                          >
                            {savingApproval
                              ? "Saving..."
                              : "Save correction"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                  </Fragment>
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
  padding: "10px 7px",
  borderBottom: `1px solid ${MR_THEME.colors.border}`,
  color: MR_THEME.colors.textPrimary,
  fontSize: 13,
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
    maxWidth: 1380,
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
  profileHeader: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 20,
    marginBottom: 16,
    padding: "20px 22px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: MR_THEME.colors.cardBg,
    boxShadow: MR_THEME.shadows.cardSoft,
    flexWrap: "wrap",
  },
  profileHeaderContent: {
    display: "grid",
    gap: 4,
    minWidth: 0,
  },
  profileHeaderIdentity: {
    display: "grid",
    gap: 5,
    marginTop: 4,
  },
  profileHeaderName: {
    color: MR_THEME.colors.textPrimary,
    fontSize: 15,
    fontWeight: 850,
    textTransform: "uppercase",
  },
  profileHeaderMeta: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
    color: MR_THEME.colors.textSecondary,
    fontSize: 13,
  },
  profileTabs: {
    display: "flex",
    gap: 4,
    marginBottom: 16,
    padding: "0 8px",
    borderBottom: `1px solid ${MR_THEME.colors.border}`,
    background: MR_THEME.colors.cardBg,
    overflowX: "auto",
  },
  profileTabButton: {
    minHeight: 48,
    padding: "0 18px",
    borderTop: "none",
    borderRight: "none",
    borderBottomWidth: 3,
    borderBottomStyle: "solid",
    borderBottomColor: "transparent",
    borderLeft: "none",
    background: "transparent",
    color: MR_THEME.colors.textSecondary,
    fontSize: 15,
    fontWeight: 800,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  profileTabButtonActive: {
    borderBottomColor: MR_THEME.colors.primary,
    color: MR_THEME.colors.primary,
  },
  profileTabPanel: {
    display: "grid",
    gap: 16,
  },
  periodSelector: {
    display: "flex",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 16,
    flexWrap: "wrap",
    marginBottom: 16,
    padding: "18px 20px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: MR_THEME.colors.cardBg,
    boxShadow: MR_THEME.shadows.cardSoft,
  },
  periodPresetGroup: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
  },
  periodPresetButton: {
    minHeight: 38,
    padding: "0 14px",
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textPrimary,
    fontSize: 14,
    fontWeight: 800,
    cursor: "pointer",
  },
  periodDateControls: {
    display: "flex",
    alignItems: "end",
    gap: 12,
    flexWrap: "wrap",
  },
  periodField: {
    display: "grid",
    gap: 6,
    minWidth: 170,
  },
  periodLabel: {
    color: MR_THEME.colors.textSecondary,
    fontSize: 12,
    fontWeight: 800,
    textTransform: "uppercase",
  },
  periodInput: {
    minHeight: 42,
    padding: "8px 11px",
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textPrimary,
    fontSize: 14,
  },
  periodCurrentRange: {
    flexBasis: "100%",
    color: MR_THEME.colors.textSecondary,
    fontSize: 13,
    fontWeight: 700,
  },
  periodError: {
    padding: "10px 12px",
    border: `1px solid ${MR_THEME.colors.warning}`,
    borderRadius: MR_THEME.radius.control,
    background: "#fff8e6",
    color: "#92400e",
    fontSize: 13,
    fontWeight: 700,
  },
  paymentEmptyState: {
    display: "grid",
    gap: 14,
    padding: "18px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBgSoft,
  },
  paymentEmptyTitle: {
    color: MR_THEME.colors.textPrimary,
    fontSize: 16,
    fontWeight: 850,
  },
  paymentEmptyText: {
    margin: "6px 0 0",
    color: MR_THEME.colors.textSecondary,
    fontSize: 14,
    lineHeight: 1.5,
  },
  paymentEmptyNotice: {
    padding: "12px 14px",
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textSecondary,
    fontSize: 13,
    fontWeight: 700,
    lineHeight: 1.45,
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
  reviewMainLayout: {
    display: "grid",
    gridTemplateColumns:
      "repeat(4, minmax(0, 1fr))",
    gridTemplateAreas:
      '"history history history approval" "setupOne setupTwo setupThree quickActions"',
    gap: 14,
    alignItems: "stretch",
  },
  reviewPrimaryColumn: {
    display: "contents",
  },
  reviewSidebar: {
    display: "contents",
  },
  reviewHistoryArea: {
    gridArea: "history",
    minWidth: 0,
  },
  reviewApprovalArea: {
    gridArea: "approval",
    alignSelf: "start",
    height: "auto",
  },
  reviewQuickActionsArea: {
    gridArea: "quickActions",
    alignSelf: "stretch",
    height: "100%",
    boxSizing: "border-box",
  },
  sidebarCard: {
    padding: "18px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: MR_THEME.colors.cardBg,
    boxShadow: MR_THEME.shadows.cardSoft,
  },
  sidebarCardHeader: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    flexWrap: "wrap",
  },
  sidebarTitle: {
    margin: "5px 0 0",
    color: MR_THEME.colors.textPrimary,
    fontSize: 14,
    lineHeight: 1.35,
    fontWeight: 800,
  },
  sidebarMetrics: {
    display: "grid",
    gap: 0,
    marginTop: 16,
  },
  sidebarMetricRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: "11px 0",
    borderBottom: `1px solid ${MR_THEME.colors.border}`,
    color: MR_THEME.colors.textSecondary,
    fontSize: 13,
  },
  quickActionList: {
    display: "grid",
    gap: 6,
    marginTop: 12,
  },
  quickActionButton: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: "9px 10px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBgSoft,
    color: MR_THEME.colors.textPrimary,
    font: "inherit",
    textAlign: "left",
    cursor: "pointer",
  },
  quickActionContent: {
    minWidth: 0,
    display: "grid",
    gap: 4,
  },
  quickActionDescription: {
    color: MR_THEME.colors.textSecondary,
    fontSize: 12,
    lineHeight: 1.4,
    fontWeight: 500,
  },
  setupOverviewGrid: {
    display: "contents",
  },
  setupOverviewCardOne: {
    gridArea: "setupOne",
  },
  setupOverviewCardTwo: {
    gridArea: "setupTwo",
  },
  setupOverviewCardThree: {
    gridArea: "setupThree",
  },
  setupOverviewCard: {
    display: "flex",
    alignItems: "flex-start",
    gap: 12,
    minWidth: 0,
    minHeight: 190,
    height: "100%",
    padding: "16px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: MR_THEME.colors.cardBg,
    boxShadow: MR_THEME.shadows.cardSoft,
  },
  setupOverviewIcon: {
    width: 40,
    height: 40,
    flex: "0 0 40px",
    display: "grid",
    placeItems: "center",
    borderRadius: 12,
    background: MR_THEME.colors.primarySoft,
    color: MR_THEME.colors.primary,
    fontSize: 18,
    fontWeight: 900,
  },
  setupOverviewContent: {
    minWidth: 0,
    display: "grid",
    gap: 7,
  },
  setupOverviewValue: {
    color: MR_THEME.colors.textPrimary,
    fontSize: 18,
    lineHeight: 1.25,
    fontWeight: 850,
  },
  setupOverviewDetail: {
    margin: 0,
    color: MR_THEME.colors.textSecondary,
    fontSize: 13,
    lineHeight: 1.5,
  },
  setupOverviewLink: {
    width: "fit-content",
    marginTop: 3,
    padding: 0,
    border: "none",
    background: "transparent",
    color: MR_THEME.colors.primary,
    fontSize: 13,
    fontWeight: 800,
    cursor: "pointer",
  },
  employeeSetupTopGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(2, minmax(0, 1fr))",
    gap: 16,
    alignItems: "start",
  },
  paymentsMainLayout: {
    display: "grid",
    gridTemplateColumns:
      "minmax(0, 1fr) minmax(245px, 285px)",
    gap: 14,
    alignItems: "start",
  },
  paymentsPrimaryColumn: {
    minWidth: 0,
    display: "grid",
    gap: 16,
  },
  paymentsSidebar: {
    minWidth: 0,
    display: "grid",
    gap: 14,
  },
  paymentWorkflowList: {
    display: "grid",
    gap: 14,
    marginTop: 16,
  },
  paymentWorkflowItem: {
    display: "grid",
    gridTemplateColumns: "32px minmax(0, 1fr)",
    gap: 10,
    alignItems: "start",
  },
  paymentWorkflowNumber: {
    width: 28,
    height: 28,
    display: "grid",
    placeItems: "center",
    borderRadius: 999,
    background: MR_THEME.colors.primarySoft,
    color: MR_THEME.colors.primary,
    fontSize: 12,
    fontWeight: 900,
  },
  reviewSummarySection: {
    display: "grid",
    gap: 12,
    padding: "18px 20px 20px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: MR_THEME.colors.cardBg,
    boxShadow: MR_THEME.shadows.cardSoft,
  },
  reviewSectionLabel: {
    margin: 0,
    color: MR_THEME.colors.textMuted,
    fontSize: 12,
    fontWeight: 850,
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  grid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit, minmax(165px, 1fr))",
    gap: 12,
  },
  card: {
    padding: "18px 20px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: MR_THEME.colors.cardBg,
    boxShadow: MR_THEME.shadows.cardSoft,
  },
  approvalCard: {
    marginTop: 0,
    padding: "18px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.card,
    background: "linear-gradient(135deg, #ffffff 0%, #f8fbff 100%)",
    boxShadow: MR_THEME.shadows.cardSoft,
  },
  approvalHeader: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 14,
    flexWrap: "wrap",
  },
  approvalTitle: {
    margin: "4px 0 0",
    fontSize: 24,
    lineHeight: 1.2,
    fontWeight: 850,
  },
  approvalMetrics: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
    gap: 12,
  },
  approvalMetric: {
    padding: "14px 16px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBg,
  },
  approvalMetricValue: {
    margin: "8px 0 0",
    fontSize: 20,
    lineHeight: 1.2,
    fontWeight: 850,
  },
  approvalActions: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 18,
    marginTop: 16,
    padding: "14px 16px",
    border: "1px solid #bbf7d0",
    borderRadius: MR_THEME.radius.control,
    background: "#ecfdf3",
    color: "#166534",
    flexWrap: "wrap",
  },
  approvalUnavailable: {
    marginTop: 16,
    padding: "14px 16px",
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    borderRadius: MR_THEME.radius.control,
    background: "#fff8e6",
    color: "#92400e",
  },
  approvalActionText: {
    margin: "5px 0 0",
    fontSize: 13,
    lineHeight: 1.45,
  },
  approvalNote: {
    margin: "14px 0 0",
    color: MR_THEME.colors.textSecondary,
    fontSize: 13,
    lineHeight: 1.45,
  },
  recordPaymentPanel: {
    marginTop: 18,
    padding: "18px",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBg,
  },
  recordPaymentHeader: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 16,
    flexWrap: "wrap",
  },
  recordPaymentTitle: {
    margin: "5px 0 0",
    fontSize: 19,
    lineHeight: 1.25,
    fontWeight: 850,
  },
  recordPaymentGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    gap: 12,
  },
  formField: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  formLabel: {
    color: MR_THEME.colors.textSecondary,
    fontSize: 12,
    fontWeight: 800,
  },
  formControl: {
    width: "100%",
    minHeight: 42,
    padding: "0 11px",
    border: `1px solid ${MR_THEME.colors.borderStrong}`,
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.cardBg,
    color: MR_THEME.colors.textPrimary,
    fontSize: 14,
    fontFamily: "inherit",
    boxSizing: "border-box",
  },
  recordPaymentActions: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    marginTop: 14,
    flexWrap: "wrap",
  },
  paidPanel: {
    marginTop: 16,
    padding: "14px 16px",
    border: "1px solid #bbf7d0",
    borderRadius: MR_THEME.radius.control,
    background: "#ecfdf3",
    color: "#166534",
  },
  paymentHistoryPanel: {
    marginTop: 18,
    paddingTop: 18,
    borderTop: `1px solid ${MR_THEME.colors.border}`,
  },
  paymentHistoryHeader: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 14,
    flexWrap: "wrap",
  },
  paymentHistoryTableWrap: {
    overflowX: "auto",
    border: `1px solid ${MR_THEME.colors.border}`,
    borderRadius: MR_THEME.radius.control,
  },
  paymentHistoryTable: {
    width: "100%",
    minWidth: 780,
    borderCollapse: "collapse",
  },
  paymentHistoryHeadCell: {
    padding: "11px 12px",
    borderBottom: `1px solid ${MR_THEME.colors.border}`,
    color: MR_THEME.colors.textMuted,
    fontSize: 12,
    textAlign: "left",
    textTransform: "uppercase",
    whiteSpace: "nowrap",
  },
  approvalSuccess: {
    marginBottom: 14,
    padding: "12px 14px",
    border: "1px solid #bbf7d0",
    borderRadius: MR_THEME.radius.control,
    background: "#ecfdf3",
    color: "#166534",
    fontSize: 13,
    fontWeight: 700,
  },
  approvalError: {
    marginBottom: 14,
    padding: "12px 14px",
    border: "1px solid #fecaca",
    borderRadius: MR_THEME.radius.control,
    background: "#fff5f5",
    color: "#991b1b",
    fontSize: 13,
    fontWeight: 700,
  },
  primaryButton: {
    minHeight: 42,
    padding: "0 18px",
    border: "none",
    borderRadius: MR_THEME.radius.control,
    background: MR_THEME.colors.primary,
    color: "#ffffff",
    fontSize: 14,
    fontWeight: 850,
    cursor: "pointer",
    whiteSpace: "nowrap",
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
