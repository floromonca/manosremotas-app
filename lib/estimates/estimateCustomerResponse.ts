import { createHash } from "node:crypto";

const REVIEW_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ESTIMATE_CUSTOMER_RESPONSE_ACTIONS = [
  "approved",
  "changes_requested",
  "declined",
] as const;

export type EstimateCustomerResponseAction =
  (typeof ESTIMATE_CUSTOMER_RESPONSE_ACTIONS)[number];

export type EstimateCustomerResponseInput = {
  action: EstimateCustomerResponseAction;
  responderName: string;
  responderEmail: string;
  comment: string | null;
};

export type EstimateCustomerResponseValidation =
  | {
      ok: true;
      value: EstimateCustomerResponseInput;
    }
  | {
      ok: false;
      error: string;
    };

type RpcErrorLike = {
  code?: string | null;
  message?: string | null;
};

export type PublicEstimateResponseError = {
  status: number;
  error: string;
};

function normalizeSingleLine(
  value: unknown,
  maxLength: number,
) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function normalizeComment(
  value: unknown,
  maxLength: number,
) {
  const normalized = String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim()
    .slice(0, maxLength);

  return normalized || null;
}

export function isValidEstimateReviewToken(token: string) {
  return REVIEW_TOKEN_PATTERN.test(token);
}

export function hashEstimateReviewToken(token: string) {
  return createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
}

export function isEstimateCustomerResponseAction(
  value: unknown,
): value is EstimateCustomerResponseAction {
  return (
    typeof value === "string" &&
    ESTIMATE_CUSTOMER_RESPONSE_ACTIONS.includes(
      value as EstimateCustomerResponseAction,
    )
  );
}

export function validateEstimateCustomerResponse(
  body: unknown,
): EstimateCustomerResponseValidation {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      error: "Invalid request body.",
    };
  }

  const input = body as Record<string, unknown>;

  if (!isEstimateCustomerResponseAction(input.action)) {
    return {
      ok: false,
      error: "Choose a valid Estimate response.",
    };
  }

  const responderName = normalizeSingleLine(
    input.responderName,
    200,
  );

  if (!responderName) {
    return {
      ok: false,
      error: "Your name is required.",
    };
  }

  const responderEmail = normalizeSingleLine(
    input.responderEmail,
    320,
  ).toLowerCase();

  if (!EMAIL_PATTERN.test(responderEmail)) {
    return {
      ok: false,
      error: "Enter a valid email address.",
    };
  }

  const comment = normalizeComment(input.comment, 5000);

  if (
    input.action === "changes_requested" &&
    !comment
  ) {
    return {
      ok: false,
      error:
        "Describe the changes you would like the provider to make.",
    };
  }

  return {
    ok: true,
    value: {
      action: input.action,
      responderName,
      responderEmail,
      comment,
    },
  };
}

export function mapEstimateResponseRpcError(
  error: RpcErrorLike,
): PublicEstimateResponseError {
  const message = String(error.message || "");
  const normalizedMessage = message.toLowerCase();

  if (
    error.code === "P0002" ||
    normalizedMessage.includes("was not found")
  ) {
    return {
      status: 404,
      error:
        "This Estimate review link is invalid or no longer available.",
    };
  }

  if (normalizedMessage.includes("revoked")) {
    return {
      status: 409,
      error:
        "This link was replaced by a newer Estimate revision.",
    };
  }

  if (normalizedMessage.includes("expired")) {
    return {
      status: 410,
      error: "This Estimate review link has expired.",
    };
  }

  if (
    normalizedMessage.includes(
      "only a sent estimate can receive",
    )
  ) {
    return {
      status: 409,
      error:
        "This Estimate can no longer receive a customer response.",
    };
  }

  if (
    error.code === "22023" ||
    normalizedMessage.includes("required") ||
    normalizedMessage.includes("too long")
  ) {
    return {
      status: 400,
      error: "The submitted response is not valid.",
    };
  }

  return {
    status: 500,
    error:
      "Your response could not be recorded. Please try again.",
  };
}

export const __debug_estimate_customer_response = {
  normalizeSingleLine,
  normalizeComment,
};
