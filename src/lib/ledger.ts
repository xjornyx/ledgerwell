import type { Account, AccountType, Bill, BizData, Invoice, SalesTax, SystemAccount, Transaction } from './types';
import { calcTotals, daysBetween, effectiveRates, lineAmount, round2, sumPayments, today } from './utils';

export type SourceType = 'invoice' | 'invoicePayment' | 'bill' | 'billPayment' | 'transaction' | 'journal' | 'payroll' | 'opening';

export interface Posting {
  id: string;
  date: string;
  accountId: string;
  /** debit positive, credit negative */
  amount: number;
  source: SourceType;
  sourceId: string;
  description: string;
  contactId?: string;
  tagIds?: string[];
}

export function sysAccount(d: BizData, s: SystemAccount): string {
  const acc = d.accounts.find((a) => a.system === s);
  if (acc) return acc.id;
  // Self-heal: fall back to first account of a sensible type
  const fallbackType: Record<SystemAccount, AccountType> = {
    ar: 'asset',
    ap: 'liability',
    retained: 'equity',
    ownerEquity: 'equity',
    uncatIncome: 'income',
    uncatExpense: 'expense',
    wages: 'expense',
    payrollTax: 'expense',
    payrollLiab: 'liability',
  };
  return d.accounts.find((a) => a.type === fallbackType[s])?.id ?? 'missing';
}

export const isDebitNormal = (t: AccountType) => t === 'asset' || t === 'expense';

// ---------- Document state ----------
export type InvoiceDisplayStatus = 'Draft' | 'Unsent' | 'Sent' | 'Viewed' | 'Partial' | 'Paid' | 'Overdue' | 'Void';

export function invoiceInfo(inv: Invoice, taxes: SalesTax[], asOf = today()) {
  const totals = calcTotals(inv.items, taxes, inv.discount);
  const paid = sumPayments(inv.payments);
  const due = round2(totals.total - paid);
  let status: InvoiceDisplayStatus;
  if (inv.status === 'void') status = 'Void';
  else if (inv.status === 'draft') status = 'Draft';
  else if (due <= 0.004 && totals.total > 0) status = 'Paid';
  else if (inv.dueDate < asOf) status = 'Overdue';
  else if (paid > 0) status = 'Partial';
  else if (inv.status === 'unsent') status = 'Unsent';
  else if (inv.viewedAt) status = 'Viewed';
  else status = 'Sent';
  return { totals, paid, due, status, daysOverdue: Math.max(0, daysBetween(inv.dueDate, asOf)) };
}

export function billInfo(b: Bill, taxes: SalesTax[], asOf = today()) {
  const totals = calcTotals(b.items, taxes);
  const paid = sumPayments(b.payments);
  const due = round2(totals.total - paid);
  const status = due <= 0.004 ? 'Paid' : b.dueDate < asOf ? 'Overdue' : paid > 0 ? 'Partial' : 'Unpaid';
  return { totals, paid, due, status, daysOverdue: Math.max(0, daysBetween(b.dueDate, asOf)) };
}

export const invoiceIsPosted = (i: Invoice) => i.status !== 'draft' && i.status !== 'void';

// ---------- Postings ----------
const cache = new WeakMap<BizData, Posting[]>();

