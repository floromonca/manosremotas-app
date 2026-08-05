import { describe, expect, it } from "vitest";
import {
  __debug_estimate_customer_response,
  hashEstimateReviewToken,
  isValidEstimateReviewToken,
  mapEstimateResponseRpcError,
  validateEstimateCustomerResponse,
} from "./estimateCustomerResponse";

describe("Estimate customer response API helpers", () => {
  it("accepts only secure 43-character URL-safe tokens", () => {
    const validToken =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq";

    expect(validToken).toHaveLength(43);
    expect(isValidEstimateReviewToken(validToken)).toBe(true);
    expect(isValidEstimateReviewToken(`${validToken}!`)).toBe(
      false,
    );
    expect(isValidEstimateReviewToken("invalid")).toBe(false);
  });

  it("hashes the token as lowercase SHA-256 hex", () => {
    const hash = hashEstimateReviewToken(
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq",
    );

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("normalizes a valid approval response", () => {
    const result = validateEstimateCustomerResponse({
      action: "approved",
      responderName: "  Alice   Approver ",
      responderEmail: " ALICE@EXAMPLE.COM ",
      comment: " Approved as proposed. ",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        action: "approved",
        responderName: "Alice Approver",
        responderEmail: "alice@example.com",
        comment: "Approved as proposed.",
      },
    });
  });

  it("requires a comment when changes are requested", () => {
    const result = validateEstimateCustomerResponse({
      action: "changes_requested",
      responderName: "Charlie Customer",
      responderEmail: "charlie@example.com",
      comment: "   ",
    });

    expect(result).toEqual({
      ok: false,
      error:
        "Describe the changes you would like the provider to make.",
    });
  });

  it("rejects invalid actions, names, and emails", () => {
    expect(
      validateEstimateCustomerResponse({
        action: "delete",
        responderName: "Customer",
        responderEmail: "customer@example.com",
      }).ok,
    ).toBe(false);

    expect(
      validateEstimateCustomerResponse({
        action: "approved",
        responderName: "",
        responderEmail: "customer@example.com",
      }).ok,
    ).toBe(false);

    expect(
      validateEstimateCustomerResponse({
        action: "approved",
        responderName: "Customer",
        responderEmail: "invalid",
      }).ok,
    ).toBe(false);
  });

  it("normalizes multiline comments safely", () => {
    expect(
      __debug_estimate_customer_response.normalizeComment(
        "Line one\r\nLine two\rLine three",
        5000,
      ),
    ).toBe("Line one\nLine two\nLine three");
  });

  it("maps expected database failures to controlled responses", () => {
    expect(
      mapEstimateResponseRpcError({
        code: "P0002",
        message: "Estimate review link was not found",
      }),
    ).toEqual({
      status: 404,
      error:
        "This Estimate review link is invalid or no longer available.",
    });

    expect(
      mapEstimateResponseRpcError({
        code: "P0001",
        message: "Estimate review link has expired",
      }),
    ).toEqual({
      status: 410,
      error: "This Estimate review link has expired.",
    });

    expect(
      mapEstimateResponseRpcError({
        code: "P0001",
        message:
          "Only a sent Estimate can receive a customer response",
      }),
    ).toEqual({
      status: 409,
      error:
        "This Estimate can no longer receive a customer response.",
    });
  });

  it("does not expose unexpected database errors", () => {
    expect(
      mapEstimateResponseRpcError({
        code: "XX000",
        message:
          "sensitive internal database implementation detail",
      }),
    ).toEqual({
      status: 500,
      error:
        "Your response could not be recorded. Please try again.",
    });
  });
});
