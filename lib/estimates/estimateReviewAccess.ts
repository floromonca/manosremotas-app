import { createHash, randomBytes } from "node:crypto";
import { supabaseAdmin } from "../supabaseAdmin";

const TOKEN_BYTES = 32;
const MAX_REVISION_INSERT_ATTEMPTS = 3;

type EstimateReviewItemInput = {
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

type EstimateReviewEstimateInput = {
  estimate_id: string;
  company_id: string;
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

type EstimateReviewCompanyInput = {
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

type CreateEstimateReviewAccessInput = {
  estimate: EstimateReviewEstimateInput;
  items: EstimateReviewItemInput[];
  company: EstimateReviewCompanyInput;
  createdBy: string;
  expiresAt?: string | null;
};

type CreatedRevisionRow = {
  estimate_revision_id: string;
  revision_number: number;
};

type CreatedTokenRow = {
  estimate_review_token_id: string;
};

export type EstimateReviewAccess = {
  estimateId: string;
  estimateRevisionId: string;
  estimateReviewTokenId: string;
  revisionNumber: number;
  reviewToken: string;
  reviewUrl: string;
  expiresAt: string | null;
};

function resolveAppUrl() {
  const configuredUrl = String(
    process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "",
  ).trim();

  if (!configuredUrl) {
    throw new Error(
      "NEXT_PUBLIC_SITE_URL or NEXT_PUBLIC_APP_URL is not configured",
    );
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(configuredUrl);
  } catch {
    throw new Error(
      "NEXT_PUBLIC_SITE_URL or NEXT_PUBLIC_APP_URL is not a valid URL",
    );
  }

  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    throw new Error("The configured application URL must use HTTP or HTTPS");
  }

  return parsedUrl.toString().replace(/\/+$/, "");
}

function generateReviewToken() {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

function hashReviewToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function buildEstimateSnapshot(
  estimate: EstimateReviewEstimateInput,
  company: EstimateReviewCompanyInput,
) {
  return {
    estimate: {
      estimate_id: estimate.estimate_id,
      estimate_number: estimate.estimate_number ?? null,
      title: estimate.title ?? null,
      description: estimate.description ?? null,
      status: estimate.status ?? null,
      priority: estimate.priority ?? null,
      customer_name: estimate.customer_name ?? null,
      customer_email: estimate.customer_email ?? null,
      customer_phone: estimate.customer_phone ?? null,
      site_label: estimate.site_label ?? null,
      service_address: estimate.service_address ?? null,
      valid_until: estimate.valid_until ?? null,
      subtotal_amount: Number(estimate.subtotal_amount ?? 0),
      tax_amount: Number(estimate.tax_amount ?? 0),
      total_amount: Number(estimate.total_amount ?? 0),
      notes: estimate.notes ?? null,
      created_at: estimate.created_at ?? null,
    },
    provider: {
      company_name: company.company_name ?? null,
      legal_name: company.legal_name ?? null,
      company_email: company.company_email ?? null,
      company_phone: company.company_phone ?? null,
      company_website: company.company_website ?? null,
      address_line_1: company.address_line_1 ?? null,
      address_line_2: company.address_line_2 ?? null,
      city: company.city ?? null,
      state_province: company.state_province ?? null,
      postal_code: company.postal_code ?? null,
      country_code: company.country_code ?? null,
      currency_code: company.currency_code ?? null,
      tax_registration: company.tax_registration ?? null,
      logo_url: company.logo_url ?? null,
    },
  };
}

function buildItemsSnapshot(items: EstimateReviewItemInput[]) {
  return [...items]
    .sort(
      (left, right) =>
        Number(left.item_order ?? 0) - Number(right.item_order ?? 0),
    )
    .map((item) => ({
      estimate_item_id: item.estimate_item_id ?? null,
      item_order: Number(item.item_order ?? 0),
      description: item.description ?? null,
      quantity: Number(item.quantity ?? 0),
      unit: item.unit ?? "each",
      unit_price: Number(item.unit_price ?? 0),
      tax_rate: Number(item.tax_rate ?? 0),
      subtotal_amount: Number(item.subtotal_amount ?? 0),
      tax_amount: Number(item.tax_amount ?? 0),
      total_amount: Number(item.total_amount ?? 0),
      notes: item.notes ?? null,
    }));
}

export async function deleteIssuedEstimateReviewAccess(
  estimateReviewTokenId: string | null,
  estimateRevisionId: string | null,
) {
  if (estimateReviewTokenId) {
    const { error } = await supabaseAdmin
      .from("estimate_review_tokens")
      .delete()
      .eq("estimate_review_token_id", estimateReviewTokenId);

    if (error) {
      console.error(
        "Estimate review token cleanup failed:",
        error,
      );
    }
  }

  if (estimateRevisionId) {
    const { error } = await supabaseAdmin
      .from("estimate_revisions")
      .delete()
      .eq("estimate_revision_id", estimateRevisionId);

    if (error) {
      console.error(
        "Estimate revision cleanup failed:",
        error,
      );
    }
  }
}

async function createRevision(
  input: CreateEstimateReviewAccessInput,
): Promise<CreatedRevisionRow> {
  const estimateSnapshot = buildEstimateSnapshot(
    input.estimate,
    input.company,
  );

  const itemsSnapshot = buildItemsSnapshot(input.items);

  for (
    let attempt = 1;
    attempt <= MAX_REVISION_INSERT_ATTEMPTS;
    attempt += 1
  ) {
    const { data: latestRevision, error: latestRevisionError } =
      await supabaseAdmin
        .from("estimate_revisions")
        .select("revision_number")
        .eq("estimate_id", input.estimate.estimate_id)
        .order("revision_number", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (latestRevisionError) {
      throw new Error(
        `Estimate revision lookup failed: ${latestRevisionError.message}`,
      );
    }

    const revisionNumber =
      Number(latestRevision?.revision_number ?? 0) + 1;

    const { data: createdRevision, error: revisionInsertError } =
      await supabaseAdmin
        .from("estimate_revisions")
        .insert({
          estimate_id: input.estimate.estimate_id,
          company_id: input.estimate.company_id,
          revision_number: revisionNumber,
          estimate_snapshot: estimateSnapshot,
          estimate_items_snapshot: itemsSnapshot,
          snapshot_schema_version: 1,
          created_by: input.createdBy,
        })
        .select("estimate_revision_id, revision_number")
        .single();

    if (!revisionInsertError && createdRevision) {
      return createdRevision as CreatedRevisionRow;
    }

    const isRevisionConflict =
      revisionInsertError?.code === "23505";

    if (
      !isRevisionConflict ||
      attempt === MAX_REVISION_INSERT_ATTEMPTS
    ) {
      throw new Error(
        `Estimate revision creation failed: ${
          revisionInsertError?.message || "Unknown database error"
        }`,
      );
    }
  }

  throw new Error("Estimate revision creation failed");
}

export async function createEstimateReviewAccess(
  input: CreateEstimateReviewAccessInput,
): Promise<EstimateReviewAccess> {
  const appUrl = resolveAppUrl();

  const reviewToken = generateReviewToken();
  const tokenHash = hashReviewToken(reviewToken);
  const expiresAt = input.expiresAt ?? null;

  let estimateRevisionId: string | null = null;
  let estimateReviewTokenId: string | null = null;

  try {
    const revision = await createRevision(input);
    estimateRevisionId = revision.estimate_revision_id;

    const { data: createdToken, error: tokenInsertError } =
      await supabaseAdmin
        .from("estimate_review_tokens")
        .insert({
          estimate_id: input.estimate.estimate_id,
          estimate_revision_id: revision.estimate_revision_id,
          company_id: input.estimate.company_id,
          token_hash: tokenHash,
          expires_at: expiresAt,
          created_by: input.createdBy,
        })
        .select("estimate_review_token_id")
        .single();

    if (tokenInsertError || !createdToken) {
      throw new Error(
        `Estimate review token creation failed: ${
          tokenInsertError?.message || "No token row returned"
        }`,
      );
    }

    estimateReviewTokenId = (
      createdToken as CreatedTokenRow
    ).estimate_review_token_id;

    return {
      estimateId: input.estimate.estimate_id,
      estimateRevisionId: revision.estimate_revision_id,
      estimateReviewTokenId,
      revisionNumber: revision.revision_number,
      reviewToken,
      reviewUrl:
        `${appUrl}/estimate-review/` +
        encodeURIComponent(reviewToken),
      expiresAt,
    };
  } catch (error) {
    await deleteIssuedEstimateReviewAccess(
      estimateReviewTokenId,
      estimateRevisionId,
    );

    throw error;
  }
}

export async function revokePreviousEstimateReviewAccess(
  access: Pick<
    EstimateReviewAccess,
    "estimateId" | "estimateReviewTokenId"
  >,
  revokedBy: string,
) {
  const revokedAt = new Date().toISOString();

  const { error } = await supabaseAdmin
    .from("estimate_review_tokens")
    .update({
      revoked_at: revokedAt,
      revoked_by: revokedBy,
      updated_at: revokedAt,
    })
    .eq("estimate_id", access.estimateId)
    .is("revoked_at", null)
    .neq(
      "estimate_review_token_id",
      access.estimateReviewTokenId,
    );

  if (error) {
    throw new Error(
      `Previous Estimate review links could not be revoked: ${error.message}`,
    );
  }
}

export const __debug_estimate_review_access = {
  resolveAppUrl,
  generateReviewToken,
  hashReviewToken,
  buildEstimateSnapshot,
  buildItemsSnapshot,
};
