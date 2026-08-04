import { describe, expect, it } from "vitest";

import {
  calculateWorkedHoursFromShifts,
  type PayrollShiftInput,
} from "./calculations";

function closedShift(
  checkIn: string,
  checkOut: string
): PayrollShiftInput {
  return {
    check_in_at: checkIn,
    check_out_at: checkOut,
  };
}

describe("calculateWorkedHoursFromShifts", () => {
  it("uses Toronto midnight as the payment-period boundary", () => {
    const result = calculateWorkedHoursFromShifts(
      [
        closedShift(
          "2026-07-27T03:30:00.000Z",
          "2026-07-27T04:30:00.000Z"
        ),
      ],
      "2026-07-27",
      "2026-07-27",
      "America/Toronto"
    );

    expect(result).toBe(0.5);
  });

  it("excludes a shift completed before Toronto midnight", () => {
    const result = calculateWorkedHoursFromShifts(
      [
        closedShift(
          "2026-07-27T02:00:00.000Z",
          "2026-07-27T03:00:00.000Z"
        ),
      ],
      "2026-07-27",
      "2026-07-27",
      "America/Toronto"
    );

    expect(result).toBe(0);
  });

  it("uses Bogota midnight as the payment-period boundary", () => {
    const result = calculateWorkedHoursFromShifts(
      [
        closedShift(
          "2026-07-27T04:30:00.000Z",
          "2026-07-27T05:30:00.000Z"
        ),
      ],
      "2026-07-27",
      "2026-07-27",
      "America/Bogota"
    );

    expect(result).toBe(0.5);
  });

  it("counts the 23-hour Toronto spring DST day correctly", () => {
    const result = calculateWorkedHoursFromShifts(
      [
        closedShift(
          "2026-03-08T05:00:00.000Z",
          "2026-03-09T04:00:00.000Z"
        ),
      ],
      "2026-03-08",
      "2026-03-08",
      "America/Toronto"
    );

    expect(result).toBe(23);
  });

  it("ignores open shifts when calculating closed hours", () => {
    const result = calculateWorkedHoursFromShifts(
      [
        {
          check_in_at: "2026-07-27T14:00:00.000Z",
          check_out_at: null,
        },
      ],
      "2026-07-27",
      "2026-07-27",
      "America/Toronto"
    );

    expect(result).toBe(0);
  });
});

describe("buildPayrollV1Row work time modes", () => {
  const baseInput = {
    user_id: "employee-1",
    full_name: "Employee One",
    role: "member",
    shifts: [
      {
        check_in_at: "2026-07-27T13:00:00.000Z",
        check_out_at: "2026-07-27T17:00:00.000Z",
      },
    ],
    rate: {
      hourly_rate: 20,
      currency_code: "CAD",
    },
    startDate: "2026-07-27",
    endDate: "2026-07-27",
    companyTimezone: "America/Toronto",
  };

  it("requires a schedule for scheduled employees", async () => {
    const { buildPayrollV1Row } = await import("./calculations");

    const row = buildPayrollV1Row({
      ...baseInput,
      workTimeMode: "scheduled",
      scheduleRows: [],
    });

    expect(row.work_time_mode).toBe("scheduled");
    expect(row.scheduled_hours).toBe(0);
    expect(row.flags).toContain("Missing schedule");
    expect(row.status).toBe("Missing Schedule");
  });

  it("does not require a schedule for flexible hourly employees", async () => {
    const { buildPayrollV1Row } = await import("./calculations");

    const row = buildPayrollV1Row({
      ...baseInput,
      workTimeMode: "flexible_hourly",
      scheduleRows: [],
    });

    expect(row.work_time_mode).toBe("flexible_hourly");
    expect(row.scheduled_hours).toBe(0);
    expect(row.worked_hours).toBe(4);
    expect(row.difference_hours).toBe(0);
    expect(row.estimated_pay).toBe(80);
    expect(row.flags).not.toContain("Missing schedule");
    expect(row.flags).not.toContain("Over scheduled hours");
    expect(row.status).toBe("Ready");
  });
});

