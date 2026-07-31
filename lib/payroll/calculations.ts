import {
  formatInCompanyTimeZone,
  getCompanyDateRangeBounds,
  zonedLocalDateTimeToUtc,
} from "../companyTime";

export type WorkTimeMode = "scheduled" | "flexible_hourly";

export type PayrollV1Status =
  | "Ready"
  | "Needs Review"
  | "Open Shift"
  | "Missing Rate"
  | "Missing Schedule"
  | "No Activity";

export type PayrollV1Flag =
  | "Missing rate"
  | "Missing schedule"
  | "Open shift"
  | "Over scheduled hours"
  | "Under scheduled hours"
  | "Extra time pending review"
  | "Long shift"
  | "No shifts";

export type PayrollShiftInput = {
  check_in_at: string | null;
  check_out_at: string | null;
};

export type PayrollScheduleInput = {
  day_of_week: number;
  is_working_day: boolean;
  start_time: string | null;
  end_time: string | null;
  unpaid_break_minutes: number | null;
};

export type PayrollRateInput = {
  hourly_rate: number | null;
  currency_code: string | null;
};

export type PayrollV1Row = {
  user_id: string;
  full_name: string | null;
  role: string | null;
  work_time_mode: WorkTimeMode;
  scheduled_hours: number;
  worked_hours: number;
  standard_payable_hours: number;
  extra_hours: number;
  unpaid_break_hours: number;
  shifts_with_extra_time: number;
  difference_hours: number;
  hourly_rate: number | null;
  currency_code: string;
  estimated_pay: number | null;
  flags: PayrollV1Flag[];
  status: PayrollV1Status;
};

export type PayrollV1RowInput = {
  user_id: string;
  full_name: string | null;
  role: string | null;
  workTimeMode: WorkTimeMode;
  scheduleRows: PayrollScheduleInput[];
  shifts: PayrollShiftInput[];
  rate: PayrollRateInput | null;
  startDate: string;
  endDate: string;
  companyTimezone: string;
};

type PayrollFlagInput = {
  scheduledHours: number;
  workedHours: number;
  hasRate: boolean;
  hasSchedule: boolean;
  requiresSchedule: boolean;
  hasOpenShift: boolean;
  hasLongShift: boolean;
  hasExtraTime: boolean;
};

const DEFAULT_CURRENCY_CODE = "CAD";
const MAX_PAYABLE_SHIFT_HOURS = 24;

function roundToTwo(value: number) {
  return Math.round(value * 100) / 100;
}

function parseDateOnly(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return parsed;
}

function addUtcDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function getInclusiveDateRange(startDate: string, endDate: string) {
  const start = parseDateOnly(startDate);
  const end = parseDateOnly(endDate);

  if (!start || !end || end < start) return [];

  const dates: Date[] = [];
  for (let cursor = start; cursor <= end; cursor = addUtcDays(cursor, 1)) {
    dates.push(cursor);
  }

  return dates;
}

function parseTimeToMinutes(value: string | null) {
  if (!value) return null;

  const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(value);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  return hours * 60 + minutes;
}

function getScheduleHoursForDay(schedule: PayrollScheduleInput) {
  if (!schedule.is_working_day) return 0;

  const startMinutes = parseTimeToMinutes(schedule.start_time);
  const endMinutes = parseTimeToMinutes(schedule.end_time);

  if (startMinutes == null || endMinutes == null || endMinutes <= startMinutes) {
    return 0;
  }

  const breakMinutes = Math.max(0, schedule.unpaid_break_minutes ?? 0);
  const scheduledMinutes = Math.max(0, endMinutes - startMinutes - breakMinutes);

  return scheduledMinutes / 60;
}

export function calculateScheduledHoursForRange(
  scheduleRows: PayrollScheduleInput[],
  startDate: string,
  endDate: string
) {
  const dates = getInclusiveDateRange(startDate, endDate);
  if (dates.length === 0 || scheduleRows.length === 0) return 0;

  const scheduleByDay = new Map<number, PayrollScheduleInput>();
  scheduleRows.forEach((row) => {
    if (Number.isInteger(row.day_of_week) && row.day_of_week >= 0 && row.day_of_week <= 6) {
      scheduleByDay.set(row.day_of_week, row);
    }
  });

  const totalHours = dates.reduce((sum, date) => {
    const schedule = scheduleByDay.get(date.getUTCDay());
    if (!schedule) return sum;

    return sum + getScheduleHoursForDay(schedule);
  }, 0);

  return roundToTwo(totalHours);
}

