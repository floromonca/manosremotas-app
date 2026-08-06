import type { Metadata } from "next";
import {
  getEstimateReview,
  type ActiveEstimateReview,
  type CompletedEstimateReview,
} from "../../../lib/estimates/getEstimateReview";
import { EstimateResponseForm } from "./EstimateResponseForm";
import pageStyles from "./EstimateReviewPage.module.css";

export const dynamic = "force-dynamic";

type EstimateReviewPageProps = {
  params: Promise<{
    token: string;
  }>;
};

type AvailableReview =
  | ActiveEstimateReview
  | CompletedEstimateReview;

export const metadata: Metadata = {
  title: "Review Estimate | ManosRemotas",
  description:
    "Securely review an Estimate sent through ManosRemotas.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

function formatMoney(
  value: number | null | undefined,
  currency: string,
) {
  return new Intl.NumberFormat(
    currency === "COP" ? "es-CO" : "en-CA",
    {
      style: "currency",
      currency,
      minimumFractionDigits: currency === "COP" ? 0 : 2,
      maximumFractionDigits: currency === "COP" ? 0 : 2,
    },
  ).format(Number(value ?? 0));
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date);
}

function UnavailableCard({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <main style={styles.page}>
      <section style={styles.messageCard}>
        <div style={styles.logo}>MR</div>
        <div style={styles.eyebrow}>Secure Estimate Review</div>
        <h1 style={styles.messageTitle}>{title}</h1>
        <p style={styles.messageText}>{message}</p>
        <p style={styles.messageHelp}>
          Contact the service provider directly if you need a new
          review link.
        </p>
      </section>
    </main>
  );
}

