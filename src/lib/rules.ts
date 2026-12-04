import type { BizData, Rule, Transaction } from './types';

export function ruleMatches(r: Rule, t: Pick<Transaction, 'description' | 'amount' | 'accountId'>): boolean {
  if (!r.active || !r.value.trim()) return false;
  if (r.direction === 'in' && t.amount < 0) return false;
  if (r.direction === 'out' && t.amount > 0) return false;
  if (r.accountId && r.accountId !== t.accountId) return false;
  const amt = Math.abs(t.amount);
  if (r.minAmount !== undefined && r.minAmount !== null && amt < r.minAmount) return false;
  if (r.maxAmount !== undefined && r.maxAmount !== null && r.maxAmount > 0 && amt > r.maxAmount) return false;
  const d = t.description.toLowerCase().trim();
  const v = r.value.toLowerCase().trim();
  if (r.op === 'equals') return d === v;
  if (r.op === 'startsWith') return d.startsWith(v);
  return d.includes(v);
}

/** Applies the first matching rule to a transaction (mutates). Returns true if a rule applied. */
export function applyRules(d: BizData, t: Transaction): boolean {
  const r = d.rules.find((x) => ruleMatches(x, t));
  if (!r) return false;
  const s = r.set;
  if (s.categoryId && s.categoryId !== t.accountId) t.categoryId = s.categoryId;
  if (s.description) t.description = s.description;
  if (s.vendorId && t.amount < 0) t.vendorId = s.vendorId;
  if (s.customerId && t.amount > 0) t.customerId = s.customerId;
  if (s.tagIds?.length) t.tagIds = [...new Set([...(t.tagIds || []), ...s.tagIds])];
  if (s.reviewed) t.reviewed = true;
  t.ruleId = r.id;
  return true;
}
