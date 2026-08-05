import { NextResponse } from "next/server";
import chromium from "@sparticuz/chromium";
import { chromium as playwright } from "playwright-core";
import { createServerSupabase } from "../../../../../lib/supabase/server";
import { supabaseAdmin } from "../../../../../lib/supabaseAdmin";
import { canManageEstimates } from "../../../../../lib/security/roles";
import { buildEstimatePdfFileName } from "../../../../../lib/estimateFileNames";
import { renderEstimateHtml } from "../../../../../lib/estimates/renderEstimateHtml";

export const runtime = "nodejs";

type MembershipRow = {
  company_id: string;
  role: string;
};

export async function GET(
  request: Request,
  context: { params: Promise<{ estimateId: string }> },
) {
  let browser: Awaited<ReturnType<typeof playwright.launch>> | null = null;

  try {
    const { estimateId } = await context.params;

    if (!estimateId) {
      return new NextResponse("Estimate ID is required", {
        status: 400,
      });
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
        return new NextResponse("Unauthorized", {
          status: 401,
        });
      }

      authenticatedUserId = user.id;
    } else {
      const supabase = await createServerSupabase();

      const {
        data: { user },
        error: cookieUserError,
      } = await supabase.auth.getUser();

      if (cookieUserError || !user) {
        return new NextResponse("Unauthorized", {
          status: 401,
        });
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
        "Estimate PDF membership lookup error:",
        membershipsError,
      );

      return new NextResponse("Access validation failed", {
        status: 500,
      });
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
      console.error("Estimate PDF lookup error:", estimateError);

      return new NextResponse("Estimate lookup failed", {
        status: 500,
      });
    }

    if (!estimate) {
      return new NextResponse("Estimate not found", {
        status: 404,
      });
    }

    const membership = membershipList.find(
      (item) => item.company_id === estimate.company_id,
    );

    if (!membership || !canManageEstimates(membership.role)) {
      return new NextResponse("Access denied for this estimate", {
        status: 403,
      });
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
      console.error("Estimate PDF company lookup error:", companyError);

      return new NextResponse("Company lookup failed", {
        status: 500,
      });
    }

    const sortedItems = [...(estimate.estimate_items || [])].sort(
      (a, b) => Number(a.item_order || 0) - Number(b.item_order || 0),
    );

    const html = renderEstimateHtml({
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

    await page.setContent(html, {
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

    const pdfFileName = buildEstimatePdfFileName({
      estimateNumber:
        estimate.estimate_number || estimate.title || "Estimate",
      customerName: estimate.customer_name,
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          `inline; filename="${pdfFileName}"; ` +
          `filename*=UTF-8''${encodeURIComponent(pdfFileName)}`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (error) {
    console.error("Estimate PDF route error:", error);

    return new NextResponse("Error generating Estimate PDF", {
      status: 500,
    });
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}