export type ShiftScheduleAction = "check_in" | "check_out";

export type ShiftExplanationDirection =
  | "early"
  | "late"
  | "on_time";

export type ScheduledShiftExplanationInput = {
  action: ShiftScheduleAction;
  actionAt: string | Date;
  shiftCheckInAt?: string | Date | null;
  workTimeMode: WorkTimeMode;
  scheduleRows: PayrollScheduleInput[];
  companyTimezone: string;
  toleranceMinutes?: number;
};

export type ScheduledShiftExplanationRequirement = {
  required: boolean;
  has_schedule: boolean;
  deviation_minutes: number | null;
  direction: ShiftExplanationDirection | null;
  scheduled_time: string | null;
};

export function getScheduledShiftExplanationRequirement({
  action,
  actionAt,
  shiftCheckInAt,
  workTimeMode,
  scheduleRows,
  companyTimezone,
  toleranceMinutes = 30,
}: ScheduledShiftExplanationInput): ScheduledShiftExplanationRequirement {
  const noRequirement = {
    required: false,
    has_schedule: false,
    deviation_minutes: null,
    direction: null,
    scheduled_time: null,
  };

  if (workTimeMode !== "scheduled") {
    return noRequirement;
  }

  const actionDate = new Date(actionAt);

  if (Number.isNaN(actionDate.getTime())) {
    return noRequirement;
  }

  const scheduleAnchor =
    action === "check_out" && shiftCheckInAt
      ? new Date(shiftCheckInAt)
      : actionDate;

  if (Number.isNaN(scheduleAnchor.getTime())) {
    return noRequirement;
  }

  const localDate = formatInCompanyTimeZone(
    scheduleAnchor,
    companyTimezone,
    "yyyy-MM-dd"
  );

  const localDay =
    Number(
      formatInCompanyTimeZone(
        scheduleAnchor,
        companyTimezone,
        "i"
      )
    ) % 7;

  const schedule = scheduleRows.find(
    (row) =>
      row.day_of_week === localDay &&
      row.is_working_day &&
      row.start_time &&
      row.end_time
  );

  if (!schedule) {
    return noRequirement;
  }

  const scheduledTime =
    action === "check_in"
      ? schedule.start_time
      : schedule.end_time;

  if (!scheduledTime) {
    return noRequirement;
  }

  const scheduledAt = zonedLocalDateTimeToUtc(
    localDate,
    scheduledTime,
    companyTimezone
  );

  const deviationMinutes = Math.round(
    (actionDate.getTime() - scheduledAt.getTime()) /
      1000 /
      60
  );

  const direction: ShiftExplanationDirection =
    deviationMinutes < 0
      ? "early"
      : deviationMinutes > 0
        ? "late"
        : "on_time";

  return {
    required:
      Math.abs(deviationMinutes) >
      Math.max(0, toleranceMinutes),
    has_schedule: true,
    deviation_minutes: deviationMinutes,
    direction,
    scheduled_time: scheduledTime.slice(0, 5),
  };
}

export type ScheduledShiftBreakdown = {
  recorded_hours: number;
  standard_hours: number;
  extra_hours: number;
  unpaid_break_hours: number;
  has_schedule: boolean;
};