export function postings(d: BizData): Posting[] {
  const hit = cache.get(d);
  if (hit) return hit;
  const out: Posting[] = [];
  let n = 0;
  const push = (p: Omit<Posting, 'id'>) => {
    if (Math.abs(p.amount) < 0.0001) return;
    out.push({ ...p, amount: round2(p.amount), id: String(n++) });
  };
  const AR = sysAccount(d, 'ar');
  const AP = sysAccount(d, 'ap');
  const taxById = new Map(d.taxes.map((t) => [t.id, t]));
  const accById = new Map(d.accounts.map((a) => [a.id, a]));
  const equity = sysAccount(d, 'retained');

  // Opening balances
  for (const a of d.accounts) {
    if (!a.openingBalance) continue;
    const signed = isDebitNormal(a.type) ? a.openingBalance : -a.openingBalance;
    const date = a.openingDate || '1970-01-01';
    const desc = 'Opening balance';
    push({ date, accountId: a.id, amount: signed, source: 'opening', sourceId: a.id, description: desc });
    push({ date, accountId: equity, amount: -signed, source: 'opening', sourceId: a.id, description: desc });
  }

  const stamp = (from: number, tagIds?: string[]) => {
    if (tagIds?.length) for (let k = from; k < out.length; k++) out[k].tagIds = tagIds;
  };

  // Invoices
  for (const inv of d.invoices) {
    if (!invoiceIsPosted(inv)) continue;
    const startInv = out.length;
    const t = calcTotals(inv.items, d.taxes, inv.discount);
    const ratio = t.subtotal > 0 ? (t.subtotal - t.discount) / t.subtotal : 1;
    const desc = `Invoice ${inv.number}`;
    push({ date: inv.date, accountId: AR, amount: t.total, source: 'invoice', sourceId: inv.id, description: desc, contactId: inv.customerId });
    // income lines, scaled for discount; rounding remainder goes to first line
    let incomeSum = 0;
    const lines = inv.items.map((li) => {
      const v = round2(lineAmount(li) * ratio);
      incomeSum += v;
      return { li, v };
    });
    const diff = round2(t.subtotal - t.discount - incomeSum);
    if (lines.length) lines[0].v = round2(lines[0].v + diff);
    for (const { li, v } of lines)
      push({ date: inv.date, accountId: li.accountId, amount: -v, source: 'invoice', sourceId: inv.id, description: `${desc} – ${li.description || 'item'}`, contactId: inv.customerId });
    for (const tx of t.taxes)
      push({ date: inv.date, accountId: tx.tax.accountId, amount: -tx.amount, source: 'invoice', sourceId: inv.id, description: `${desc} – ${tx.tax.abbreviation}`, contactId: inv.customerId });
    for (const p of inv.payments) {
      const pd = `Payment for invoice ${inv.number}`;
      push({ date: p.date, accountId: p.accountId, amount: p.amount, source: 'invoicePayment', sourceId: inv.id, description: pd, contactId: inv.customerId });
      push({ date: p.date, accountId: AR, amount: -p.amount, source: 'invoicePayment', sourceId: inv.id, description: pd, contactId: inv.customerId });
    }
    stamp(startInv, inv.tagIds);
  }

  // Bills
  for (const b of d.bills) {
    const startBill = out.length;
    const t = calcTotals(b.items, d.taxes);
    const desc = `Bill ${b.number}`;
    push({ date: b.date, accountId: AP, amount: -t.total, source: 'bill', sourceId: b.id, description: desc, contactId: b.vendorId });
    for (const li of b.items) {
      let v = lineAmount(li);
      for (const { tax, eff } of effectiveRates(li.taxIds, d.taxes)) {
        const tv = round2((lineAmount(li) * eff) / 100);
        if (tax.recoverable) push({ date: b.date, accountId: tax.accountId, amount: tv, source: 'bill', sourceId: b.id, description: `${desc} – ${tax.abbreviation}`, contactId: b.vendorId });
        else v += tv;
      }
      push({ date: b.date, accountId: li.accountId, amount: v, source: 'bill', sourceId: b.id, description: `${desc} – ${li.description || 'item'}`, contactId: b.vendorId });
    }
    // Rounding guard: keep bill balanced
    for (const p of b.payments) {
      const pd = `Payment for bill ${b.number}`;
      push({ date: p.date, accountId: AP, amount: p.amount, source: 'billPayment', sourceId: b.id, description: pd, contactId: b.vendorId });
      push({ date: p.date, accountId: p.accountId, amount: -p.amount, source: 'billPayment', sourceId: b.id, description: pd, contactId: b.vendorId });
    }
    stamp(startBill, b.tagIds);
  }

  // Bank / card transactions
  for (const tx of d.transactions) {
    const st = out.length;
    for (const p of transactionPostings(d, tx, taxById, accById)) push(p);
    stamp(st, tx.tagIds);
  }

  const stampLater: [number, string[] | undefined][] = [];
  // Journal entries
  for (const j of d.journals) {
    const st = out.length;
    stampLater.push([st, j.tagIds]);
    for (const l of j.lines)
      push({ date: j.date, accountId: l.accountId, amount: (l.debit || 0) - (l.credit || 0), source: 'journal', sourceId: j.id, description: l.description || j.description });
  }

  for (let k = 0; k < stampLater.length; k++) {
    const [st, tags] = stampLater[k];
    const end = k + 1 < stampLater.length ? stampLater[k + 1][0] : out.length;
    if (tags?.length) for (let x = st; x < end; x++) out[x].tagIds = tags;
  }

  // Payroll
  const wages = sysAccount(d, 'wages');
  const ptax = sysAccount(d, 'payrollTax');
  const pliab = sysAccount(d, 'payrollLiab');
  for (const r of d.payrollRuns) {
    const gross = round2(r.lines.reduce((s, l) => s + l.gross, 0));
    const er = round2(r.lines.reduce((s, l) => s + l.employerTax, 0));
    const wh = round2(r.lines.reduce((s, l) => s + l.withholding + l.deductions, 0));
    const net = round2(r.lines.reduce((s, l) => s + l.net, 0));
    const desc = `Payroll ${r.periodStart} – ${r.periodEnd}`;
    push({ date: r.payDate, accountId: wages, amount: gross, source: 'payroll', sourceId: r.id, description: desc });
    push({ date: r.payDate, accountId: ptax, amount: er, source: 'payroll', sourceId: r.id, description: desc });
    push({ date: r.payDate, accountId: r.accountId, amount: -net, source: 'payroll', sourceId: r.id, description: desc });
    push({ date: r.payDate, accountId: pliab, amount: -(wh + er), source: 'payroll', sourceId: r.id, description: desc });
  }

  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : Number(a.id) - Number(b.id)));
  cache.set(d, out);
  return out;
}