function EstimateDocument({
  review,
  token,
}: {
  review: AvailableReview;
  token: string;
}) {
  const estimate = review.snapshot.estimate || {};
  const provider = review.snapshot.provider || {};

  const companyName =
    provider.legal_name ||
    provider.company_name ||
    "Service provider";

  const currency = provider.currency_code || "CAD";

  const providerAddress = [
    provider.address_line_1,
    provider.address_line_2,
    provider.city,
    provider.state_province,
    provider.postal_code,
    provider.country_code,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <main style={styles.page}>
      <div style={styles.shell}>
        <header style={styles.topBar}>
          <div>
            <div style={styles.brand}>ManosRemotas</div>
            <div style={styles.secureLabel}>
              Secure Estimate Review
            </div>
          </div>

          <div style={styles.revisionBadge}>
            Revision {review.revisionNumber}
          </div>
        </header>

        {review.state === "responded" ? (
          <section style={styles.responseBanner}>
            <div style={styles.responseIcon}>✓</div>
            <div style={styles.responseContent}>
              <strong>Response recorded</strong>
              <span>
                {review.response.action === "approved"
                  ? "This Estimate was approved."
                  : review.response.action ===
                      "changes_requested"
                    ? "Changes were requested for this Estimate."
                    : "This Estimate was declined."}
              </span>
              <small>
                Submitted {formatDate(review.response.responded_at)}
                {" by "}
                {review.response.responder_name}
              </small>
            </div>
          </section>
        ) : (
          <section style={styles.activeBanner}>
            <div style={styles.activeIcon}>✓</div>
            <div>
              <strong style={styles.activeTitle}>
                Review this Estimate securely
              </strong>
              <div style={styles.activeText}>
                Confirm the scope, pricing, and terms below. Your
                response options are available at the end.
              </div>
            </div>
          </section>
        )}

        <section
          className={pageStyles.document}
          style={styles.document}
        >
          <div
            className={pageStyles.documentHeader}
            style={styles.documentHeader}
          >
            <div>
              <div style={styles.providerName}>
                {companyName}
              </div>

              <div style={styles.providerDetails}>
                {providerAddress && <div>{providerAddress}</div>}
                {provider.company_email && (
                  <div>{provider.company_email}</div>
                )}
                {provider.company_phone && (
                  <div>{provider.company_phone}</div>
                )}
                {provider.company_website && (
                  <div>{provider.company_website}</div>
                )}
              </div>
            </div>

            <div
              className={pageStyles.documentIdentity}
              style={styles.documentIdentity}
            >
              <div
                className={pageStyles.estimateWord}
                style={styles.estimateWord}
              >
                Estimate
              </div>
              <div style={styles.estimateNumber}>
                {estimate.estimate_number || "Estimate"}
              </div>
            </div>
          </div>

          <div
            className={pageStyles.infoGrid}
            style={styles.infoGrid}
          >
            <section style={styles.infoCard}>
              <div style={styles.infoLabel}>Prepared for</div>
              <div style={styles.infoValue}>
                {estimate.customer_name || "Customer"}
              </div>
              {estimate.customer_email && (
                <div style={styles.infoSecondary}>
                  {estimate.customer_email}
                </div>
              )}
              {estimate.customer_phone && (
                <div style={styles.infoSecondary}>
                  {estimate.customer_phone}
                </div>
              )}
            </section>

            <section style={styles.infoCard}>
              <div style={styles.infoLabel}>Estimate details</div>
              <div style={styles.infoRow}>
                <span>Created</span>
                <strong>{formatDate(estimate.created_at)}</strong>
              </div>
              <div style={styles.infoRow}>
                <span>Valid until</span>
                <strong>{formatDate(estimate.valid_until)}</strong>
              </div>
              <div style={styles.infoRow}>
                <span>Priority</span>
                <strong>
                  {String(estimate.priority || "medium").toUpperCase()}
                </strong>
              </div>
            </section>

            <section style={styles.infoCard}>
              <div style={styles.infoLabel}>Service location</div>
              <div style={styles.infoValue}>
                {estimate.site_label || "—"}
              </div>
              <div style={styles.infoSecondary}>
                {estimate.service_address || "—"}
              </div>
            </section>

            <section style={styles.infoCard}>
              <div style={styles.infoLabel}>Reference</div>
              <div style={styles.infoValue}>
                {estimate.title || "Estimate"}
              </div>
            </section>
          </div>

          {estimate.description && (
            <section style={styles.scopeCard}>
              <div style={styles.sectionTitle}>Scope of work</div>
              <div style={styles.preWrap}>
                {estimate.description}
              </div>
            </section>
          )}

          <div
            className={pageStyles.tableWrapper}
            style={styles.tableWrapper}
          >
            <table
              className={pageStyles.table}
              style={styles.table}
            >
              <thead>
                <tr>
                  <th style={styles.thDescription}>Description</th>
                  <th style={styles.thNumber}>Qty</th>
                  <th style={styles.th}>Unit</th>
                  <th style={styles.thNumber}>Unit price</th>
                  <th style={styles.thNumber}>Tax</th>
                  <th style={styles.thNumber}>Total</th>
                </tr>
              </thead>

              <tbody>
                {review.items.length > 0 ? (
                  review.items.map((item, index) => (
                    <tr
                      key={
                        item.estimate_item_id ||
                        `${item.item_order}-${index}`
                      }
                    >
                      <td
                        className={pageStyles.descriptionCell}
                        data-label="Description"
                        style={styles.tdDescription}
                      >
                        <strong>
                          {item.description || "Estimate item"}
                        </strong>
                        {item.notes && (
                          <div style={styles.itemNote}>
                            {item.notes}
                          </div>
                        )}
                      </td>
                      <td
                        data-label="Quantity"
                        style={styles.tdNumber}
                      >
                        {Number(item.quantity ?? 0)}
                      </td>
                      <td
                        data-label="Unit"
                        style={styles.td}
                      >
                        {item.unit || "each"}
                      </td>
                      <td
                        data-label="Unit price"
                        style={styles.tdNumber}
                      >
                        {formatMoney(item.unit_price, currency)}
                      </td>
                      <td
                        data-label="Tax"
                        style={styles.tdNumber}
                      >
                        {Number(item.tax_rate ?? 0)}%
                      </td>
                      <td
                        data-label="Total"
                        style={styles.tdNumber}
                      >
                        {formatMoney(item.total_amount, currency)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} style={styles.emptyCell}>
                      No Estimate items were included.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div
            className={pageStyles.totals}
            style={styles.totals}
          >
            <div style={styles.totalRow}>
              <span>Subtotal</span>
              <strong>
                {formatMoney(
                  estimate.subtotal_amount,
                  currency,
                )}
              </strong>
            </div>
            <div style={styles.totalRow}>
              <span>Tax</span>
              <strong>
                {formatMoney(estimate.tax_amount, currency)}
              </strong>
            </div>
            <div style={styles.grandTotal}>
              <span>Total</span>
              <strong>
                {formatMoney(estimate.total_amount, currency)}
              </strong>
            </div>
          </div>

          {estimate.notes && (
            <section style={styles.notesCard}>
              <div style={styles.sectionTitle}>Notes and terms</div>
              <div style={styles.preWrap}>{estimate.notes}</div>
            </section>
          )}

          <footer
            className={pageStyles.footer}
            style={styles.footer}
          >
            <div>
              This secure page displays the exact Estimate revision
              issued by {companyName}.
            </div>
            <div
              className={pageStyles.footerSecurity}
              style={styles.footerSecurity}
            >
              Secure customer review · Revision {review.revisionNumber}
            </div>
          </footer>
        </section>

        {review.state === "active" && (
          <section style={styles.responseSection}>
            <EstimateResponseForm
              token={token}
              defaultName={estimate.customer_name}
              defaultEmail={estimate.customer_email}
            />
          </section>
        )}
      </div>
    </main>
  );
}

export default async function EstimateReviewPage({
  params,
}: EstimateReviewPageProps) {
  const { token } = await params;

  try {
    const review = await getEstimateReview(token);

    if (review.state === "invalid") {
      return (
        <UnavailableCard
          title="Review link not found"
          message="This Estimate review link is invalid or no longer available."
        />
      );
    }

    if (review.state === "expired") {
      return (
        <UnavailableCard
          title="Review link expired"
          message="This Estimate review link has expired."
        />
      );
    }

    if (review.state === "revoked") {
      return (
        <UnavailableCard
          title="A newer Estimate is available"
          message="This link was replaced by a newer Estimate revision."
        />
      );
    }

    if (
      review.state === "active" ||
      review.state === "responded"
    ) {
      return (
        <EstimateDocument
          review={review}
          token={token}
        />
      );
    }

    return (
      <UnavailableCard
        title="Review link unavailable"
        message="This Estimate review link is no longer available."
      />
    );
  } catch (error) {
    console.error("Estimate review page error:", error);

    return (
      <UnavailableCard
        title="Estimate temporarily unavailable"
        message="The Estimate could not be loaded right now."
      />
    );
  }
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    padding: "28px 16px 64px",
    background:
      "radial-gradient(circle at top left, rgba(37, 99, 235, 0.08), transparent 30%), linear-gradient(180deg, #f4f7fb 0%, #eef2f6 100%)",
    color: "#1f2937",
    fontFamily:
      'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  shell: {
    width: "100%",
    maxWidth: 1080,
    margin: "0 auto",
  },
  topBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 16,
    marginBottom: 20,
    padding: "0 4px",
  },
  brand: {
    fontSize: 21,
    fontWeight: 900,
    color: "#0f172a",
    letterSpacing: "-0.02em",
  },
  secureLabel: {
    marginTop: 3,
    color: "#667085",
    fontSize: 13,
  },
  revisionBadge: {
    padding: "7px 12px",
    border: "1px solid #c7d2fe",
    borderRadius: 999,
    background: "#eef2ff",
    color: "#4338ca",
    fontSize: 12,
    fontWeight: 800,
  },
  activeBanner: {
    display: "flex",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 18,
    padding: "15px 18px",
    border: "1px solid #bfdbfe",
    borderRadius: 14,
    background: "rgba(239, 246, 255, 0.92)",
    color: "#1e3a8a",
    boxShadow: "0 8px 24px rgba(37, 99, 235, 0.06)",
  },
  activeIcon: {
    width: 28,
    height: 28,
    flex: "0 0 auto",
    borderRadius: 999,
    background: "#2563eb",
    color: "#ffffff",
    fontSize: 14,
    fontWeight: 900,
    lineHeight: "28px",
    textAlign: "center",
  },
  activeTitle: {
    display: "block",
    color: "#1e3a8a",
    fontSize: 14,
    lineHeight: 1.4,
  },
  activeText: {
    marginTop: 3,
    color: "#475569",
    fontSize: 13,
    lineHeight: 1.55,
  },
  responseBanner: {
    display: "flex",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 18,
    padding: "16px 18px",
    border: "1px solid #a7f3d0",
    borderRadius: 14,
    background: "#ecfdf5",
    color: "#065f46",
    boxShadow: "0 8px 24px rgba(5, 150, 105, 0.06)",
  },
  responseIcon: {
    width: 30,
    height: 30,
    flex: "0 0 auto",
    borderRadius: 999,
    background: "#059669",
    color: "#ffffff",
    fontWeight: 900,
    lineHeight: "30px",
    textAlign: "center",
  },
  responseContent: {
    display: "grid",
    gap: 3,
    fontSize: 14,
    lineHeight: 1.5,
  },
  document: {
    padding: "34px 36px 28px",
    border: "1px solid #e2e8f0",
    borderRadius: 22,
    background: "#ffffff",
    boxShadow:
      "0 24px 60px rgba(15, 23, 42, 0.09), 0 2px 8px rgba(15, 23, 42, 0.04)",
  },
  documentHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 32,
    paddingBottom: 26,
    borderBottom: "1px solid #cbd5e1",
  },
  providerName: {
    color: "#111827",
    fontSize: 22,
    fontWeight: 900,
  },
  providerDetails: {
    marginTop: 8,
    color: "#667085",
    fontSize: 13,
    lineHeight: 1.55,
  },
  documentIdentity: {
    textAlign: "right",
  },
  estimateWord: {
    color: "#0f172a",
    fontSize: 32,
    fontWeight: 900,
    letterSpacing: "-0.03em",
  },
  estimateNumber: {
    marginTop: 7,
    color: "#475467",
    fontSize: 15,
    fontWeight: 800,
  },
  infoGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: 12,
    marginTop: 24,
  },
  infoCard: {
    minWidth: 0,
    padding: "15px 16px",
    border: "1px solid #e2e8f0",
    borderRadius: 12,
    background: "#f8fafc",
  },
  infoLabel: {
    marginBottom: 8,
    color: "#667085",
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
  },
  infoValue: {
    color: "#111827",
    fontSize: 14,
    fontWeight: 800,
    lineHeight: 1.45,
  },
  infoSecondary: {
    marginTop: 4,
    color: "#667085",
    fontSize: 13,
    lineHeight: 1.45,
    overflowWrap: "anywhere",
  },
  infoRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: 14,
    marginTop: 6,
    color: "#475467",
    fontSize: 13,
  },
  scopeCard: {
    marginTop: 22,
    padding: "18px 20px",
    border: "1px solid #dbeafe",
    borderRadius: 14,
    background: "#f8fbff",
  },
  sectionTitle: {
    marginBottom: 8,
    color: "#111827",
    fontSize: 15,
    fontWeight: 900,
  },
  preWrap: {
    color: "#475467",
    fontSize: 14,
    lineHeight: 1.65,
    whiteSpace: "pre-wrap",
  },
  tableWrapper: {
    width: "100%",
    marginTop: 24,
    overflowX: "auto",
    border: "1px solid #e2e8f0",
    borderRadius: 14,
  },
  table: {
    width: "100%",
    minWidth: 760,
    borderCollapse: "collapse",
  },
  th: {
    padding: "10px 9px",
    borderBottom: "1px solid #d1d5db",
    background: "#f9fafb",
    color: "#475467",
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: "0.05em",
    textAlign: "left",
    textTransform: "uppercase",
  },
  thDescription: {
    padding: "10px 9px",
    borderBottom: "1px solid #d1d5db",
    background: "#f9fafb",
    color: "#475467",
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: "0.05em",
    textAlign: "left",
    textTransform: "uppercase",
  },
  thNumber: {
    padding: "10px 9px",
    borderBottom: "1px solid #d1d5db",
    background: "#f9fafb",
    color: "#475467",
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: "0.05em",
    textAlign: "right",
    textTransform: "uppercase",
  },
  td: {
    padding: "12px 9px",
    borderBottom: "1px solid #e5e7eb",
    color: "#475467",
    fontSize: 13,
    verticalAlign: "top",
  },
  tdDescription: {
    padding: "12px 9px",
    borderBottom: "1px solid #e5e7eb",
    color: "#111827",
    fontSize: 13,
    lineHeight: 1.45,
    verticalAlign: "top",
  },
  tdNumber: {
    padding: "12px 9px",
    borderBottom: "1px solid #e5e7eb",
    color: "#475467",
    fontSize: 13,
    textAlign: "right",
    whiteSpace: "nowrap",
    verticalAlign: "top",
  },
  itemNote: {
    marginTop: 4,
    color: "#667085",
    fontSize: 11,
    lineHeight: 1.45,
    whiteSpace: "pre-wrap",
  },
  emptyCell: {
    padding: 24,
    color: "#667085",
    textAlign: "center",
  },
  totals: {
    width: "100%",
    maxWidth: 360,
    margin: "22px 0 0 auto",
    padding: "16px 18px",
    border: "1px solid #dbeafe",
    borderRadius: 14,
    background: "#f8fbff",
    boxSizing: "border-box",
  },
  totalRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: 18,
    padding: "7px 0",
    color: "#475467",
    fontSize: 14,
  },
  grandTotal: {
    display: "flex",
    justifyContent: "space-between",
    gap: 18,
    marginTop: 6,
    paddingTop: 14,
    borderTop: "1px solid #93c5fd",
    color: "#0f172a",
    fontSize: 20,
    fontWeight: 900,
  },
  notesCard: {
    marginTop: 20,
    padding: 16,
    border: "1px solid #e5e7eb",
    borderRadius: 12,
    background: "#f9fafb",
  },
  footer: {
    display: "flex",
    justifyContent: "space-between",
    gap: 18,
    marginTop: 28,
    paddingTop: 16,
    borderTop: "1px solid #e2e8f0",
    color: "#64748b",
    fontSize: 11,
    lineHeight: 1.5,
  },
  footerSecurity: {
    flex: "0 0 auto",
    color: "#475569",
    fontWeight: 700,
    textAlign: "right",
  },
  responseSection: {
    marginTop: 20,
  },
  messageCard: {
    width: "100%",
    maxWidth: 580,
    margin: "12vh auto 0",
    padding: "38px 32px",
    border: "1px solid #e5e7eb",
    borderRadius: 20,
    background: "#ffffff",
    boxShadow: "0 18px 45px rgba(15, 23, 42, 0.08)",
    textAlign: "center",
  },
  logo: {
    width: 48,
    height: 48,
    margin: "0 auto 18px",
    borderRadius: 14,
    background: "#111827",
    color: "#ffffff",
    fontSize: 16,
    fontWeight: 900,
    lineHeight: "48px",
  },
  eyebrow: {
    color: "#667085",
    fontSize: 11,
    fontWeight: 900,
    letterSpacing: "0.09em",
    textTransform: "uppercase",
  },
  messageTitle: {
    margin: "12px 0 0",
    color: "#111827",
    fontSize: 28,
    lineHeight: 1.2,
  },
  messageText: {
    margin: "16px 0 0",
    color: "#475467",
    fontSize: 15,
    lineHeight: 1.65,
  },
  messageHelp: {
    margin: "18px 0 0",
    color: "#667085",
    fontSize: 13,
    lineHeight: 1.55,
  },
};