export function calculateScheduledShiftBreakdown(
  shift: PayrollShiftInput,
  scheduleRows: PayrollScheduleInput[],
  companyTimezone: string
): ScheduledShiftBreakdown {
  const emptyResult = {
    recorded_hours: 0,
    standard_hours: 0,
    extra_hours: 0,
    unpaid_break_hours: 0,
    has_schedule: false,
  };

  if (!shift.check_in_at || !shift.check_out_at) {
    const localDay = shift.check_in_at
      ? Number(
          formatInCompanyTimeZone(
            shift.check_in_at,
            companyTimezone,
            "i"
          )
        ) % 7
      : null;

    return {
      ...emptyResult,
      has_schedule:
        localDay != null &&
        scheduleRows.some(
          (row) =>
            row.day_of_week === localDay &&
            row.is_working_day
        ),
    };
  }

  const shiftStart = new Date(shift.check_in_at);
  const shiftEnd = new Date(shift.check_out_at);

  if (
    Number.isNaN(shiftStart.getTime()) ||
    Number.isNaN(shiftEnd.getTime()) ||
    shiftEnd <= shiftStart
  ) {
    return emptyResult;
  }

  const recordedHours =
    (shiftEnd.getTime() - shiftStart.getTime()) /
    1000 /
    60 /
    60;

  if (recordedHours >= MAX_PAYABLE_SHIFT_HOURS) {
    return emptyResult;
  }

  const localDate = formatInCompanyTimeZone(
    shiftStart,
    companyTimezone,
    "yyyy-MM-dd"
  );

  const localDay =
    Number(
      formatInCompanyTimeZone(
        shiftStart,
        companyTimezone,
        "i"
      )
    ) % 7;

  const schedule = scheduleRows.find(
    (row) =>
      row.day_of_week === localDay &&
      row.is_working_day
  );

  if (!schedule?.start_time || !schedule.end_time) {
    return {
      recorded_hours: roundToTwo(recordedHours),
      standard_hours: 0,
      extra_hours: roundToTwo(recordedHours),
      unpaid_break_hours: 0,
      has_schedule: false,
    };
  }

  const scheduleStart = zonedLocalDateTimeToUtc(
    localDate,
    schedule.start_time,
    companyTimezone
  );
  const scheduleEnd = zonedLocalDateTimeToUtc(
    localDate,
    schedule.end_time,
    companyTimezone
  );

  if (scheduleEnd <= scheduleStart) {
    return {
      recorded_hours: roundToTwo(recordedHours),
      standard_hours: 0,
      extra_hours: roundToTwo(recordedHours),
      unpaid_break_hours: 0,
      has_schedule: true,
    };
  }

  const overlapStart = Math.max(
    shiftStart.getTime(),
    scheduleStart.getTime()
  );
  const overlapEnd = Math.min(
    shiftEnd.getTime(),
    scheduleEnd.getTime()
  );

  const overlapHours =
    overlapEnd > overlapStart
      ? (overlapEnd - overlapStart) / 1000 / 60 / 60
      : 0;

  const unpaidBreakHours = Math.min(
    overlapHours,
    Math.max(0, schedule.unpaid_break_minutes ?? 0) / 60
  );

  const standardHours = Math.max(
    0,
    overlapHours - unpaidBreakHours
  );

  const outsideScheduleHours = Math.max(
    0,
    recordedHours - overlapHours
  );

  return {
    recorded_hours: roundToTwo(recordedHours),
    standard_hours: roundToTwo(standardHours),
    extra_hours: roundToTwo(outsideScheduleHours),
    unpaid_break_hours: roundToTwo(unpaidBreakHours),
    has_schedule: true,
  };
}

export type DirectShiftApprovalInput = {
  workTimeMode: WorkTimeMode;
  shift: PayrollShiftInput;
  scheduleRows: PayrollScheduleInput[];
  companyTimezone: string;
};

export function canApproveRecordedShiftDirectly({
  workTimeMode,
  shift,
  scheduleRows,
  companyTimezone,
}: DirectShiftApprovalInput) {
  if (!shift.check_in_at || !shift.check_out_at) {
    return false;
  }

  const shiftStart = new Date(shift.check_in_at);
  const shiftEnd = new Date(shift.check_out_at);

  if (
    Number.isNaN(shiftStart.getTime()) ||
    Number.isNaN(shiftEnd.getTime()) ||
    shiftEnd <= shiftStart
  ) {
    return false;
  }

  const recordedHours =
    (shiftEnd.getTime() - shiftStart.getTime()) /
    1000 /
    60 /
    60;

  if (
    recordedHours <= 0 ||
    recordedHours >= MAX_PAYABLE_SHIFT_HOURS
  ) {
    return false;
  }

  if (workTimeMode === "flexible_hourly") {
    return true;
  }

  const breakdown = calculateScheduledShiftBreakdown(
    shift,
    scheduleRows,
    companyTimezone
  );

  return (
    breakdown.has_schedule &&
    breakdown.recorded_hours > 0 &&
    breakdown.extra_hours === 0 &&
    breakdown.unpaid_break_hours === 0 &&
    breakdown.standard_hours === breakdown.recorded_hours
  );
}

export type ScheduledHoursFromShifts = {
  recorded_hours: number;
  standard_hours: number;
  extra_hours: number;
  unpaid_break_hours: number;
  shifts_with_extra_time: number;
};

