import { describe, expect, it, vi } from "vitest";

vi.mock("../supabaseAdmin", () => ({
  supabaseAdmin: {},
}));

import { __debug_get_estimate_review } from "./getEstimateReview";

const {
  hashReviewToken,
  isValidReviewTokenFormat,
  isExpired,
  normalizeSnapshot,
  normalizeItems,
} = __debug_get_estimate_review;

describe("public Estimate review reader helpers", () => {
  it("accepts only 43-character URL-safe tokens", () => {
    expect(
      isValidReviewTokenFormat(
        "abcdefghijklmnopqrstuvwxyzABCDEFGH123456789",
      ),
    ).toBe(true);

    expect(isValidReviewTokenFormat("short-token")).toBe(false);
    expect(
      isValidReviewTokenFormat(
        "abcdefghijklmnopqrstuvwxyzABCDEFGH12345678!",
      ),
    ).toBe(false);
  });

  it("hashes tokens as lowercase SHA-256 hex", () => {
    const hash = hashReviewToken(
      "abcdefghijklmnopqrstuvwxyzABCDEFGH123456789",
    );

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("detects expired timestamps", () => {
    expect(isExpired(null)).toBe(false);
    expect(isExpired("2000-01-01T00:00:00.000Z")).toBe(true);
    expect(isExpired("2999-01-01T00:00:00.000Z")).toBe(false);
    expect(isExpired("not-a-date")).toBe(true);
  });

  it("normalizes invalid snapshots safely", () => {
    expect(normalizeSnapshot(null)).toEqual({});
    expect(normalizeSnapshot([])).toEqual({});
    expect(
      normalizeSnapshot({
        estimate: { estimate_number: "EST-1" },
      }),
    ).toEqual({
      estimate: { estimate_number: "EST-1" },
    });
  });

  it("normalizes and sorts Estimate items", () => {
    const items = normalizeItems([
      {
        estimate_item_id: "second",
        item_order: 2,
      },
      null,
      "invalid",
      {
        estimate_item_id: "first",
        item_order: 1,
      },
    ]);

    expect(
      items.map((item) => item.estimate_item_id),
    ).toEqual(["first", "second"]);
  });
});
