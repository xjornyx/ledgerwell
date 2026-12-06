import type { BizData, LineItem, SalesTax, Address, Frequency } from './types';

export function uid(): string {
  const rnd = Math.random().toString(36).slice(2, 10);
  return Date.now().toString(36) + rnd;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

let currentCurrency = 'USD';
export function setCurrency(c: string) {
  currentCurrency = c || 'USD';
}

const fmtCache = new Map<string, Intl.NumberFormat>();
export function money(n: number, currency = currentCurrency): string {
  let f = fmtCache.get(currency);
  if (!f) {
    try {
      f = new Intl.NumberFormat(undefined, { style: 'currency', currency });
    } catch {
      f = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
    }
    fmtCache.set(currency, f);
  }
  const v = Math.abs(n) < 0.005 ? 0 : n;
  return f.format(v);
}

export function num(n: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);
}

// ---------- Dates (ISO yyyy-mm-dd, local) ----------
export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function parseISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export const today = () => toISO(new Date());
export function addDays(s: string, n: number): string {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
export function addMonths(s: string, n: number): string {
  const d = parseISO(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toISO(d);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);
}
export function fmtDate(s?: string): string {
  if (!s) return '';
  return parseISO(s).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
export function monthLabel(s: string): string {
  return parseISO(s).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
}
export function startOfMonth(s: string): string {
  return s.slice(0, 8) + '01';
}
export function endOfMonth(s: string): string {
  const d = parseISO(s);
  return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}
export function nextOccurrence(s: string, f: Frequency): string {
  switch (f) {
    case 'weekly':
      return addDays(s, 7);
    case 'biweekly':
      return addDays(s, 14);
    case 'monthly':
      return addMonths(s, 1);
    case 'quarterly':
      return addMonths(s, 3);
    case 'yearly':
      return addMonths(s, 12);
  }
}

export function fiscalYearRange(ref: string, startMonth: number): { from: string; to: string } {
  const d = parseISO(ref);
  let y = d.getFullYear();
  if (d.getMonth() + 1 < startMonth) y -= 1;
  const from = toISO(new Date(y, startMonth - 1, 1));
  const to = toISO(new Date(y + 1, startMonth - 1, 0));
  return { from, to };
}

// ---------- Line items ----------
export interface DocTotals {
  subtotal: number;
  discount: number;
  taxes: { tax: SalesTax; amount: number; base: number }[];
  taxTotal: number;
  total: number;
}

export function lineAmount(li: LineItem): number {
  return round2((Number(li.qty) || 0) * (Number(li.price) || 0));
}

/**
 * Effective rate (%) of each tax applied together to one item. A compound tax is charged on the
 * price plus the non-compound taxes, so its effective rate is rate × (1 + other rates / 100).
 */
export function effectiveRates(taxIds: string[] | undefined, taxes: SalesTax[]): { tax: SalesTax; eff: number }[] {
  const list = (taxIds || []).map((id) => taxes.find((t) => t.id === id)).filter((t): t is SalesTax => !!t);
  const simple = list.filter((t) => !t.compound).reduce((s, t) => s + t.rate, 0);
  return list.map((tax) => ({ tax, eff: tax.compound ? tax.rate * (1 + simple / 100) : tax.rate }));
}

export function calcTotals(items: LineItem[], taxes: SalesTax[], discount = 0): DocTotals {
  const subtotal = round2(items.reduce((s, li) => s + lineAmount(li), 0));
  const disc = Math.min(Math.max(0, discount || 0), subtotal);
  const ratio = subtotal > 0 ? (subtotal - disc) / subtotal : 1;
  const map = new Map<string, { tax: SalesTax; amount: number; base: number }>();
  for (const li of items) {
    const base = lineAmount(li) * ratio;
    for (const { tax, eff } of effectiveRates(li.taxIds, taxes)) {
      const e = map.get(tax.id) || { tax, amount: 0, base: 0 };
      e.amount += (base * eff) / 100;
      e.base += base;
      map.set(tax.id, e);
    }
  }
  const tlist = [...map.values()].map((e) => ({ ...e, amount: round2(e.amount), base: round2(e.base) }));
  const taxTotal = round2(tlist.reduce((s, t) => s + t.amount, 0));
  return { subtotal, discount: round2(disc), taxes: tlist, taxTotal, total: round2(subtotal - disc + taxTotal) };
}

export const sumPayments = (p: { amount: number }[]) => round2(p.reduce((s, x) => s + x.amount, 0));

export function formatAddress(a?: Address): string[] {
  if (!a) return [];
  const cityLine = [a.city, a.region, a.postal].filter(Boolean).join(', ');
  return [a.line1, a.line2, cityLine, a.country].filter((x): x is string => !!x && x.trim() !== '');
}

export function nextNumber(prefix: string, n: number): string {
  return `${prefix}${n}`;
}

export function byId<T extends { id: string }>(list: T[]): Map<string, T> {
  return new Map(list.map((x) => [x.id, x]));
}

export function download(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function toCSV(rows: (string | number)[][]): string {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = String(c ?? '');
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(','),
    )
    .join('\n');
}

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += c;
  }
  if (cur !== '' || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function contactName(d: BizData, kind: 'customers' | 'vendors', id?: string): string {
  if (!id) return '';
  return d[kind].find((c) => c.id === id)?.name ?? '(deleted)';
}

export function readFileAsDataURL(f: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(f);
  });
}

/**
 * Returns the URL only if it is safe to put in a link or download: web pages (http/https),
 * email and phone links, and embedded images / PDFs / plain files. Anything else
 * (javascript:, data:text/html, vbscript:, …) returns undefined, so text a user or a
 * team member typed can never run code when someone clicks it.
 */
export function safeUrl(url: string | undefined | null): string | undefined {
  if (!url) return undefined;
  const u = url.trim();
  if (/^https?:\/\//i.test(u)) {
    try {
      return new URL(u).href;
    } catch {
      return undefined;
    }
  }
  if (/^(mailto|tel):/i.test(u)) return u;
  if (/^data:(image\/(png|jpe?g|gif|webp|heic|heif)|application\/pdf|text\/plain|text\/csv|application\/octet-stream|application\/vnd\.[\w.+-]+|application\/msword)[;,]/i.test(u)) return u;
  return undefined;
}