describe("calculateScheduledShiftBreakdown", () => {
  const mondaySchedule = [
    {
      day_of_week: 1,
      is_working_day: true,
      start_time: "08:00",
      end_time: "16:00",
      unpaid_break_minutes: 0,
    },
  ];

  it("classifies a shift fully inside the scheduled window as standard time", async () => {
    const { calculateScheduledShiftBreakdown } = await import("./calculations");

    const result = calculateScheduledShiftBreakdown(
      {
        check_in_at: "2026-07-27T13:00:00.000Z",
        check_out_at: "2026-07-27T19:00:00.000Z",
      },
      mondaySchedule,
      "America/Toronto"
    );

    expect(result).toEqual({
      recorded_hours: 6,
      standard_hours: 6,
      extra_hours: 0,
      unpaid_break_hours: 0,
      has_schedule: true,
    });
  });

  it("separates time before and after the scheduled window", async () => {
    const { calculateScheduledShiftBreakdown } = await import("./calculations");

    const result = calculateScheduledShiftBreakdown(
      {
        check_in_at: "2026-07-27T11:00:00.000Z",
        check_out_at: "2026-07-27T21:00:00.000Z",
      },
      mondaySchedule,
      "America/Toronto"
    );

    expect(result).toEqual({
      recorded_hours: 10,
      standard_hours: 8,
      extra_hours: 2,
      unpaid_break_hours: 0,
      has_schedule: true,
    });
  });

  it("keeps all recorded time as extra when the day is not scheduled", async () => {
    const { calculateScheduledShiftBreakdown } = await import("./calculations");

    const result = calculateScheduledShiftBreakdown(
      {
        check_in_at: "2026-07-28T13:00:00.000Z",
        check_out_at: "2026-07-28T17:00:00.000Z",
      },
      mondaySchedule,
      "America/Toronto"
    );

    expect(result).toEqual({
      recorded_hours: 4,
      standard_hours: 0,
      extra_hours: 4,
      unpaid_break_hours: 0,
      has_schedule: false,
    });
  });

  it("keeps scheduled break time inside paid scheduled hours", async () => {
    const { calculateScheduledShiftBreakdown } = await import("./calculations");

    const result = calculateScheduledShiftBreakdown(
      {
        check_in_at: "2026-07-27T12:00:00.000Z",
        check_out_at: "2026-07-27T20:00:00.000Z",
      },
      [
        {
          ...mondaySchedule[0],
          unpaid_break_minutes: 30,
        },
      ],
      "America/Toronto"
    );

    expect(result).toEqual({
      recorded_hours: 8,
      standard_hours: 8,
      extra_hours: 0,
      unpaid_break_hours: 0,
      has_schedule: true,
    });
  });

  it("returns zero hours for an open shift", async () => {
    const { calculateScheduledShiftBreakdown } = await import("./calculations");

    const result = calculateScheduledShiftBreakdown(
      {
        check_in_at: "2026-07-27T13:00:00.000Z",
        check_out_at: null,
      },
      mondaySchedule,
      "America/Toronto"
    );

    expect(result).toEqual({
      recorded_hours: 0,
      standard_hours: 0,
      extra_hours: 0,
      unpaid_break_hours: 0,
      has_schedule: true,
    });
  });
});

