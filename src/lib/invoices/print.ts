import { formatMoney } from "@/lib/format";
import type { InvoiceItemRow, InvoicePaymentRow, InvoiceRow } from "./api";

export interface InvoicePrintInput {
  invoice: InvoiceRow;
  items: InvoiceItemRow[];
  payments: InvoicePaymentRow[];
  currency: string;
  organizationName: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Builds a clean, printable invoice document (also the PDF source via the browser print dialog). */
export function invoicePrintHtml({
  invoice,
  items,
  payments,
  currency,
  organizationName,
}: InvoicePrintInput): string {
  const subtotal = items.reduce((a, i) => a + i.quantity * i.rate, 0);
  const discount = subtotal * (invoice.discountRate / 100);
  const taxed = subtotal - discount;
  const tax = taxed * (invoice.taxRate / 100);
  const total = taxed + tax;
  const paid = payments.reduce((a, p) => a + p.amount, 0);
  const due = Math.max(0, total - paid);

  const rows = items
    .map(
      (i) => `<tr>
        <td>${escapeHtml(i.description)}</td>
        <td class="num">${i.quantity}</td>
        <td class="num">${formatMoney(i.rate, currency)}</td>
        <td class="num">${formatMoney(i.quantity * i.rate, currency)}</td>
      </tr>`,
    )
    .join("");

  const totalsRow = (label: string, value: string, strong = false) =>
    `<tr class="${strong ? "strong" : ""}"><td>${label}</td><td class="num">${value}</td></tr>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Invoice ${escapeHtml(invoice.number)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
         color: #111; margin: 0; padding: 40px; font-size: 13px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .muted { color: #666; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 28px; }
  .meta td { padding: 2px 0; }
  .meta td:first-child { color: #666; padding-right: 16px; }
  table.lines { width: 100%; border-collapse: collapse; margin-top: 12px; }
  table.lines th { text-align: left; font-size: 11px; text-transform: uppercase; color: #666;
                   border-bottom: 1px solid #ddd; padding: 6px 4px; }
  table.lines td { border-bottom: 1px solid #eee; padding: 7px 4px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals { width: 260px; margin-left: auto; margin-top: 16px; border-collapse: collapse; }
  .totals td { padding: 4px 0; }
  .totals tr.strong td { font-weight: 600; border-top: 1px solid #ddd; }
  .notes { margin-top: 28px; white-space: pre-wrap; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <div class="head">
    <div>
      <h1>Invoice ${escapeHtml(invoice.number)}</h1>
      <div class="muted">${escapeHtml(organizationName)}</div>
    </div>
    <table class="meta">
      <tr><td>Bill to</td><td>${escapeHtml(invoice.clientName ?? "—")}</td></tr>
      <tr><td>Issued</td><td>${escapeHtml(invoice.issueDate)}</td></tr>
      <tr><td>Due</td><td>${escapeHtml(invoice.dueDate)}</td></tr>
      ${invoice.reference ? `<tr><td>Reference</td><td>${escapeHtml(invoice.reference)}</td></tr>` : ""}
    </table>
  </div>

  <table class="lines">
    <thead>
      <tr><th>Description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr>
    </thead>
    <tbody>${rows || `<tr><td colspan="4" class="muted">No line items</td></tr>`}</tbody>
  </table>

  <table class="totals">
    ${totalsRow("Subtotal", formatMoney(subtotal, currency))}
    ${discount ? totalsRow("Discount", `-${formatMoney(discount, currency)}`) : ""}
    ${tax ? totalsRow("Tax", formatMoney(tax, currency)) : ""}
    ${totalsRow("Total", formatMoney(total, currency), true)}
    ${paid ? totalsRow("Paid", formatMoney(paid, currency)) : ""}
    ${totalsRow("Amount due", formatMoney(due, currency), true)}
  </table>

  ${invoice.notes ? `<div class="notes muted">${escapeHtml(invoice.notes)}</div>` : ""}
</body>
</html>`;
}

/** Opens the printable invoice in a new tab and triggers the print dialog. */
export function openInvoicePrintView(input: InvoicePrintInput): boolean {
  if (typeof window === "undefined") return false;
  const win = window.open("", "_blank", "noopener,noreferrer,width=900,height=1000");
  if (!win) return false;
  win.document.write(invoicePrintHtml(input));
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
  return true;
}
