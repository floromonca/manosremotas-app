type EstimateItem = {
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

type EstimateDocumentData = {
  estimate: {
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
  items: EstimateItem[];
  company: {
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

function escapeHtml(value: string | null | undefined) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return escapeHtml(value);

  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date);
}

export function renderEstimateHtml(data: EstimateDocumentData) {
  const estimate = data.estimate;
  const company = data.company;
  const items = data.items || [];

  const currency = company.currency_code || "CAD";
  const companyName =
    company.legal_name || company.company_name || "ManosRemotas";
  const estimateNumber = estimate.estimate_number || "Estimate";

  const money = (value: number | null | undefined) =>
    new Intl.NumberFormat(currency === "COP" ? "es-CO" : "en-CA", {
      style: "currency",
      currency,
      minimumFractionDigits: currency === "COP" ? 0 : 2,
      maximumFractionDigits: currency === "COP" ? 0 : 2,
    }).format(Number(value || 0));

  const companyAddress = [
    company.address_line_1,
    company.address_line_2,
    company.city,
    company.state_province,
    company.postal_code,
    company.country_code,
  ]
    .filter(Boolean)
    .join(", ");

  const itemRows = items.length
    ? items
        .map(
          (item) => `
            <tr>
              <td>
                <strong>${escapeHtml(item.description)}</strong>
                ${
                  item.notes
                    ? `<div class="item-note">${escapeHtml(item.notes).replace(/\n/g, "<br/>")}</div>`
                    : ""
                }
              </td>
              <td class="number">${Number(item.quantity || 0)}</td>
              <td>${escapeHtml(item.unit || "each")}</td>
              <td class="number">${money(item.unit_price)}</td>
              <td class="number">${Number(item.tax_rate || 0)}%</td>
              <td class="number">${money(item.total_amount)}</td>
            </tr>
          `,
        )
        .join("")
    : `
        <tr>
          <td colspan="6" class="empty">No estimate items added.</td>
        </tr>
      `;

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(estimateNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #1f2937;
      background: #ffffff;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 12px;
    }
    .document {
      width: 100%;
      padding: 22px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      gap: 24px;
      padding-bottom: 18px;
      border-bottom: 2px solid #111827;
    }
    .brand {
      max-width: 58%;
    }
    .brand h1 {
      margin: 0 0 8px;
      font-size: 22px;
      color: #111827;
    }
    .muted {
      color: #667085;
      line-height: 1.5;
    }
    .document-title {
      text-align: right;
    }
    .document-title h2 {
      margin: 0;
      font-size: 30px;
      color: #111827;
      text-transform: uppercase;
    }
    .document-number {
      margin-top: 7px;
      color: #475467;
      font-size: 14px;
      font-weight: 700;
    }
    .status {
      display: inline-block;
      margin-top: 10px;
      padding: 5px 10px;
      border: 1px solid #c7d2fe;
      border-radius: 999px;
      background: #eef2ff;
      color: #4338ca;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: .06em;
      text-transform: uppercase;
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin-top: 18px;
    }
    .card {
      border: 1px solid #e5e7eb;
      border-radius: 10px;
      padding: 13px;
    }
    .label {
      margin-bottom: 7px;
      color: #667085;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: .07em;
      text-transform: uppercase;
    }
    .value {
      color: #111827;
      font-weight: 700;
      line-height: 1.5;
    }
    .scope {
      margin-top: 16px;
      border: 1px solid #e5e7eb;
      border-radius: 10px;
      padding: 14px;
    }
    .scope h3 {
      margin: 0 0 8px;
      font-size: 15px;
      color: #111827;
    }
    .scope p {
      margin: 0;
      line-height: 1.6;
      white-space: pre-wrap;
    }
    table {
      width: 100%;
      margin-top: 18px;
      border-collapse: collapse;
    }
    th {
      padding: 9px 8px;
      border-bottom: 1px solid #d1d5db;
      background: #f9fafb;
      color: #475467;
      font-size: 10px;
      text-align: left;
      text-transform: uppercase;
    }
    td {
      padding: 10px 8px;
      border-bottom: 1px solid #e5e7eb;
      vertical-align: top;
    }
    .number {
      text-align: right;
      white-space: nowrap;
    }
    .item-note {
      margin-top: 4px;
      color: #667085;
      font-size: 10px;
      line-height: 1.45;
    }
    .empty {
      color: #667085;
      text-align: center;
    }
    .totals {
      width: 310px;
      margin: 18px 0 0 auto;
    }
    .total-row {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      padding: 7px 0;
    }
    .grand-total {
      margin-top: 4px;
      padding-top: 10px;
      border-top: 2px solid #111827;
      color: #111827;
      font-size: 16px;
      font-weight: 900;
    }
    .notes {
      margin-top: 18px;
      border: 1px solid #e5e7eb;
      border-radius: 10px;
      padding: 13px;
      line-height: 1.6;
      white-space: pre-wrap;
    }
    .footer {
      margin-top: 24px;
      padding-top: 12px;
      border-top: 1px solid #e5e7eb;
      color: #667085;
      font-size: 10px;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <div class="document">
    <div class="header">
      <div class="brand">
        <h1>${escapeHtml(companyName)}</h1>
        <div class="muted">
          ${companyAddress ? `${escapeHtml(companyAddress)}<br/>` : ""}
          ${company.company_email ? `${escapeHtml(company.company_email)}<br/>` : ""}
          ${company.company_phone ? `${escapeHtml(company.company_phone)}<br/>` : ""}
          ${company.company_website ? escapeHtml(company.company_website) : ""}
        </div>
      </div>

      <div class="document-title">
        <h2>Estimate</h2>
        <div class="document-number">${escapeHtml(estimateNumber)}</div>
        <div class="status">${escapeHtml(estimate.status || "draft")}</div>
      </div>
    </div>

    <div class="grid">
      <div class="card">
        <div class="label">Prepared for</div>
        <div class="value">
          ${escapeHtml(estimate.customer_name || "Customer")}<br/>
          ${estimate.customer_email ? `${escapeHtml(estimate.customer_email)}<br/>` : ""}
          ${estimate.customer_phone ? escapeHtml(estimate.customer_phone) : ""}
        </div>
      </div>

      <div class="card">
        <div class="label">Estimate details</div>
        <div class="value">
          Created: ${formatDate(estimate.created_at)}<br/>
          Valid until: ${formatDate(estimate.valid_until)}<br/>
          Priority: ${escapeHtml(estimate.priority || "medium").toUpperCase()}
        </div>
      </div>

      <div class="card">
        <div class="label">Site</div>
        <div class="value">
          ${escapeHtml(estimate.site_label || "—")}<br/>
          ${escapeHtml(estimate.service_address || "—")}
        </div>
      </div>

      <div class="card">
        <div class="label">Reference</div>
        <div class="value">${escapeHtml(estimate.title || "Estimate")}</div>
      </div>
    </div>

    ${
      estimate.description
        ? `
          <div class="scope">
            <h3>Scope</h3>
            <p>${escapeHtml(estimate.description)}</p>
          </div>
        `
        : ""
    }

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th class="number">Qty</th>
          <th>Unit</th>
          <th class="number">Unit price</th>
          <th class="number">Tax</th>
          <th class="number">Total</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>

    <div class="totals">
      <div class="total-row">
        <span>Subtotal</span>
        <strong>${money(estimate.subtotal_amount)}</strong>
      </div>
      <div class="total-row">
        <span>Tax</span>
        <strong>${money(estimate.tax_amount)}</strong>
      </div>
      <div class="total-row grand-total">
        <span>Total</span>
        <span>${money(estimate.total_amount)}</span>
      </div>
    </div>

    ${
      estimate.notes
        ? `
          <div class="notes">
            <div class="label">Notes</div>
            ${escapeHtml(estimate.notes)}
          </div>
        `
        : ""
    }

    <div class="footer">
      This estimate is valid until ${formatDate(estimate.valid_until)}.
      Prices and scope may change if site conditions or requested work change.
    </div>
  </div>
</body>
</html>`;
}