describe("calculateScheduledHoursFromShifts", () => {
  const weeklySchedule = [
    {
      day_of_week: 1,
      is_working_day: true,
      start_time: "08:00",
      end_time: "16:00",
      unpaid_break_minutes: 30,
    },
    {
      day_of_week: 2,
      is_working_day: true,
      start_time: "08:00",
      end_time: "16:00",
      unpaid_break_minutes: 30,
    },
  ];

  it("accumulates scheduled, additional, and recorded hours without deducting breaks", async () => {
    const { calculateScheduledHoursFromShifts } = await import("./calculations");

    const result = calculateScheduledHoursFromShifts(
      [
        {
          check_in_at: "2026-07-27T12:00:00.000Z",
          check_out_at: "2026-07-27T20:00:00.000Z",
        },
        {
          check_in_at: "2026-07-28T11:00:00.000Z",
          check_out_at: "2026-07-28T21:00:00.000Z",
        },
      ],
      weeklySchedule,
      "2026-07-27",
      "2026-07-28",
      "America/Toronto"
    );

    expect(result).toEqual({
      recorded_hours: 18,
      standard_hours: 16,
      extra_hours: 2,
      unpaid_break_hours: 0,
      shifts_with_extra_time: 1,
    });
  });



  it("counts only the portion inside the selected payment period", async () => {
    const { calculateScheduledHoursFromShifts } = await import("./calculations");

    const result = calculateScheduledHoursFromShifts(
      [
        {
          check_in_at: "2026-07-27T03:00:00.000Z",
          check_out_at: "2026-07-27T06:00:00.000Z",
        },
      ],
      [
        {
          day_of_week: 1,
          is_working_day: true,
          start_time: "00:00",
          end_time: "08:00",
          unpaid_break_minutes: 0,
        },
      ],
      "2026-07-27",
      "2026-07-27",
      "America/Toronto"
    );

    expect(result).toEqual({
      recorded_hours: 2,
      standard_hours: 2,
      extra_hours: 0,
      unpaid_break_hours: 0,
      shifts_with_extra_time: 0,
    });
  });

  it("ignores open and invalid shifts", async () => {
    const { calculateScheduledHoursFromShifts } = await import("./calculations");

    const result = calculateScheduledHoursFromShifts(
      [
        {
          check_in_at: "2026-07-27T12:00:00.000Z",
          check_out_at: null,
        },
        {
          check_in_at: "2026-07-27T20:00:00.000Z",
          check_out_at: "2026-07-27T12:00:00.000Z",
        },
      ],
      weeklySchedule,
      "2026-07-27",
      "2026-07-28",
      "America/Toronto"
    );

    expect(result).toEqual({
      recorded_hours: 0,
      standard_hours: 0,
      extra_hours: 0,
      unpaid_break_hours: 0,
      shifts_with_extra_time: 0,
    });
  });
});

describe("buildPayrollV1Row scheduled and additional hours", () => {
  it("includes scheduled and additional recorded time in estimated payment", async () => {
    const { buildPayrollV1Row } = await import("./calculations");

    const row = buildPayrollV1Row({
      user_id: "scheduled-employee",
      full_name: "Scheduled Employee",
      role: "member",
      workTimeMode: "scheduled",
      scheduleRows: [
        {
          day_of_week: 1,
          is_working_day: true,
          start_time: "08:00",
          end_time: "16:00",
          unpaid_break_minutes: 30,
        },
      ],
      shifts: [
        {
          check_in_at: "2026-07-27T11:00:00.000Z",
          check_out_at: "2026-07-27T21:00:00.000Z",
        },
      ],
      rate: {
        hourly_rate: 20,
        currency_code: "CAD",
      },
      startDate: "2026-07-27",
      endDate: "2026-07-27",
      companyTimezone: "America/Toronto",
    });

    expect(row.worked_hours).toBe(10);
    expect(row.standard_payable_hours).toBe(8);
    expect(row.extra_hours).toBe(2);
    expect(row.unpaid_break_hours).toBe(0);
    expect(row.shifts_with_extra_time).toBe(1);
    expect(row.estimated_pay).toBe(200);
    expect(row.flags).toContain("Additional time pending review");
    expect(row.status).toBe("Needs Review");
  });

  it("treats all flexible hourly time as payable", async () => {
    const { buildPayrollV1Row } = await import("./calculations");

    const row = buildPayrollV1Row({
      user_id: "flexible-employee",
      full_name: "Flexible Employee",
      role: "member",
      workTimeMode: "flexible_hourly",
      scheduleRows: [],
      shifts: [
        {
          check_in_at: "2026-07-27T11:00:00.000Z",
          check_out_at: "2026-07-27T21:00:00.000Z",
        },
      ],
      rate: {
        hourly_rate: 20,
        currency_code: "CAD",
      },
      startDate: "2026-07-27",
      endDate: "2026-07-27",
      companyTimezone: "America/Toronto",
    });

    expect(row.worked_hours).toBe(10);
    expect(row.standard_payable_hours).toBe(10);
    expect(row.extra_hours).toBe(0);
    expect(row.unpaid_break_hours).toBe(0);
    expect(row.shifts_with_extra_time).toBe(0);
    expect(row.estimated_pay).toBe(200);
    expect(row.flags).not.toContain("Additional time pending review");
    expect(row.status).toBe("Ready");
  });
});