/** The categorized parts of a bank transaction: one per split, or the whole amount. Amounts are signed like the transaction. */
export function txParts(tx: Transaction): { categoryId?: string; taxIds?: string[]; amount: number; description?: string }[] {
  if (tx.splits && tx.splits.length > 1) {
    const sign = tx.amount < 0 ? -1 : 1;
    return tx.splits.map((s) => ({ categoryId: s.categoryId, taxIds: s.taxIds, amount: round2(sign * s.amount), description: s.description }));
  }
  return [{ categoryId: tx.categoryId, taxIds: tx.taxIds, amount: tx.amount }];
}

function transactionPostings(
  d: BizData,
  tx: Transaction,
  taxById: Map<string, SalesTax>,
  accById: Map<string, Account>,
): Omit<Posting, 'id'>[] {
  const res: Omit<Posting, 'id'>[] = [];
  const contactId = tx.customerId || tx.vendorId;
  const base = { date: tx.date, source: 'transaction' as const, sourceId: tx.id, description: tx.description, contactId };
  res.push({ ...base, accountId: tx.accountId, amount: tx.amount });
  const parts = txParts(tx);
  // keep the books balanced even if split amounts were saved slightly off
  const drift = round2(tx.amount - parts.reduce((s, p) => s + p.amount, 0));
  if (drift) parts[parts.length - 1].amount = round2(parts[parts.length - 1].amount + drift);
  for (const part of parts) {
    const desc = part.description ? `${tx.description} – ${part.description}` : tx.description;
    let cat = part.categoryId && accById.has(part.categoryId) ? part.categoryId : undefined;
    if (!cat) cat = sysAccount(d, part.amount >= 0 ? 'uncatIncome' : 'uncatExpense');
    const taxes = effectiveRates(part.taxIds, [...taxById.values()]);
    const totalRate = taxes.reduce((s, t) => s + t.eff, 0);
    let remaining = -part.amount;
    if (taxes.length && totalRate > 0) {
      for (const { tax: t, eff } of taxes) {
        const share = round2((-part.amount * eff) / (100 + totalRate));
        // deposits: tax collected (liability credit). withdrawals: only recoverable taxes are claimed.
        if (part.amount >= 0 || t.recoverable) {
          res.push({ ...base, accountId: t.accountId, amount: share, description: `${desc} – ${t.abbreviation}` });
          remaining = round2(remaining - share);
        }
      }
    }
    res.push({ ...base, description: desc, accountId: cat, amount: remaining });
  }
  return res;
}

// ---------- Balances ----------
export function rawBalance(ps: Posting[], accountId: string, to?: string, from?: string): number {
  let s = 0;
  for (const p of ps) {
    if (p.accountId !== accountId) continue;
    if (to && p.date > to) continue;
    if (from && p.date < from) continue;
    s += p.amount;
  }
  return round2(s);
}

