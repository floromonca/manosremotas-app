import { createHash } from "node:crypto";
import { supabaseAdmin } from "../supabaseAdmin";

const REVIEW_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

type EstimateSnapshot = {
  estimate?: {
    estimate_id?: string | null;
    estimate_number?: string | null;
    title?: string | null;
    description?: string | null;
    status?: string | null;
    priority?: string | null;
    customer_name?: string | null;
    customer_email?: string | null;
    customer_phone?: string | null;
    site_label?: string | null;
    service_address?: string | null;
    valid_until?: string | null;
    subtotal_amount?: number | null;
    tax_amount?: number | null;
    total_amount?: number | null;
    notes?: string | null;
    created_at?: string | null;
  };
  provider?: {
    company_name?: string | null;
    legal_name?: string | null;
    company_email?: string | null;
    company_phone?: string | null;
    company_website?: string | null;
    address_line_1?: string | null;
    address_line_2?: string | null;
    city?: string | null;
    state_province?: string | null;
    postal_code?: string | null;
    country_code?: string | null;
    currency_code?: string | null;
    tax_registration?: string | null;
    logo_url?: string | null;
  };
};

type EstimateItemSnapshot = {
  estimate_item_id?: string | null;
  item_order?: number | null;
  description?: string | null;
  quantity?: number | null;
  unit?: string | null;
  unit_price?: number | null;
  tax_rate?: number | null;
  subtotal_amount?: number | null;
  tax_amount?: number | null;
  total_amount?: number | null;
  notes?: string | null;
};

type CustomerResponseRow = {
  action: "approved" | "changes_requested" | "declined";
  responder_name: string;
  responder_email: string;
  comment: string | null;
  responded_at: string;
  resulting_status: string;
};

export type ActiveEstimateReview = {
  state: "active";
  tokenId: string;
  estimateId: string;
  revisionId: string;
  companyId: string;
  revisionNumber: number;
  expiresAt: string | null;
  snapshot: EstimateSnapshot;
  items: EstimateItemSnapshot[];
};

export type CompletedEstimateReview = {
  state: "responded";
  tokenId: string;
  estimateId: string;
  revisionId: string;
  companyId: string;
  revisionNumber: number;
  expiresAt: string | null;
  snapshot: EstimateSnapshot;
  items: EstimateItemSnapshot[];
  response: CustomerResponseRow;
};

export type UnavailableEstimateReview = {
  state: "invalid" | "expired" | "revoked";
};

export type EstimateReviewResult =
  | ActiveEstimateReview
  | CompletedEstimateReview
  | UnavailableEstimateReview;

function hashReviewToken(token: string) {
  return createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
}

function isValidReviewTokenFormat(token: string) {
  return REVIEW_TOKEN_PATTERN.test(token);
}

function isExpired(expiresAt: string | null) {
  if (!expiresAt) return false;

  const expiryTime = new Date(expiresAt).getTime();

  if (Number.isNaN(expiryTime)) return true;

  return expiryTime <= Date.now();
}

function normalizeSnapshot(value: unknown): EstimateSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return value as EstimateSnapshot;
}

function normalizeItems(value: unknown): EstimateItemSnapshot[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter(
      (item): item is EstimateItemSnapshot =>
        Boolean(item) &&
        typeof item === "object" &&
        !Array.isArray(item),
    )
    .sort(
      (left, right) =>
        Number(left.item_order ?? 0) -
        Number(right.item_order ?? 0),
    );
}

export async function getEstimateReview(
  rawToken: string,
): Promise<EstimateReviewResult> {
  const token = String(rawToken || "").trim();

  if (!isValidReviewTokenFormat(token)) {
    return { state: "invalid" };
  }

  const tokenHash = hashReviewToken(token);

  const { data: tokenRow, error: tokenError } =
    await supabaseAdmin
      .from("estimate_review_tokens")
      .select(`
        estimate_review_token_id,
        estimate_id,
        estimate_revision_id,
        company_id,
        expires_at,
        revoked_at
      `)
      .eq("token_hash", tokenHash)
      .maybeSingle();

  if (tokenError) {
    console.error(
      "Estimate public review token lookup error:",
      tokenError,
    );

    throw new Error("Estimate review lookup failed");
  }

  if (!tokenRow) {
    return { state: "invalid" };
  }

  if (tokenRow.revoked_at) {
    return { state: "revoked" };
  }

  if (isExpired(tokenRow.expires_at)) {
    return { state: "expired" };
  }

  const { data: revision, error: revisionError } =
    await supabaseAdmin
      .from("estimate_revisions")
      .select(`
        estimate_revision_id,
        estimate_id,
        company_id,
        revision_number,
        estimate_snapshot,
        estimate_items_snapshot
      `)
      .eq(
        "estimate_revision_id",
        tokenRow.estimate_revision_id,
      )
      .eq("estimate_id", tokenRow.estimate_id)
      .eq("company_id", tokenRow.company_id)
      .maybeSingle();

  if (revisionError) {
    console.error(
      "Estimate public review revision lookup error:",
      revisionError,
    );

    throw new Error("Estimate revision lookup failed");
  }

  if (!revision) {
    return { state: "invalid" };
  }

  const snapshot = normalizeSnapshot(
    revision.estimate_snapshot,
  );

  const items = normalizeItems(
    revision.estimate_items_snapshot,
  );

  const baseResult = {
    tokenId: tokenRow.estimate_review_token_id,
    estimateId: tokenRow.estimate_id,
    revisionId: revision.estimate_revision_id,
    companyId: tokenRow.company_id,
    revisionNumber: Number(revision.revision_number),
    expiresAt: tokenRow.expires_at,
    snapshot,
    items,
  };

  const { data: response, error: responseError } =
    await supabaseAdmin
      .from("estimate_customer_responses")
      .select(`
        action,
        responder_name,
        responder_email,
        comment,
        responded_at,
        resulting_status
      `)
      .eq(
        "estimate_review_token_id",
        tokenRow.estimate_review_token_id,
      )
      .maybeSingle();

  if (responseError) {
    console.error(
      "Estimate public review response lookup error:",
      responseError,
    );

    throw new Error("Estimate response lookup failed");
  }

  if (response) {
    return {
      state: "responded",
      ...baseResult,
      response: response as CustomerResponseRow,
    };
  }

  return {
    state: "active",
    ...baseResult,
  };
}

export const __debug_get_estimate_review = {
  hashReviewToken,
  isValidReviewTokenFormat,
  isExpired,
  normalizeSnapshot,
  normalizeItems,
};