describe("canApproveRecordedShiftDirectly", () => {
  const schedule = [
    {
      day_of_week: 1,
      is_working_day: true,
      start_time: "08:00",
      end_time: "16:00",
      unpaid_break_minutes: 0,
    },
  ];

  it("allows a valid flexible hourly shift", async () => {
    const { canApproveRecordedShiftDirectly } = await import("./calculations");

    expect(
      canApproveRecordedShiftDirectly({
        workTimeMode: "flexible_hourly",
        shift: {
          check_in_at: "2026-07-27T13:00:00.000Z",
          check_out_at: "2026-07-27T17:00:00.000Z",
        },
        scheduleRows: [],
        companyTimezone: "America/Toronto",
      })
    ).toBe(true);
  });

  it("allows a scheduled shift fully inside its schedule", async () => {
    const { canApproveRecordedShiftDirectly } = await import("./calculations");

    expect(
      canApproveRecordedShiftDirectly({
        workTimeMode: "scheduled",
        shift: {
          check_in_at: "2026-07-27T13:00:00.000Z",
          check_out_at: "2026-07-27T19:00:00.000Z",
        },
        scheduleRows: schedule,
        companyTimezone: "America/Toronto",
      })
    ).toBe(true);
  });

  it("allows recorded approval when a scheduled shift includes additional hours", async () => {
    const { canApproveRecordedShiftDirectly } = await import("./calculations");

    expect(
      canApproveRecordedShiftDirectly({
        workTimeMode: "scheduled",
        shift: {
          check_in_at: "2026-07-27T11:00:00.000Z",
          check_out_at: "2026-07-27T21:00:00.000Z",
        },
        scheduleRows: schedule,
        companyTimezone: "America/Toronto",
      })
    ).toBe(true);
  });

  it("allows direct approval when the scheduled break remains paid", async () => {
    const { canApproveRecordedShiftDirectly } = await import("./calculations");

    expect(
      canApproveRecordedShiftDirectly({
        workTimeMode: "scheduled",
        shift: {
          check_in_at: "2026-07-27T12:00:00.000Z",
          check_out_at: "2026-07-27T20:00:00.000Z",
        },
        scheduleRows: [
          {
            ...schedule[0],
            unpaid_break_minutes: 30,
          },
        ],
        companyTimezone: "America/Toronto",
      })
    ).toBe(true);
  });

  it("blocks direct approval on an unscheduled day", async () => {
    const { canApproveRecordedShiftDirectly } = await import("./calculations");

    expect(
      canApproveRecordedShiftDirectly({
        workTimeMode: "scheduled",
        shift: {
          check_in_at: "2026-07-28T13:00:00.000Z",
          check_out_at: "2026-07-28T17:00:00.000Z",
        },
        scheduleRows: schedule,
        companyTimezone: "America/Toronto",
      })
    ).toBe(false);
  });

  it("blocks open and invalid shifts", async () => {
    const { canApproveRecordedShiftDirectly } = await import("./calculations");

    expect(
      canApproveRecordedShiftDirectly({
        workTimeMode: "flexible_hourly",
        shift: {
          check_in_at: "2026-07-27T13:00:00.000Z",
          check_out_at: null,
        },
        scheduleRows: [],
        companyTimezone: "America/Toronto",
      })
    ).toBe(false);
  });
});

