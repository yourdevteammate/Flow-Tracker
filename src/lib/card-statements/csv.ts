import { toISODate } from "@/lib/time/api";

/** Pure helpers for credit-card statement CSV import (no network). */

export type DateFormat = "YMD" | "MDY" | "DMY";
export type SignMode = "positive_is_charge" | "negative_is_charge";

export interface ColumnMapping {
  date: number;
  description: number;
  amount: number;
  vendor: number | null;
  currency: number | null;
  dateFormat: DateFormat;
  sign: SignMode;
  hasHeader: boolean;
}

export interface StatementRow {
  date: string;
  description: string;
  vendor: string | null;
  amount: number;
  currency: string | null;
}

/** RFC-4180-ish parser: quotes, escaped quotes, commas/newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

export function parseStatementDate(raw: string, format: DateFormat): string | null {
  const s = raw.trim();
  const parts = s.split(/[-/.]/).map((p) => p.trim());
  if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const [a, b, c] = parts.map(Number) as [number, number, number];
  let y: number, m: number, d: number;
  if (format === "YMD") [y, m, d] = [a, b, c];
  else if (format === "MDY") [m, d, y] = [a, b, c];
  else [d, m, y] = [a, b, c];
  if (y < 100) y += 2000;
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return toISODate(date);
}

/** "1,234.56", "(12.00)", "$5", "-3.10" → number; null when not a number. */
export function parseAmount(raw: string): number | null {
  let s = raw.trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[^\d.,-]/g, "").replace(/,/g, "");
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100) / 100;
  return neg ? -n : n;
}

export function normalizeText(t: string): string {
  return t.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Mirrors private.card_hash input (for tests and preview duplicate flags). */
export function dedupeKey(row: Pick<StatementRow, "date" | "amount" | "description">): string {
  return `${row.date}|${row.amount.toFixed(2)}|${normalizeText(row.description)}`;
}

export interface MappedResult {
  rows: StatementRow[];
  errors: { line: number; message: string }[];
  inFileDuplicates: number;
}

export function mapRows(table: string[][], mapping: ColumnMapping): MappedResult {
  const body = mapping.hasHeader ? table.slice(1) : table;
  const offset = mapping.hasHeader ? 2 : 1;
  const rows: StatementRow[] = [];
  const errors: MappedResult["errors"] = [];
  const seen = new Set<string>();
  let dup = 0;
  body.forEach((cells, i) => {
    const line = i + offset;
    const date = parseStatementDate(cells[mapping.date] ?? "", mapping.dateFormat);
    const description = (cells[mapping.description] ?? "").trim();
    const parsed = parseAmount(cells[mapping.amount] ?? "");
    if (!date) { errors.push({ line, message: "Unreadable date" }); return; }
    if (!description) { errors.push({ line, message: "Missing description" }); return; }
    if (parsed === null) { errors.push({ line, message: "Unreadable amount" }); return; }
    const amount = mapping.sign === "negative_is_charge" ? -parsed : parsed;
    const vendor = mapping.vendor === null ? null : (cells[mapping.vendor] ?? "").trim() || null;
    const currency = mapping.currency === null ? null : (cells[mapping.currency] ?? "").trim().toUpperCase() || null;
    const row = { date, description, vendor, amount, currency };
    const key = dedupeKey(row);
    if (seen.has(key)) dup++;
    seen.add(key);
    rows.push(row);
  });
  return { rows, errors, inFileDuplicates: dup };
}

/** Guess columns from header names. */
export function guessMapping(header: string[]): Partial<ColumnMapping> {
  const find = (re: RegExp) => {
    const i = header.findIndex((h) => re.test(h.toLowerCase()));
    return i >= 0 ? i : undefined;
  };
  const out: Partial<ColumnMapping> = {};
  const date = find(/date/); if (date !== undefined) out.date = date;
  const desc = find(/desc|details|memo|narrative/); if (desc !== undefined) out.description = desc;
  const amount = find(/amount|debit|value/); if (amount !== undefined) out.amount = amount;
  out.vendor = find(/merchant|vendor|payee/) ?? null;
  out.currency = find(/currency|ccy/) ?? null;
  return out;
}

export interface Allocation { clientId: string | null; projectId: string | null; percent: number }

export function validateAllocations(allocs: Allocation[]): string | null {
  if (!allocs.length) return "Add at least one client or project";
  if (allocs.some((a) => !a.clientId && !a.projectId)) return "Each split needs a client or a project";
  if (allocs.some((a) => !Number.isFinite(a.percent) || a.percent <= 0 || a.percent > 100)) return "Each split must be above 0% and at most 100%";
  const total = allocs.reduce((s, a) => s + a.percent, 0);
  if (Math.abs(total - 100) > 0.01) return `Splits total ${Number(total.toFixed(2))}% — must equal 100%`;
  return null;
}

/** Same rounding as assign_card_transaction: last share takes the remainder. */
export function allocationAmounts(amount: number, percents: number[]): number[] {
  let used = 0;
  return percents.map((p, i) => {
    const share = i === percents.length - 1 ? Math.round((amount - used) * 100) / 100 : Math.round(amount * p) / 100;
    used += share;
    return share;
  });
}