export function calculateScheduledHoursFromShifts(
  shifts: PayrollShiftInput[],
  scheduleRows: PayrollScheduleInput[],
  startDate: string,
  endDate: string,
  companyTimezone: string
): ScheduledHoursFromShifts {
  const bounds = getCompanyDateRangeBounds(
    startDate,
    endDate,
    companyTimezone
  );

  const totals = shifts.reduce(
    (current, shift) => {
      if (!shift.check_in_at || !shift.check_out_at) {
        return current;
      }

      const rawStart = new Date(shift.check_in_at);
      const rawEnd = new Date(shift.check_out_at);

      if (
        Number.isNaN(rawStart.getTime()) ||
        Number.isNaN(rawEnd.getTime()) ||
        rawEnd <= rawStart
      ) {
        return current;
      }

      const boundedStart = new Date(
        Math.max(rawStart.getTime(), bounds.start.getTime())
      );
      const boundedEnd = new Date(
        Math.min(
          rawEnd.getTime(),
          bounds.endExclusive.getTime()
        )
      );

      if (boundedEnd <= boundedStart) {
        return current;
      }

      const breakdown = calculateScheduledShiftBreakdown(
        {
          check_in_at: boundedStart.toISOString(),
          check_out_at: boundedEnd.toISOString(),
        },
        scheduleRows,
        companyTimezone
      );

      current.recorded_hours += breakdown.recorded_hours;
      current.standard_hours += breakdown.standard_hours;
      current.extra_hours += breakdown.extra_hours;
      current.unpaid_break_hours += breakdown.unpaid_break_hours;

      if (breakdown.extra_hours > 0) {
        current.shifts_with_extra_time += 1;
      }

      return current;
    },
    {
      recorded_hours: 0,
      standard_hours: 0,
      extra_hours: 0,
      unpaid_break_hours: 0,
      shifts_with_extra_time: 0,
    }
  );

  return {
    recorded_hours: roundToTwo(totals.recorded_hours),
    standard_hours: roundToTwo(totals.standard_hours),
    extra_hours: roundToTwo(totals.extra_hours),
    unpaid_break_hours: roundToTwo(totals.unpaid_break_hours),
    shifts_with_extra_time: totals.shifts_with_extra_time,
  };
}

export function calculateWorkedHoursFromShifts(
  shifts: PayrollShiftInput[],
  startDate: string,
  endDate: string,
  companyTimezone: string
) {
  if (shifts.length === 0) return 0;

  const bounds = getCompanyDateRangeBounds(
    startDate,
    endDate,
    companyTimezone
  );
  const rangeStartMs = bounds.start.getTime();
  const rangeEndMs = bounds.endExclusive.getTime();

  const totalMs = shifts.reduce((sum, shift) => {
    if (!shift.check_in_at || !shift.check_out_at) return sum;

    const rawStart = new Date(shift.check_in_at).getTime();
    const rawEnd = new Date(shift.check_out_at).getTime();

    if (Number.isNaN(rawStart) || Number.isNaN(rawEnd) || rawEnd <= rawStart) {
      return sum;
    }

    const rawDurationHours = (rawEnd - rawStart) / 1000 / 60 / 60;
    if (rawDurationHours >= MAX_PAYABLE_SHIFT_HOURS) {
      return sum;
    }

    const boundedStart = Math.max(rawStart, rangeStartMs);
    const boundedEnd = Math.min(rawEnd, rangeEndMs);

    if (boundedEnd <= boundedStart) return sum;

    return sum + (boundedEnd - boundedStart);
  }, 0);

  return roundToTwo(totalMs / 1000 / 60 / 60);
}

export function hasOpenShift(shifts: PayrollShiftInput[]) {
  return shifts.some((shift) => !!shift.check_in_at && !shift.check_out_at);
}

export function hasLongShift(shifts: PayrollShiftInput[]) {
  return shifts.some((shift) => {
    if (!shift.check_in_at || !shift.check_out_at) return false;

    const start = new Date(shift.check_in_at).getTime();
    const end = new Date(shift.check_out_at).getTime();

    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
      return false;
    }

    return (end - start) / 1000 / 60 / 60 >= MAX_PAYABLE_SHIFT_HOURS;
  });
}

export function calculateEstimatedPay(
  workedHours: number,
  hourlyRate: number | null | undefined
) {
  if (hourlyRate == null) return null;

  return roundToTwo(workedHours * hourlyRate);
}

