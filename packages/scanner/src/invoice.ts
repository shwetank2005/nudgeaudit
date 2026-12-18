/**
 * GST tax invoice for NudgeAudit sales (CGST Rules 2017, rule 46).
 * Seller: M/s Intellipath (Karnataka, state code 29). Buyers in Karnataka are
 * charged CGST 9% + SGST 9%; buyers in other states IGST 18%.
 */
import { writeFile } from "node:fs/promises";
import type { Browser } from "playwright";

export const SELLER = {
  name: "M/s Intellipath",
  brand: "NudgeAudit",
  kind: "Partnership firm",
  gstin: "29AAKFI0764K1ZY",
  address: ["G1, Gitanjali Pride-2, 6th Cross, 5th Main", "Malleshpalya, Bengaluru, Karnataka 560075"],
  state: "Karnataka",
  stateCode: "29",
  email: "hello@nudgeaudit.in",
};

/** SAC 998313: information technology consulting and support services. */
export const DEFAULT_SAC = "998313";
export const GST_RATE = 18;

export interface InvoiceLine {
  description: string;
  sac?: string;
  qty: number;
  /** Price per unit before GST, in rupees. */
  rate: number;
}

export interface InvoiceInput {
  /** Unique within the financial year, max 16 characters, e.g. NA/26-27/0001. */
  number: string;
  /** ISO date, e.g. 2026-12-22. */
  date: string;
  buyer: { name: string; address: string[]; state: string; stateCode: string; gstin?: string; email?: string };
  lines: InvoiceLine[];
  /** e.g. Razorpay payment id. */
  paymentRef?: string;
}

