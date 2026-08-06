import {
  formatInTimeZone,
  fromZonedTime,
  toZonedTime,
} from "date-fns-tz";

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

function assertValidDateOnly(value: string) {
  const match = DATE_ONLY_PATTERN.exec(value);

  if (!match) {
    throw new Error(`Invalid date-only value: ${value}`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const testDate = new Date(Date.UTC(year, month - 1, day));

  if (
    testDate.getUTCFullYear() !== year ||
    testDate.getUTCMonth() !== month - 1 ||
    testDate.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${value}`);
  }
}

function normalizeTime(value: string) {
  const match = TIME_PATTERN.exec(value);

  if (!match) {
    throw new Error(`Invalid time value: ${value}`);
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? "0");

  if (
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    throw new Error(`Invalid time value: ${value}`);
  }

  return [
    String(hour).padStart(2, "0"),
    String(minute).padStart(2, "0"),
    String(second).padStart(2, "0"),
  ].join(":");
}

export function isValidTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
    }).format(new Date());

    return true;
  } catch {
    return false;
  }
}

export function assertValidTimeZone(timeZone: string) {
  if (!timeZone || !isValidTimeZone(timeZone)) {
    throw new Error(`Invalid IANA timezone: ${timeZone}`);
  }
}

export function zonedLocalDateTimeToUtc(
  dateOnly: string,
  localTime: string,
  timeZone: string
) {
  assertValidDateOnly(dateOnly);
  assertValidTimeZone(timeZone);

  const normalizedTime = normalizeTime(localTime);

  return fromZonedTime(
    `${dateOnly}T${normalizedTime}`,
    timeZone
  );
}

export function addDateOnlyDays(dateOnly: string, days: number) {
  assertValidDateOnly(dateOnly);

  const [year, month, day] = dateOnly
    .split("-")
    .map(Number);

  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);

  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

export function getCompanyDateRangeBounds(
  startDate: string,
  endDate: string,
  timeZone: string
) {
  assertValidDateOnly(startDate);
  assertValidDateOnly(endDate);
  assertValidTimeZone(timeZone);

  if (endDate < startDate) {
    throw new Error(
      "Payment period end cannot be before its start."
    );
  }

  const start = zonedLocalDateTimeToUtc(
    startDate,
    "00:00:00",
    timeZone
  );

  const endExclusive = zonedLocalDateTimeToUtc(
    addDateOnlyDays(endDate, 1),
    "00:00:00",
    timeZone
  );

  return {
    start,
    endExclusive,
    startIso: start.toISOString(),
    endIso: endExclusive.toISOString(),
  };
}

export function formatInCompanyTimeZone(
  value: string | Date,
  timeZone: string,
  formatPattern: string
) {
  assertValidTimeZone(timeZone);

  return formatInTimeZone(
    value,
    timeZone,
    formatPattern
  );
}

export function toCompanyZonedDate(
  value: string | Date,
  timeZone: string
) {
  assertValidTimeZone(timeZone);

  return toZonedTime(value, timeZone);
}