export function balances(d: BizData, to?: string, from?: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of postings(d)) {
    if (to && p.date > to) continue;
    if (from && p.date < from) continue;
    m.set(p.accountId, (m.get(p.accountId) || 0) + p.amount);
  }
  for (const [k, v] of m) m.set(k, round2(v));
  return m;
}

/** Balance shown in its normal direction (positive asset, positive liability, positive income...) */
export function displayBalance(a: Account, raw: number) {
  return isDebitNormal(a.type) ? raw : -raw;
}

// ---------- Reports ----------
export interface Line {
  id: string;
  name: string;
  amount: number;
}
export interface Section {
  title: string;
  lines: Line[];
  total: number;
}

export function profitAndLoss(d: BizData, from: string, to: string) {
  const bal = balances(d, to, from);
  const make = (pred: (a: Account) => boolean, sign: 1 | -1): Section => {
    const lines = d.accounts
      .filter(pred)
      .map((a) => ({ id: a.id, name: a.name, amount: round2(sign * (bal.get(a.id) || 0)) }))
      .filter((l) => Math.abs(l.amount) > 0.004);
    return { title: '', lines, total: round2(lines.reduce((s, l) => s + l.amount, 0)) };
  };
  const income = { ...make((a) => a.type === 'income', -1), title: 'Income' };
  const cogs = { ...make((a) => a.type === 'expense' && a.subtype === 'Cost of Goods Sold', 1), title: 'Cost of Goods Sold' };
  const opex = { ...make((a) => a.type === 'expense' && a.subtype !== 'Cost of Goods Sold', 1), title: 'Operating Expenses' };
  const gross = round2(income.total - cogs.total);
  const net = round2(gross - opex.total);
  return { income, cogs, opex, gross, net };
}

export function balanceSheet(d: BizData, asOf: string) {
  const bal = balances(d, asOf);
  const group = (type: AccountType, sign: 1 | -1) => {
    const subtypes = new Map<string, Line[]>();
    for (const a of d.accounts.filter((x) => x.type === type)) {
      const v = round2(sign * (bal.get(a.id) || 0));
      if (Math.abs(v) < 0.005) continue;
      const arr = subtypes.get(a.subtype) || [];
      arr.push({ id: a.id, name: a.name, amount: v });
      subtypes.set(a.subtype, arr);
    }
    const sections: Section[] = [...subtypes.entries()].map(([title, lines]) => ({
      title,
      lines,
      total: round2(lines.reduce((s, l) => s + l.amount, 0)),
    }));
    return { sections, total: round2(sections.reduce((s, x) => s + x.total, 0)) };
  };
  const assets = group('asset', 1);
  const liabilities = group('liability', -1);
  const equity = group('equity', -1);
  let profit = 0;
  for (const a of d.accounts) if (a.type === 'income' || a.type === 'expense') profit -= bal.get(a.id) || 0;
  profit = round2(profit);
  equity.sections.push({ title: 'Retained Earnings', lines: [{ id: 'profit', name: 'Profit between start and as of date', amount: profit }], total: profit });
  equity.total = round2(equity.total + profit);
  return { assets, liabilities, equity, check: round2(assets.total - liabilities.total - equity.total) };
}

export function isCashAccount(a: Account) {
  return !!a.isPayment && a.type === 'asset';
}

