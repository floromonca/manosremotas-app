import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../supabaseAdmin", () => ({
  supabaseAdmin: {},
}));

import { __debug_estimate_review_access } from "./estimateReviewAccess";

const {
  resolveAppUrl,
  generateReviewToken,
  hashReviewToken,
  buildEstimateSnapshot,
  buildItemsSnapshot,
} = __debug_estimate_review_access;

describe("estimate review access security helpers", () => {
  const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
  });

  afterEach(() => {
    if (originalSiteUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
    }

    if (originalAppUrl === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
    }
  });

  it("generates a URL-safe 256-bit token", () => {
    const token = generateReviewToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("generates a different token each time", () => {
    const tokens = new Set(
      Array.from({ length: 20 }, () => generateReviewToken()),
    );

    expect(tokens.size).toBe(20);
  });

  it("hashes tokens with deterministic SHA-256 lowercase hex", () => {
    const firstHash = hashReviewToken("customer-review-token");
    const secondHash = hashReviewToken("customer-review-token");
    const differentHash = hashReviewToken("different-token");

    expect(firstHash).toMatch(/^[0-9a-f]{64}$/);
    expect(firstHash).toBe(secondHash);
    expect(firstHash).not.toBe(differentHash);
  });

  it("prefers NEXT_PUBLIC_SITE_URL and removes trailing slashes", () => {
    process.env.NEXT_PUBLIC_SITE_URL =
      "https://portal.manosremotas.com///";
    process.env.NEXT_PUBLIC_APP_URL =
      "https://fallback.manosremotas.com";

    expect(resolveAppUrl()).toBe(
      "https://portal.manosremotas.com",
    );
  });

  it("uses NEXT_PUBLIC_APP_URL when SITE_URL is absent", () => {
    process.env.NEXT_PUBLIC_APP_URL =
      "http://localhost:3000/";

    expect(resolveAppUrl()).toBe("http://localhost:3000");
  });

  it("rejects a missing or unsafe application URL", () => {
    expect(() => resolveAppUrl()).toThrow(
      "NEXT_PUBLIC_SITE_URL or NEXT_PUBLIC_APP_URL is not configured",
    );

    process.env.NEXT_PUBLIC_APP_URL = "javascript:alert(1)";

    expect(() => resolveAppUrl()).toThrow(
      "The configured application URL must use HTTP or HTTPS",
    );
  });

  it("builds a public snapshot without internal notes", () => {
    const estimate = {
      estimate_id: "estimate-1",
      company_id: "company-1",
      estimate_number: "EST-1001",
      title: "Electrical service",
      customer_name: "Customer",
      total_amount: 1250,
      notes: "Public customer note",
      internal_notes: "Never expose this value",
    };

    const company = {
      company_name: "Example Services",
      currency_code: "CAD",
      internal_notes: "Private company note",
    };

    const snapshot = buildEstimateSnapshot(
      estimate,
      company,
    );

    const serialized = JSON.stringify(snapshot);

    expect(serialized).toContain("Public customer note");
    expect(serialized).not.toContain("Never expose this value");
    expect(serialized).not.toContain("Private company note");
    expect(serialized).not.toContain("internal_notes");
  });

  it("sorts item snapshots and includes only public fields", () => {
    const items = [
      {
        estimate_item_id: "item-2",
        item_order: 2,
        description: "Second",
        quantity: 1,
        unit_price: 200,
        internal_notes: "Private second note",
      },
      {
        estimate_item_id: "item-1",
        item_order: 1,
        description: "First",
        quantity: 2,
        unit_price: 100,
        notes: "Public item note",
        internal_notes: "Private first note",
      },
    ];

    const snapshot = buildItemsSnapshot(items);
    const serialized = JSON.stringify(snapshot);

    expect(snapshot.map((item) => item.estimate_item_id)).toEqual([
      "item-1",
      "item-2",
    ]);

    expect(serialized).toContain("Public item note");
    expect(serialized).not.toContain("Private first note");
    expect(serialized).not.toContain("Private second note");
    expect(serialized).not.toContain("internal_notes");
  });
});