export function getPayrollFlags(input: PayrollFlagInput) {
  const flags: PayrollV1Flag[] = [];
  const scheduledHours = roundToTwo(input.scheduledHours);
  const workedHours = roundToTwo(input.workedHours);

  if (!input.hasRate) flags.push("Missing rate");
  if (input.requiresSchedule && !input.hasSchedule) {
    flags.push("Missing schedule");
  }
  if (input.hasOpenShift) flags.push("Open shift");
  if (input.hasLongShift) flags.push("Long shift");
  if (input.requiresSchedule && input.hasExtraTime) {
    flags.push("Extra time pending review");
  }
  if (workedHours === 0 && !input.hasOpenShift && !input.hasLongShift) {
    flags.push("No shifts");
  }

  if (
    input.requiresSchedule &&
    input.hasSchedule &&
    !input.hasOpenShift &&
    !input.hasLongShift &&
    workedHours > scheduledHours
  ) {
    flags.push("Over scheduled hours");
  }

  if (
    input.requiresSchedule &&
    input.hasSchedule &&
    !input.hasOpenShift &&
    !input.hasLongShift &&
    workedHours < scheduledHours
  ) {
    flags.push("Under scheduled hours");
  }

  return flags;
}

export function getPayrollStatus(
  flags: PayrollV1Flag[],
  workedHours: number
): PayrollV1Status {
  if (flags.includes("Missing rate")) return "Missing Rate";
  if (flags.includes("Missing schedule")) return "Missing Schedule";
  if (flags.includes("Open shift")) return "Open Shift";
  if (flags.includes("Long shift")) return "Needs Review";
  if (workedHours === 0) return "No Activity";
  if (
    flags.includes("Over scheduled hours") ||
    flags.includes("Under scheduled hours") ||
    flags.includes("Extra time pending review")
  ) {
    return "Needs Review";
  }

  return "Ready";
}

export function buildPayrollV1Row(input: PayrollV1RowInput): PayrollV1Row {
  const requiresSchedule = input.workTimeMode === "scheduled";
  const scheduledHours = requiresSchedule
    ? calculateScheduledHoursForRange(
        input.scheduleRows,
        input.startDate,
        input.endDate
      )
    : 0;
  const workedHours = calculateWorkedHoursFromShifts(
    input.shifts,
    input.startDate,
    input.endDate,
    input.companyTimezone
  );

  const scheduledShiftTotals = requiresSchedule
    ? calculateScheduledHoursFromShifts(
        input.shifts,
        input.scheduleRows,
        input.startDate,
        input.endDate,
        input.companyTimezone
      )
    : null;

  const standardPayableHours = requiresSchedule
    ? scheduledShiftTotals?.standard_hours ?? 0
    : workedHours;

  const extraHours = requiresSchedule
    ? scheduledShiftTotals?.extra_hours ?? 0
    : 0;

  const unpaidBreakHours = requiresSchedule
    ? scheduledShiftTotals?.unpaid_break_hours ?? 0
    : 0;

  const shiftsWithExtraTime = requiresSchedule
    ? scheduledShiftTotals?.shifts_with_extra_time ?? 0
    : 0;

  const openShift = hasOpenShift(input.shifts);
  const longShift = hasLongShift(input.shifts);
  const hourlyRate = input.rate?.hourly_rate ?? null;
  const hasRate = hourlyRate != null;
  const hasSchedule = input.scheduleRows.length > 0;
  const flags = getPayrollFlags({
    scheduledHours,
    workedHours,
    hasRate,
    hasSchedule,
    requiresSchedule,
    hasOpenShift: openShift,
    hasLongShift: longShift,
    hasExtraTime: extraHours > 0,
  });

  return {
    user_id: input.user_id,
    full_name: input.full_name,
    role: input.role,
    work_time_mode: input.workTimeMode,
    scheduled_hours: scheduledHours,
    worked_hours: workedHours,
    standard_payable_hours: standardPayableHours,
    extra_hours: extraHours,
    unpaid_break_hours: unpaidBreakHours,
    shifts_with_extra_time: shiftsWithExtraTime,
    difference_hours: requiresSchedule
      ? roundToTwo(workedHours - scheduledHours)
      : 0,
    hourly_rate: hourlyRate,
    currency_code: input.rate?.currency_code ?? DEFAULT_CURRENCY_CODE,
    estimated_pay: calculateEstimatedPay(
      standardPayableHours,
      hourlyRate
    ),
    flags,
    status: getPayrollStatus(flags, workedHours),
  };
}
