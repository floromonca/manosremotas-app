function cleanFileNamePart(value: string | null | undefined) {
  return String(value ?? "")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 80);
}

export function buildEstimatePdfFileName(input: {
  estimateNumber?: string | null;
  customerName?: string | null;
}) {
  const estimateNumber =
    cleanFileNamePart(input.estimateNumber) || "Estimate";
  const customerName = cleanFileNamePart(input.customerName);

  return customerName
    ? `${estimateNumber} - ${customerName}.pdf`
    : `${estimateNumber}.pdf`;
}
