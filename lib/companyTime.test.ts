import { describe, expect, it } from "vitest";

import {
  addDateOnlyDays,
  getCompanyDateRangeBounds,
  zonedLocalDateTimeToUtc,
} from "./companyTime";

describe("companyTime", () => {
  describe("addDateOnlyDays", () => {
    it("adds days across month boundaries", () => {
      expect(addDateOnlyDays("2026-07-31", 1)).toBe("2026-08-01");
    });

    it("adds days across year boundaries", () => {
      expect(addDateOnlyDays("2026-12-31", 1)).toBe("2027-01-01");
    });
  });

  describe("zonedLocalDateTimeToUtc", () => {
    it("converts Toronto winter time to UTC", () => {
      const result = zonedLocalDateTimeToUtc(
        "2026-01-15",
        "09:00:00",
        "America/Toronto"
      );

      expect(result.toISOString()).toBe("2026-01-15T14:00:00.000Z");
    });

    it("converts Toronto summer time to UTC", () => {
      const result = zonedLocalDateTimeToUtc(
        "2026-07-15",
        "09:00:00",
        "America/Toronto"
      );

      expect(result.toISOString()).toBe("2026-07-15T13:00:00.000Z");
    });

    it("converts Bogota local time to UTC", () => {
      const result = zonedLocalDateTimeToUtc(
        "2026-07-15",
        "09:00:00",
        "America/Bogota"
      );

      expect(result.toISOString()).toBe("2026-07-15T14:00:00.000Z");
    });
  });

  describe("getCompanyDateRangeBounds", () => {
    it("creates Toronto summer period boundaries", () => {
      const bounds = getCompanyDateRangeBounds(
        "2026-07-27",
        "2026-08-02",
        "America/Toronto"
      );

      expect(bounds.startIso).toBe("2026-07-27T04:00:00.000Z");
      expect(bounds.endIso).toBe("2026-08-03T04:00:00.000Z");
    });

    it("preserves a local calendar day across the spring DST change", () => {
      const bounds = getCompanyDateRangeBounds(
        "2026-03-08",
        "2026-03-08",
        "America/Toronto"
      );

      expect(bounds.startIso).toBe("2026-03-08T05:00:00.000Z");
      expect(bounds.endIso).toBe("2026-03-09T04:00:00.000Z");

      const durationHours =
        (bounds.endExclusive.getTime() - bounds.start.getTime()) /
        1000 /
        60 /
        60;

      expect(durationHours).toBe(23);
    });

    it("preserves a local calendar day across the fall DST change", () => {
      const bounds = getCompanyDateRangeBounds(
        "2026-11-01",
        "2026-11-01",
        "America/Toronto"
      );

      expect(bounds.startIso).toBe("2026-11-01T04:00:00.000Z");
      expect(bounds.endIso).toBe("2026-11-02T05:00:00.000Z");

      const durationHours =
        (bounds.endExclusive.getTime() - bounds.start.getTime()) /
        1000 /
        60 /
        60;

      expect(durationHours).toBe(25);
    });

    it("creates Bogota period boundaries without DST changes", () => {
      const bounds = getCompanyDateRangeBounds(
        "2026-07-27",
        "2026-08-02",
        "America/Bogota"
      );

      expect(bounds.startIso).toBe("2026-07-27T05:00:00.000Z");
      expect(bounds.endIso).toBe("2026-08-03T05:00:00.000Z");
    });

    it("rejects an end date before the start date", () => {
      expect(() =>
        getCompanyDateRangeBounds(
          "2026-08-02",
          "2026-07-27",
          "America/Toronto"
        )
      ).toThrow("Payment period end cannot be before its start.");
    });

    it("rejects an invalid timezone", () => {
      expect(() =>
        getCompanyDateRangeBounds(
          "2026-07-27",
          "2026-08-02",
          "Invalid/Timezone"
        )
      ).toThrow("Invalid IANA timezone");
    });
  });
});