export function cashFlow(d: BizData, from: string, to: string) {
  const ps = postings(d);
  const accById = new Map(d.accounts.map((a) => [a.id, a]));
  const cashIds = new Set(d.accounts.filter(isCashAccount).map((a) => a.id));
  // group by source
  const groups = new Map<string, Posting[]>();
  for (const p of ps) {
    if (p.date < from || p.date > to) continue;
    const k = `${p.source}:${p.sourceId}:${p.date}`;
    const arr = groups.get(k) || [];
    arr.push(p);
    groups.set(k, arr);
  }
  const operating = new Map<string, number>();
  const investing = new Map<string, number>();
  const financing = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) || 0) + v);
  for (const g of groups.values()) {
    const cash = g.filter((p) => cashIds.has(p.accountId)).reduce((s, p) => s + p.amount, 0);
    if (Math.abs(cash) < 0.004) continue;
    const others = g.filter((p) => !cashIds.has(p.accountId));
    const otherTotal = others.reduce((s, p) => s + p.amount, 0);
    for (const o of others) {
      const share = otherTotal !== 0 ? (cash * o.amount) / otherTotal : 0;
      const acc = accById.get(o.accountId);
      if (!acc) continue;
      let label: string;
      let bucket = operating;
      if (acc.type === 'income') label = 'Sales & other income';
      else if (acc.type === 'expense') label = acc.subtype === 'Payroll Expense' ? 'Payroll' : 'Purchases & expenses';
      else if (acc.system === 'ar') label = 'Customer payments';
      else if (acc.system === 'ap') label = 'Vendor payments';
      else if (acc.subtype === 'Sales Taxes') label = 'Sales taxes';
      else if (acc.subtype === 'Due For Payroll') label = 'Payroll liabilities';
      else if (acc.type === 'asset') {
        bucket = investing;
        label = acc.subtype;
      } else if (acc.type === 'equity') {
        bucket = financing;
        label = 'Owner investment / drawings';
      } else {
        bucket = financing;
        label = acc.subtype;
      }
      add(bucket, label, share);
    }
  }
  const toSection = (title: string, m: Map<string, number>): Section => {
    const lines = [...m.entries()].map(([name, v]) => ({ id: name, name, amount: round2(v) })).filter((l) => Math.abs(l.amount) > 0.004);
    return { title, lines, total: round2(lines.reduce((s, l) => s + l.amount, 0)) };
  };
  const op = toSection('Operating Activities', operating);
  const inv = toSection('Investing Activities', investing);
  const fin = toSection('Financing Activities', financing);
  let start = 0;
  let end = 0;
  for (const id of cashIds) {
    start += rawBalance(ps, id, prevDay(from));
    end += rawBalance(ps, id, to);
  }
  return { operating: op, investing: inv, financing: fin, net: round2(op.total + inv.total + fin.total), start: round2(start), end: round2(end) };
}