export interface InvoiceTotals {
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
  intraState: boolean;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function invoiceTotals(inv: InvoiceInput): InvoiceTotals {
  const taxable = r2(inv.lines.reduce((s, l) => s + l.qty * l.rate, 0));
  const intraState = inv.buyer.stateCode === SELLER.stateCode;
  const half = r2((taxable * GST_RATE) / 200);
  const cgst = intraState ? half : 0;
  const sgst = intraState ? half : 0;
  const igst = intraState ? 0 : r2((taxable * GST_RATE) / 100);
  return { taxable, cgst, sgst, igst, total: r2(taxable + cgst + sgst + igst), intraState };
}

export function validateInvoice(inv: InvoiceInput): string[] {
  const errs: string[] = [];
  if (!/^[A-Za-z0-9/-]{1,16}$/.test(inv.number)) errs.push("Invoice number: up to 16 letters, digits, / or -.");
  if (Number.isNaN(Date.parse(inv.date))) errs.push("Date is not valid.");
  if (!inv.buyer?.name?.trim()) errs.push("Buyer name is required.");
  if (!/^\d{2}$/.test(inv.buyer?.stateCode ?? "")) errs.push("Buyer state code must be two digits (e.g. 29 for Karnataka).");
  if (inv.buyer?.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(inv.buyer.gstin)) errs.push("Buyer GSTIN format is not valid.");
  if (inv.buyer?.gstin && inv.buyer.gstin.slice(0, 2) !== inv.buyer.stateCode) errs.push("Buyer GSTIN does not match the buyer's state code.");
  if (!inv.lines?.length || inv.lines.some((l) => !(l.qty > 0) || !(l.rate >= 0) || !l.description?.trim())) errs.push("Every line needs a description, quantity and rate.");
  return errs;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function below100(n: number) {
  return n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}
function below1000(n: number) {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", rest ? below100(rest) : ""].filter(Boolean).join(" ");
}

/** Indian numbering: 1,23,45,678 = One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight. */
export function rupeesInWords(amount: number): string {
  const rupees = Math.floor(amount);
  const paise = Math.round((amount - rupees) * 100);
  const parts: string[] = [];
  let n = rupees;
  const crore = Math.floor(n / 1e7);
  n %= 1e7;
  const lakh = Math.floor(n / 1e5);
  n %= 1e5;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (n) parts.push(below1000(n));
  const words = `Rupees ${parts.join(" ") || "Zero"}`;
  return `${words}${paise ? ` and ${below100(paise)} Paise` : ""} Only`;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderInvoiceHtml(inv: InvoiceInput): string {
  const t = invoiceTotals(inv);
  const d = new Date(inv.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const rows = inv.lines
    .map(
      (l, i) => `<tr><td>${i + 1}</td><td>${esc(l.description)}</td><td>${esc(l.sac ?? DEFAULT_SAC)}</td><td class="r">${l.qty}</td><td class="r">${inr(l.rate)}</td><td class="r">${inr(r2(l.qty * l.rate))}</td></tr>`,
    )
    .join("");
  const taxRows = t.intraState
    ? `<tr><td>CGST @ 9%</td><td class="r">${inr(t.cgst)}</td></tr><tr><td>SGST @ 9%</td><td class="r">${inr(t.sgst)}</td></tr>`
    : `<tr><td>IGST @ 18%</td><td class="r">${inr(t.igst)}</td></tr>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Tax invoice ${esc(inv.number)}</title><style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: Inter, "Helvetica Neue", Arial, sans-serif; color: #0B1F33; font-size: 9.5pt; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 210mm; min-height: 297mm; padding: 16mm 16mm 14mm; position: relative; }
.top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1.5px solid #0B1F33; padding-bottom: 6mm; }
.brand { display: flex; gap: 3mm; align-items: center; font-size: 15pt; font-weight: 700; letter-spacing: -.02em; }
.brand span { color: #0E8F7E; }
.seller { margin-top: 3mm; font-size: 8.5pt; color: #33475B; }
h1 { margin: 0; font-size: 18pt; letter-spacing: -.02em; text-align: right; }
.meta { text-align: right; font-size: 9pt; margin-top: 2mm; }
.meta b { display: inline-block; min-width: 28mm; text-align: left; color: #5B6B78; font-weight: 500; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; margin-top: 7mm; }
.label { font-size: 7.5pt; text-transform: uppercase; letter-spacing: .08em; color: #5B6B78; margin-bottom: 1.5mm; }
table { width: 100%; border-collapse: collapse; margin-top: 8mm; }
th { text-align: left; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; color: #5B6B78; font-weight: 600; padding: 2mm; border-bottom: 1.5px solid #0B1F33; }
td { padding: 2.5mm 2mm; border-bottom: 1px solid #D5DDE3; vertical-align: top; }
.r { text-align: right; white-space: nowrap; }
.totals { width: 82mm; margin-left: auto; margin-top: 4mm; }
.totals td { padding: 1.6mm 2mm; }
.totals tr.grand td { border-top: 1.5px solid #0B1F33; border-bottom: none; font-weight: 700; font-size: 11pt; }
.words { margin-top: 4mm; font-size: 9pt; }
.foot { position: absolute; left: 16mm; right: 16mm; bottom: 14mm; display: grid; grid-template-columns: 1fr 60mm; gap: 10mm; font-size: 8pt; color: #5B6B78; }
.sign { text-align: right; color: #0B1F33; }
.sign .line { margin-top: 16mm; border-top: 1px solid #0B1F33; padding-top: 1.5mm; }
</style></head><body><div class="page">
<div class="top">
  <div>
    <div class="brand"><svg viewBox="0 0 64 64" width="30" height="30"><rect width="64" height="64" rx="14" fill="#0B1F33"/><circle cx="28" cy="28" r="15" fill="none" stroke="#2EC4A6" stroke-width="5"/><line x1="39" y1="39" x2="50" y2="50" stroke="#2EC4A6" stroke-width="6" stroke-linecap="round"/><path d="M21 28.5 L26 33.5 L35.5 23" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg><div>Nudge<span>Audit</span></div></div>
    <div class="seller"><b>${SELLER.name}</b> (${SELLER.kind.toLowerCase()}), NudgeAudit is a brand of ${SELLER.name}<br>${SELLER.address.map(esc).join("<br>")}<br>GSTIN ${SELLER.gstin} · State: ${SELLER.state} (${SELLER.stateCode}) · ${SELLER.email}</div>
  </div>
  <div>
    <h1>Tax invoice</h1>
    <div class="meta"><b>Invoice no.</b> ${esc(inv.number)}<br><b>Date</b> ${d}<br><b>Place of supply</b> ${esc(inv.buyer.state)} (${esc(inv.buyer.stateCode)})<br><b>Reverse charge</b> No</div>
  </div>
</div>
<div class="grid">
  <div><div class="label">Billed to</div><b>${esc(inv.buyer.name)}</b><br>${inv.buyer.address.map(esc).join("<br>")}<br>${inv.buyer.gstin ? `GSTIN ${esc(inv.buyer.gstin)}<br>` : "Unregistered buyer<br>"}State: ${esc(inv.buyer.state)} (${esc(inv.buyer.stateCode)})</div>
  <div><div class="label">Payment</div>${inv.paymentRef ? `Paid online · ref ${esc(inv.paymentRef)}` : "Due on receipt"}</div>
</div>
<table><thead><tr><th>#</th><th>Description</th><th>SAC</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Taxable value</th></tr></thead><tbody>${rows}</tbody></table>
<table class="totals"><tbody>
  <tr><td>Taxable value</td><td class="r">${inr(t.taxable)}</td></tr>
  ${taxRows}
  <tr class="grand"><td>Total</td><td class="r">${inr(t.total)}</td></tr>
</tbody></table>
<div class="words"><span class="label">Amount in words</span><br>${rupeesInWords(t.total)}</div>
<div class="foot">
  <div>This is a computer-generated invoice. NudgeAudit is a self-audit aid; it is not legal advice or a government certification. Questions: ${SELLER.email}.</div>
  <div class="sign">For ${SELLER.name}<div class="line">Authorised signatory</div></div>
</div>
</div></body></html>`;
}

export async function writeInvoicePdf(inv: InvoiceInput, file: string, browser: Browser) {
  const errs = validateInvoice(inv);
  if (errs.length) throw new Error(`Invoice not written:\n- ${errs.join("\n- ")}`);
  const html = renderInvoiceHtml(inv);
  await writeFile(file.replace(/\.pdf$/, ".html"), html);
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.route("**/*", (route) => route.abort());
    await page.setContent(html, { waitUntil: "load" });
    await page.pdf({ path: file, format: "A4", printBackground: true, preferCSSPageSize: true });
  } finally {
    await ctx.close();
  }
}
