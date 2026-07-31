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