function prevDay(s: string) {
  const [y, m, dd] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, dd - 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function salesTaxReport(d: BizData, from: string, to: string) {
  return d.taxes.map((tax) => {
    let sales = 0;
    let collected = 0;
    let purchases = 0;
    let paidOnPurchases = 0;
    for (const inv of d.invoices) {
      if (!invoiceIsPosted(inv) || inv.date < from || inv.date > to) continue;
      const t = calcTotals(inv.items, d.taxes, inv.discount).taxes.find((x) => x.tax.id === tax.id);
      if (t) {
        sales += t.base;
        collected += t.amount;
      }
    }
    for (const b of d.bills) {
      if (b.date < from || b.date > to) continue;
      const bt = calcTotals(b.items, d.taxes).taxes.find((x) => x.tax.id === tax.id);
      if (bt) {
        purchases += bt.base;
        paidOnPurchases += bt.amount;
      }
    }
    for (const tx0 of d.transactions.flatMap((t) => txParts(t).map((p) => ({ ...p, date: t.date })))) {
      const tx = tx0;
      if (tx.date < from || tx.date > to || !tx.taxIds?.includes(tax.id)) continue;
      const rates = effectiveRates(tx.taxIds, d.taxes);
      const totalRate = rates.reduce((s, r) => s + r.eff, 0);
      const share = (Math.abs(tx.amount) * (rates.find((r) => r.tax.id === tax.id)?.eff || 0)) / (100 + totalRate);
      const net = Math.abs(tx.amount) - (Math.abs(tx.amount) * totalRate) / (100 + totalRate);
      if (tx.amount >= 0) {
        sales += net;
        collected += share;
      } else {
        purchases += net;
        paidOnPurchases += share;
      }
    }
    const claim = tax.recoverable ? paidOnPurchases : 0;
    return {
      tax,
      sales: round2(sales),
      collected: round2(collected),
      purchases: round2(purchases),
      paidOnPurchases: round2(paidOnPurchases),
      net: round2(collected - claim),
      balance: round2(-rawBalance(postings(d), tax.accountId, to)),
    };
  });
}

export interface AgingRow {
  contactId: string;
  name: string;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90: number;
  total: number;
}

export function aging(d: BizData, kind: 'receivable' | 'payable', asOf: string): AgingRow[] {
  const rows = new Map<string, AgingRow>();
  const docs =
    kind === 'receivable'
      ? d.invoices
          .filter((i) => invoiceIsPosted(i) && i.date <= asOf)
          .map((i) => {
            const t = calcTotals(i.items, d.taxes, i.discount).total;
            const paid = sumPayments(i.payments.filter((p) => p.date <= asOf));
            return { contactId: i.customerId, due: i.dueDate, amount: round2(t - paid) };
          })
      : d.bills
          .filter((b) => b.date <= asOf)
          .map((b) => {
            const t = calcTotals(b.items, d.taxes).total;
            const paid = sumPayments(b.payments.filter((p) => p.date <= asOf));
            return { contactId: b.vendorId, due: b.dueDate, amount: round2(t - paid) };
          });
  const contacts = kind === 'receivable' ? d.customers : d.vendors;
  for (const doc of docs) {
    if (Math.abs(doc.amount) < 0.005) continue;
    const r = rows.get(doc.contactId) || {
      contactId: doc.contactId,
      name: contacts.find((c) => c.id === doc.contactId)?.name ?? '(deleted)',
      current: 0,
      d1_30: 0,
      d31_60: 0,
      d61_90: 0,
      d90: 0,
      total: 0,
    };
    const late = daysBetween(doc.due, asOf);
    if (late <= 0) r.current += doc.amount;
    else if (late <= 30) r.d1_30 += doc.amount;
    else if (late <= 60) r.d31_60 += doc.amount;
    else if (late <= 90) r.d61_90 += doc.amount;
    else r.d90 += doc.amount;
    r.total += doc.amount;
    rows.set(doc.contactId, r);
  }
  return [...rows.values()]
    .map((r) => ({ ...r, current: round2(r.current), d1_30: round2(r.d1_30), d31_60: round2(r.d31_60), d61_90: round2(r.d61_90), d90: round2(r.d90), total: round2(r.total) }))
    .sort((a, b) => b.total - a.total);
}

export function incomeByContact(d: BizData, kind: 'customers' | 'vendors', from: string, to: string) {
  const res = new Map<string, { id: string; name: string; total: number; paid: number }>();
  const contacts = d[kind];
  const get = (id: string) => {
    let r = res.get(id);
    if (!r) {
      r = { id, name: contacts.find((c) => c.id === id)?.name ?? '(deleted)', total: 0, paid: 0 };
      res.set(id, r);
    }
    return r;
  };
  if (kind === 'customers') {
    for (const i of d.invoices) {
      if (!invoiceIsPosted(i)) continue;
      if (i.date >= from && i.date <= to) get(i.customerId).total += calcTotals(i.items, d.taxes, i.discount).total;
      for (const p of i.payments) if (p.date >= from && p.date <= to) get(i.customerId).paid += p.amount;
    }
  } else {
    for (const b of d.bills) {
      if (b.date >= from && b.date <= to) get(b.vendorId).total += calcTotals(b.items, d.taxes).total;
      for (const p of b.payments) if (p.date >= from && p.date <= to) get(b.vendorId).paid += p.amount;
    }
    for (const t of d.transactions) {
      if (t.vendorId && t.amount < 0 && t.date >= from && t.date <= to) {
        const r = get(t.vendorId);
        r.total += -t.amount;
        r.paid += -t.amount;
      }
    }
  }
  return [...res.values()].map((r) => ({ ...r, total: round2(r.total), paid: round2(r.paid) })).sort((a, b) => b.total - a.total);
}

/** Monthly series of totals for the dashboard. */
export function monthlySeries(d: BizData, months: number, ref = today()) {
  const ps = postings(d);
  const accById = new Map(d.accounts.map((a) => [a.id, a]));
  const keys: string[] = [];
  const [y, m] = ref.split('-').map(Number);
  for (let i = months - 1; i >= 0; i--) {
    const dt = new Date(y, m - 1 - i, 1);
    keys.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  }
  const rows = keys.map((k) => ({ key: k, inflow: 0, outflow: 0, income: 0, expense: 0, cash: 0 }));
  const idx = new Map(keys.map((k, i) => [k, i]));
  let cashBefore = 0;
  for (const p of ps) {
    const a = accById.get(p.accountId);
    if (!a) continue;
    const k = p.date.slice(0, 7);
    const i = idx.get(k);
    if (i === undefined) {
      if (k < keys[0] && isCashAccount(a)) cashBefore += p.amount;
      continue;
    }
    const r = rows[i];
    if (isCashAccount(a)) {
      // ignore transfers between cash accounts: handled because both sides cancel in net but we want gross flows;
      if (p.amount > 0) r.inflow += p.amount;
      else r.outflow += -p.amount;
    }
    if (a.type === 'income') r.income += -p.amount;
    if (a.type === 'expense') r.expense += p.amount;
  }
  let running = cashBefore;
  for (const r of rows) {
    running += r.inflow - r.outflow;
    r.cash = round2(running);
    r.inflow = round2(r.inflow);
    r.outflow = round2(r.outflow);
    r.income = round2(r.income);
    r.expense = round2(r.expense);
  }
  return rows;
}

export function accountLedger(d: BizData, accountId: string, from: string, to: string) {
  const ps = postings(d);
  const acc = d.accounts.find((a) => a.id === accountId);
  const start = rawBalance(ps, accountId, prevDay(from));
  let run = start;
  const rows = ps
    .filter((p) => p.accountId === accountId && p.date >= from && p.date <= to)
    .map((p) => {
      run += p.amount;
      return { ...p, balance: round2(run) };
    });
  const sign = acc && !isDebitNormal(acc.type) ? -1 : 1;
  return { acc, start: round2(start), end: round2(run), rows, sign };
}

export function sourceLink(p: { source: SourceType; sourceId: string }): string | undefined {
  switch (p.source) {
    case 'invoice':
    case 'invoicePayment':
      return `/sales/invoices/${p.sourceId}`;
    case 'bill':
    case 'billPayment':
      return `/purchases/bills/${p.sourceId}`;
    case 'transaction':
      return `/accounting/transactions?focus=${p.sourceId}`;
    case 'journal':
      return `/accounting/transactions?focus=${p.sourceId}`;
    case 'payroll':
      return `/payroll/runs/${p.sourceId}`;
    case 'opening':
      return `/accounting/chart-of-accounts`;
  }
}

export const SOURCE_LABEL: Record<SourceType, string> = {
  invoice: 'Invoice',
  invoicePayment: 'Invoice payment',
  bill: 'Bill',
  billPayment: 'Bill payment',
  transaction: 'Transaction',
  journal: 'Journal entry',
  payroll: 'Payroll',
  opening: 'Opening balance',
};

/** Income, expenses and profit per tag for a period (accrual). */
export function profitByTag(d: BizData, from: string, to: string) {
  const accById = new Map(d.accounts.map((a) => [a.id, a]));
  const rows = new Map<string, { income: number; expense: number }>();
  const get = (k: string) => {
    let r = rows.get(k);
    if (!r) rows.set(k, (r = { income: 0, expense: 0 }));
    return r;
  };
  for (const p of postings(d)) {
    if (p.date < from || p.date > to) continue;
    const a = accById.get(p.accountId);
    if (!a || (a.type !== 'income' && a.type !== 'expense')) continue;
    const keys = p.tagIds?.length ? p.tagIds : ['__untagged'];
    for (const k of keys) {
      const r = get(k);
      if (a.type === 'income') r.income -= p.amount;
      else r.expense += p.amount;
    }
  }
  return [...rows.entries()]
    .map(([id, r]) => ({
      id,
      name: id === '__untagged' ? 'Untagged' : d.tags.find((t) => t.id === id)?.name ?? '(deleted tag)',
      group: d.tags.find((t) => t.id === id)?.group ?? '',
      income: round2(r.income),
      expense: round2(r.expense),
      profit: round2(r.income - r.expense),
    }))
    .sort((a, b) => (a.id === '__untagged' ? 1 : b.id === '__untagged' ? -1 : b.income - a.income));
}

/** Last posting date per account. */
export function lastActivity(d: BizData): Map<string, string> {
  const m = new Map<string, string>();
  for (const p of postings(d)) if (p.source !== 'opening') m.set(p.accountId, p.date);
  return m;
}

/** Income and expense by account for each tag — the data behind the side-by-side tag comparison. */
export function tagComparison(d: BizData, from: string, to: string, tagKeys: string[]) {
  const accById = new Map(d.accounts.map((a) => [a.id, a]));
  const cells = new Map<string, number>(); // `${tag}|${account}` -> amount (income positive, expense positive)
  const used = new Set<string>();
  const want = new Set(tagKeys);
  for (const p of postings(d)) {
    if (p.date < from || p.date > to) continue;
    const a = accById.get(p.accountId);
    if (!a || (a.type !== 'income' && a.type !== 'expense')) continue;
    for (const k of p.tagIds?.length ? p.tagIds : ['__untagged']) {
      if (!want.has(k)) continue;
      const key = `${k}|${a.id}`;
      cells.set(key, (cells.get(key) || 0) + (a.type === 'income' ? -p.amount : p.amount));
      used.add(a.id);
    }
  }
  const accounts = d.accounts.filter((a) => used.has(a.id)).sort((x, y) => x.name.localeCompare(y.name));
  const cell = (tag: string, acc: string) => round2(cells.get(`${tag}|${acc}`) || 0);
  return {
    income: accounts.filter((a) => a.type === 'income'),
    expense: accounts.filter((a) => a.type === 'expense'),
    cell,
  };
}

/** Wages, withholdings, deductions and employer taxes per employee for payroll runs paid in the period. */
export function payrollSummary(d: BizData, from: string, to: string) {
  const rows = new Map<string, { gross: number; withholding: number; deductions: number; employerTax: number; net: number; hours: number; runs: number }>();
  for (const r of d.payrollRuns) {
    if (r.payDate < from || r.payDate > to) continue;
    for (const l of r.lines) {
      const e = rows.get(l.employeeId) || { gross: 0, withholding: 0, deductions: 0, employerTax: 0, net: 0, hours: 0, runs: 0 };
      e.gross += l.gross;
      e.withholding += l.withholding;
      e.deductions += l.deductions;
      e.employerTax += l.employerTax;
      e.net += l.net;
      e.hours += l.hours || 0;
      e.runs += 1;
      rows.set(l.employeeId, e);
    }
  }
  return [...rows.entries()]
    .map(([id, r]) => {
      const emp = d.employees.find((e) => e.id === id);
      return {
        id,
        name: emp ? `${emp.firstName} ${emp.lastName}` : '(removed employee)',
        gross: round2(r.gross),
        withholding: round2(r.withholding),
        deductions: round2(r.deductions),
        employerTax: round2(r.employerTax),
        net: round2(r.net),
        hours: round2(r.hours),
        runs: r.runs,
        cost: round2(r.gross + r.employerTax),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Amounts paid to vendors marked as 1099 contractors (bill payments and direct withdrawals) in the period. */
export function contractorPayments(d: BizData, from: string, to: string) {
  const ids = new Set(d.vendors.filter((v) => v.contractor).map((v) => v.id));
  const paid = new Map<string, number>();
  const add = (id: string, n: number) => paid.set(id, (paid.get(id) || 0) + n);
  for (const b of d.bills) if (ids.has(b.vendorId)) for (const p of b.payments) if (p.date >= from && p.date <= to) add(b.vendorId, p.amount);
  for (const t of d.transactions) if (t.vendorId && ids.has(t.vendorId) && t.amount < 0 && t.date >= from && t.date <= to) add(t.vendorId, -t.amount);
  return [...ids].map((id) => {
    const v = d.vendors.find((x) => x.id === id)!;
    return { id, name: v.name, address: v.address, total: round2(paid.get(id) || 0) };
  }).sort((a, b) => b.total - a.total);
}

/** Money customers have paid beyond what they owe on an invoice (overpayments held as credit). */
export function customerCredits(d: BizData, asOf: string) {
  const rows = new Map<string, { credit: number; invoices: string[] }>();
  for (const i of d.invoices) {
    if (!invoiceIsPosted(i)) continue;
    const total = calcTotals(i.items, d.taxes, i.discount).total;
    const paid = sumPayments(i.payments.filter((p) => p.date <= asOf));
    if (paid - total > 0.004) {
      const r = rows.get(i.customerId) || { credit: 0, invoices: [] };
      r.credit += paid - total;
      r.invoices.push(i.number);
      rows.set(i.customerId, r);
    }
  }
  return [...rows.entries()].map(([id, r]) => ({ id, name: d.customers.find((c) => c.id === id)?.name ?? '(deleted customer)', credit: round2(r.credit), invoices: r.invoices }));
}