describe("getScheduledShiftExplanationRequirement", () => {
  const mondaySchedule = [
    {
      day_of_week: 1,
      is_working_day: true,
      start_time: "08:00",
      end_time: "16:00",
      unpaid_break_minutes: 0,
    },
  ];

  it("does not require a check-in explanation inside the 30-minute window", async () => {
    const { getScheduledShiftExplanationRequirement } =
      await import("./calculations");

    const result = getScheduledShiftExplanationRequirement({
      action: "check_in",
      actionAt: "2026-07-27T11:35:00.000Z",
      workTimeMode: "scheduled",
      scheduleRows: mondaySchedule,
      companyTimezone: "America/Toronto",
    });

    expect(result.required).toBe(false);
    expect(result.deviation_minutes).toBe(-25);
    expect(result.direction).toBe("early");
  });

  it("requires a check-in explanation more than 30 minutes early", async () => {
    const { getScheduledShiftExplanationRequirement } =
      await import("./calculations");

    const result = getScheduledShiftExplanationRequirement({
      action: "check_in",
      actionAt: "2026-07-27T11:29:00.000Z",
      workTimeMode: "scheduled",
      scheduleRows: mondaySchedule,
      companyTimezone: "America/Toronto",
    });

    expect(result.required).toBe(true);
    expect(result.deviation_minutes).toBe(-31);
    expect(result.direction).toBe("early");
    expect(result.scheduled_time).toBe("08:00");
  });

  it("requires a check-in explanation more than 30 minutes late", async () => {
    const { getScheduledShiftExplanationRequirement } =
      await import("./calculations");

    const result = getScheduledShiftExplanationRequirement({
      action: "check_in",
      actionAt: "2026-07-27T12:31:00.000Z",
      workTimeMode: "scheduled",
      scheduleRows: mondaySchedule,
      companyTimezone: "America/Toronto",
    });

    expect(result.required).toBe(true);
    expect(result.deviation_minutes).toBe(31);
    expect(result.direction).toBe("late");
  });

  it("does not require a checkout explanation inside the 30-minute window", async () => {
    const { getScheduledShiftExplanationRequirement } =
      await import("./calculations");

    const result = getScheduledShiftExplanationRequirement({
      action: "check_out",
      actionAt: "2026-07-27T20:25:00.000Z",
      shiftCheckInAt: "2026-07-27T12:00:00.000Z",
      workTimeMode: "scheduled",
      scheduleRows: mondaySchedule,
      companyTimezone: "America/Toronto",
    });

    expect(result.required).toBe(false);
    expect(result.deviation_minutes).toBe(25);
    expect(result.direction).toBe("late");
  });

  it("requires a checkout explanation more than 30 minutes early", async () => {
    const { getScheduledShiftExplanationRequirement } =
      await import("./calculations");

    const result = getScheduledShiftExplanationRequirement({
      action: "check_out",
      actionAt: "2026-07-27T19:29:00.000Z",
      shiftCheckInAt: "2026-07-27T12:00:00.000Z",
      workTimeMode: "scheduled",
      scheduleRows: mondaySchedule,
      companyTimezone: "America/Toronto",
    });

    expect(result.required).toBe(true);
    expect(result.deviation_minutes).toBe(-31);
    expect(result.direction).toBe("early");
    expect(result.scheduled_time).toBe("16:00");
  });

  it("never requires schedule explanations for flexible hourly employees", async () => {
    const { getScheduledShiftExplanationRequirement } =
      await import("./calculations");

    const result = getScheduledShiftExplanationRequirement({
      action: "check_in",
      actionAt: "2026-07-27T10:00:00.000Z",
      workTimeMode: "flexible_hourly",
      scheduleRows: [],
      companyTimezone: "America/Toronto",
    });

    expect(result.required).toBe(false);
    expect(result.has_schedule).toBe(false);
    expect(result.deviation_minutes).toBeNull();
  });

  it("does not block a scheduled employee when no schedule exists for the day", async () => {
    const { getScheduledShiftExplanationRequirement } =
      await import("./calculations");

    const result = getScheduledShiftExplanationRequirement({
      action: "check_in",
      actionAt: "2026-07-28T13:00:00.000Z",
      workTimeMode: "scheduled",
      scheduleRows: mondaySchedule,
      companyTimezone: "America/Toronto",
    });

    expect(result.required).toBe(false);
    expect(result.has_schedule).toBe(false);
    expect(result.deviation_minutes).toBeNull();
  });
});
