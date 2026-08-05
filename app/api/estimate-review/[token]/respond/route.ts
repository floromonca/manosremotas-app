import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../../lib/supabaseAdmin";
import {
  hashEstimateReviewToken,
  isValidEstimateReviewToken,
  mapEstimateResponseRpcError,
  validateEstimateCustomerResponse,
} from "../../../../../lib/estimates/estimateCustomerResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type EstimateResponseRpcResult = {
  ok?: boolean;
  already_recorded?: boolean;
  response_id?: string;
  estimate_id?: string;
  revision_number?: number;
  action?: string;
  status?: string;
  responded_at?: string;
};

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
    },
  });
}

export async function POST(
  request: Request,
  context: {
    params: Promise<{
      token: string;
    }>;
  },
) {
  try {
    const { token: rawToken } = await context.params;
    const token = String(rawToken || "").trim();

    if (!isValidEstimateReviewToken(token)) {
      return jsonResponse(
        {
          ok: false,
          error:
            "This Estimate review link is invalid or no longer available.",
        },
        404,
      );
    }

    const body = await request.json().catch(() => null);
    const validation =
      validateEstimateCustomerResponse(body);

    if (!validation.ok) {
      return jsonResponse(
        {
          ok: false,
          error: validation.error,
        },
        400,
      );
    }

    const userAgent = String(
      request.headers.get("user-agent") || "",
    )
      .trim()
      .slice(0, 1000);

    const tokenHash = hashEstimateReviewToken(token);

    const { data, error } = await supabaseAdmin.rpc(
      "submit_estimate_customer_response",
      {
        p_token_hash: tokenHash,
        p_action: validation.value.action,
        p_responder_name:
          validation.value.responderName,
        p_responder_email:
          validation.value.responderEmail,
        p_comment: validation.value.comment,
        p_user_agent: userAgent || null,
        p_ip_hash: null,
      },
    );

    if (error) {
      console.error(
        "Public Estimate customer response RPC error:",
        {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
        },
      );

      const publicError =
        mapEstimateResponseRpcError(error);

      return jsonResponse(
        {
          ok: false,
          error: publicError.error,
        },
        publicError.status,
      );
    }

    const result =
      (data || {}) as EstimateResponseRpcResult;

    if (!result.ok) {
      console.error(
        "Public Estimate customer response returned an invalid result:",
        result,
      );

      return jsonResponse(
        {
          ok: false,
          error:
            "Your response could not be recorded. Please try again.",
        },
        500,
      );
    }

    return jsonResponse(
      {
        ok: true,
        alreadyRecorded:
          Boolean(result.already_recorded),
        responseId: result.response_id || null,
        estimateId: result.estimate_id || null,
        revisionNumber:
          Number(result.revision_number || 0) || null,
        action: result.action || null,
        status: result.status || null,
        respondedAt: result.responded_at || null,
        message: result.already_recorded
          ? "Your response was already recorded."
          : result.action === "approved"
            ? "Thank you. The Estimate has been approved."
            : result.action === "changes_requested"
              ? "Your requested changes were sent to the provider."
              : "Your response has been recorded.",
      },
      200,
    );
  } catch (error) {
    console.error(
      "Public Estimate customer response route error:",
      error,
    );

    return jsonResponse(
      {
        ok: false,
        error:
          "Your response could not be recorded. Please try again.",
      },
      500,
    );
  }
}
