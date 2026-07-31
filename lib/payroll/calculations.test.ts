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
