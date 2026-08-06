import { NextResponse } from "next/server";
import chromium from "@sparticuz/chromium";
import { chromium as playwright } from "playwright-core";
import { Resend } from "resend";
import { createServerSupabase } from "../../../../../lib/supabase/server";
import { supabaseAdmin } from "../../../../../lib/supabaseAdmin";
import { canManageEstimates } from "../../../../../lib/security/roles";
import { buildEstimatePdfFileName } from "../../../../../lib/estimateFileNames";
import { renderEstimateHtml } from "../../../../../lib/estimates/renderEstimateHtml";
import {
  createEstimateReviewAccess,
  deleteIssuedEstimateReviewAccess,
  revokePreviousEstimateReviewAccess,
  type EstimateReviewAccess,
} from "../../../../../lib/estimates/estimateReviewAccess";

export const runtime = "nodejs";

const resend = new Resend(process.env.RESEND_API_KEY);

type MembershipRow = {
  company_id: string;
  role: string;
};

function escapeHtml(value: string | null | undefined) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function cleanEmailName(value: string) {
  return value.replace(/[<>"]/g, "").trim();
}

function formatEstimateSender(companyName: string, fromEmail: string) {
  const displayName =
    cleanEmailName(`${companyName} via ManosRemotas`) || "ManosRemotas";

  return `${displayName} <${fromEmail}>`;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ estimateId: string }> },
) {
  let browser: Awaited<ReturnType<typeof playwright.launch>> | null = null;
  let issuedReviewAccess: EstimateReviewAccess | null = null;
  let emailWasSent = false;

  try {
    const { estimateId } = await context.params;

    if (!estimateId) {
      return NextResponse.json(
        { ok: false, error: "Estimate ID is required" },
        { status: 400 },
      );
    }

    const authorizationHeader =
      request.headers.get("authorization") || "";

    const bearerToken = authorizationHeader
      .replace(/^Bearer\s+/i, "")
      .trim();

    let authenticatedUserId: string | null = null;

    if (bearerToken) {
      const {
        data: { user },
        error: bearerUserError,
      } = await supabaseAdmin.auth.getUser(bearerToken);

      if (bearerUserError || !user) {
        return NextResponse.json(
          { ok: false, error: "Unauthorized" },
          { status: 401 },
        );
      }

      authenticatedUserId = user.id;
    } else {
      const supabase = await createServerSupabase();

      const {
        data: { user },
        error: cookieUserError,
      } = await supabase.auth.getUser();

      if (cookieUserError || !user) {
        return NextResponse.json(
          { ok: false, error: "Unauthorized" },
          { status: 401 },
        );
      }

      authenticatedUserId = user.id;
    }

    const { data: memberships, error: membershipsError } =
      await supabaseAdmin
        .from("company_members")
        .select("company_id, role")
        .eq("user_id", authenticatedUserId);

    if (membershipsError) {
      console.error(
        "Estimate send membership lookup error:",
        membershipsError,
      );

      return NextResponse.json(
        { ok: false, error: "Access validation failed" },
        { status: 500 },
      );
    }

    const membershipList = (memberships || []) as MembershipRow[];

    const { data: estimate, error: estimateError } = await supabaseAdmin
      .from("estimates")
      .select(`
        estimate_id,
        company_id,
        estimate_number,
        title,
        description,
        status,
        priority,
        customer_name,
        customer_email,
        customer_phone,
        site_label,
        service_address,
        valid_until,
        subtotal_amount,
        tax_amount,
        total_amount,
        notes,
        created_at,
        estimate_items (
          estimate_item_id,
          item_order,
          description,
          quantity,
          unit,
          unit_price,
          tax_rate,
          subtotal_amount,
          tax_amount,
          total_amount,
          notes
        )
      `)
      .eq("estimate_id", estimateId)
      .maybeSingle();

    if (estimateError) {
      console.error("Estimate send lookup error:", estimateError);

      return NextResponse.json(
        { ok: false, error: "Estimate lookup failed" },
        { status: 500 },
      );
    }

    if (!estimate) {
      return NextResponse.json(
        { ok: false, error: "Estimate not found" },
        { status: 404 },
      );
    }

    const membership = membershipList.find(
      (item) => item.company_id === estimate.company_id,
    );

    if (!membership || !canManageEstimates(membership.role)) {
      return NextResponse.json(
        {
          ok: false,
          error: "You do not have permission to send this Estimate",
        },
        { status: 403 },
      );
    }

    const currentStatus = String(estimate.status || "draft").trim();

    if (
      !["draft", "sent", "changes_requested"].includes(currentStatus)
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Only Draft, Sent, or Changes Requested Estimates can be emailed",
        },
        { status: 400 },
      );
    }

    const customerEmail = String(estimate.customer_email || "").trim();

    if (!customerEmail) {
      return NextResponse.json(
        { ok: false, error: "Customer email is missing" },
        { status: 400 },
      );
    }

    if (!isValidEmail(customerEmail)) {
      return NextResponse.json(
        { ok: false, error: "Customer email is not valid" },
        { status: 400 },
      );
    }

    const { data: company, error: companyError } = await supabaseAdmin
      .from("companies")
      .select(`
        company_name,
        legal_name,
        company_email,
        company_phone,
        company_website,
        address_line_1,
        address_line_2,
        city,
        state_province,
        postal_code,
        country_code,
        currency_code,
        tax_registration,
        logo_url
      `)
      .eq("company_id", estimate.company_id)
      .maybeSingle();

    if (companyError) {
      console.error("Estimate send company lookup error:", companyError);

      return NextResponse.json(
        { ok: false, error: "Company lookup failed" },
        { status: 500 },
      );
    }

    const resendFrom = String(process.env.RESEND_FROM_EMAIL || "").trim();

    if (!resendFrom) {
      return NextResponse.json(
        { ok: false, error: "RESEND_FROM_EMAIL missing" },
        { status: 500 },
      );
    }

    if (resendFrom.includes("@resend.dev")) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Resend is using onboarding@resend.dev. Verify manosremotas.com and configure RESEND_FROM_EMAIL before sending Estimates to customers.",
        },
        { status: 500 },
      );
    }

    if (!isValidEmail(resendFrom)) {
      return NextResponse.json(
        { ok: false, error: "RESEND_FROM_EMAIL is not valid" },
        { status: 500 },
      );
    }

    const sortedItems = [...(estimate.estimate_items || [])].sort(
      (a, b) => Number(a.item_order || 0) - Number(b.item_order || 0),
    );

    const documentHtml = renderEstimateHtml({
      estimate,
      items: sortedItems,
      company: company || {},
    });

    const isLocalDevelopment = process.env.NODE_ENV !== "production";

    browser = await playwright.launch(
      isLocalDevelopment
        ? {
            channel: "chrome",
            headless: true,
          }
        : {
            args: chromium.args,
            executablePath: await chromium.executablePath(),
            headless: true,
          },
    );

    const page = await browser.newPage();

    await page.setContent(documentHtml, {
      waitUntil: "networkidle",
      timeout: 20000,
    });

    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: {
        top: "7mm",
        right: "10mm",
        bottom: "10mm",
        left: "10mm",
      },
    });

    const companyName =
      company?.legal_name ||
      company?.company_name ||
      "ManosRemotas";

    const customerName =
      estimate.customer_name || "Customer";

    const estimateReference =
      estimate.estimate_number ||
      estimate.title ||
      "Estimate";

    const currency =
      company?.currency_code || "CAD";

    const money = new Intl.NumberFormat(
      currency === "COP" ? "es-CO" : "en-CA",
      {
        style: "currency",
        currency,
        minimumFractionDigits: currency === "COP" ? 0 : 2,
        maximumFractionDigits: currency === "COP" ? 0 : 2,
      },
    ).format(Number(estimate.total_amount || 0));

    const pdfFileName = buildEstimatePdfFileName({
      estimateNumber: estimateReference,
      customerName: estimate.customer_name,
    });

    const replyTo =
      company?.company_email &&
      isValidEmail(String(company.company_email).trim())
        ? String(company.company_email).trim()
        : undefined;

    issuedReviewAccess = await createEstimateReviewAccess({
      estimate,
      items: sortedItems,
      company: company || {},
      createdBy: authenticatedUserId,
    });

    const reviewUrl = issuedReviewAccess.reviewUrl;

    const emailHtml = `
      <div style="margin:0;padding:24px;background:#f4f7fb;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
        <div style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
          <div style="padding:26px 28px;background:#f8fafc;border-bottom:1px solid #e5e7eb;">
            <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#667085;font-weight:800;margin-bottom:8px;">
              ${escapeHtml(companyName)}
            </div>

            <h1 style="margin:0;font-size:28px;line-height:1.2;color:#111827;">
              Estimate ${escapeHtml(estimateReference)}
            </h1>

            <p style="margin:18px 0 0;font-size:15px;line-height:1.65;color:#344054;">
              Hello ${escapeHtml(customerName)},<br/>
              Please find the Estimate from ${escapeHtml(companyName)} attached to this email.
            </p>
          </div>

          <div style="padding:24px 28px;">
            <div style="border:1px solid #e5e7eb;border-radius:14px;padding:18px;background:#ffffff;margin-bottom:20px;">
              <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#667085;font-weight:800;margin-bottom:10px;">
                Estimate summary
              </div>

              <div style="margin-bottom:8px;">
                <strong>Reference:</strong>
                ${escapeHtml(estimateReference)}
              </div>

              <div style="margin-bottom:8px;">
                <strong>Total:</strong>
                ${escapeHtml(money)}
              </div>

              ${
                estimate.valid_until
                  ? `
                    <div>
                      <strong>Valid until:</strong>
                      ${escapeHtml(estimate.valid_until)}
                    </div>
                  `
                  : ""
              }
            </div>

            <div style="font-size:14px;line-height:1.7;color:#475467;">
              The complete scope, items, pricing and terms are included in the attached PDF.
            </div>

            <div style="margin-top:22px;padding:20px;border:1px solid #bfdbfe;border-radius:14px;background:#eff6ff;">
              <div style="font-size:14px;line-height:1.65;color:#344054;margin-bottom:16px;">
                Review the Estimate online, then approve it, request changes, or decline it.
              </div>

              <table
                role="presentation"
                border="0"
                cellpadding="0"
                cellspacing="0"
                style="border-collapse:separate;width:auto;"
              >
                <tr>
                  <td
                    align="center"
                    bgcolor="#2563eb"
                    style="border-radius:10px;background:#2563eb;"
                  >
                    <a
                      href="${reviewUrl}"
                      target="_blank"
                      style="display:inline-block;min-width:190px;padding:14px 22px;border:1px solid #2563eb;border-radius:10px;background:#2563eb;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:800;line-height:18px;text-align:center;text-decoration:none;white-space:nowrap;"
                    >
                      Review Estimate
                    </a>
                  </td>
                </tr>
              </table>

              <div style="margin-top:16px;font-size:12px;line-height:1.6;color:#667085;">
                If the button does not open, copy and paste this secure link into your browser:
              </div>

              <div style="margin-top:6px;font-size:12px;line-height:1.6;word-break:break-all;">
                <a
                  href="${reviewUrl}"
                  target="_blank"
                  style="color:#1d4ed8;text-decoration:underline;"
                >
                  ${escapeHtml(reviewUrl)}
                </a>
              </div>

              <div style="margin-top:14px;font-size:11px;line-height:1.55;color:#667085;">
                This secure link opens the exact Estimate revision issued by ${escapeHtml(companyName)}.
              </div>
            </div>

            <div style="margin-top:22px;padding-top:18px;border-top:1px solid #e5e7eb;font-size:13px;color:#667085;">
              <div style="font-weight:800;color:#111827;margin-bottom:5px;">
                ${escapeHtml(companyName)}
              </div>

              ${
                company?.company_email
                  ? `<div>${escapeHtml(company.company_email)}</div>`
                  : ""
              }

              ${
                company?.company_phone
                  ? `<div>${escapeHtml(company.company_phone)}</div>`
                  : ""
              }
            </div>
          </div>
        </div>
      </div>
    `;

    const { data: sendData, error: sendError } =
      await resend.emails.send({
        from: formatEstimateSender(companyName, resendFrom),
        to: [customerEmail],
        replyTo,
        subject:
          currentStatus === "draft"
            ? `Estimate ${estimateReference} – ${money} from ${companyName}`
            : currentStatus === "changes_requested"
              ? `Revised Estimate ${estimateReference} – ${money} from ${companyName}`
              : `Estimate ${estimateReference} (Resent) – ${money} from ${companyName}`,
        html: emailHtml,
        attachments: [
          {
            filename: pdfFileName,
            content: Buffer.from(pdfBuffer),
          },
        ],
      });

    if (sendError) {
      console.error("Estimate Resend error:", sendError);

      await deleteIssuedEstimateReviewAccess(
        issuedReviewAccess.estimateReviewTokenId,
        issuedReviewAccess.estimateRevisionId,
      );

      issuedReviewAccess = null;

      return NextResponse.json(
        {
          ok: false,
          error: sendError.message || "Estimate email send failed",
        },
        { status: 500 },
      );
    }

    emailWasSent = true;

    try {
      await revokePreviousEstimateReviewAccess(
        issuedReviewAccess,
        authenticatedUserId,
      );
    } catch (revokeError) {
      console.error(
        "Estimate previous review link revocation error:",
        revokeError,
      );

      return NextResponse.json(
        {
          ok: false,
          error:
            "Email was sent, but previous review links could not be revoked",
        },
        { status: 500 },
      );
    }

    const sentAt = new Date().toISOString();
    const nextStatus =
      currentStatus === "draft" ||
      currentStatus === "changes_requested"
        ? "sent"
        : currentStatus;

    const { error: updateError } = await supabaseAdmin
      .from("estimates")
      .update({
        status: nextStatus,
        sent_by: authenticatedUserId,
        sent_at: sentAt,
        updated_at: sentAt,
      })
      .eq("estimate_id", estimateId)
      .eq("company_id", estimate.company_id);

    if (updateError) {
      console.error(
        "Estimate status update after email error:",
        updateError,
      );

      return NextResponse.json(
        {
          ok: false,
          error:
            "Email was sent and its review link is active, but the Estimate status could not be updated",
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      ok: true,
      message:
        currentStatus === "draft"
          ? "Estimate sent successfully"
          : currentStatus === "changes_requested"
            ? "Revised Estimate sent successfully"
            : "Estimate resent successfully",
      resendId: sendData?.id || null,
      status: nextStatus,
      sentAt,
    });
  } catch (error) {
    console.error("Estimate send route error:", error);

    if (issuedReviewAccess && !emailWasSent) {
      await deleteIssuedEstimateReviewAccess(
        issuedReviewAccess.estimateReviewTokenId,
        issuedReviewAccess.estimateRevisionId,
      );

      issuedReviewAccess = null;
    }

    return NextResponse.json(
      { ok: false, error: "Server error sending Estimate" },
      { status: 500 },
    );
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}
