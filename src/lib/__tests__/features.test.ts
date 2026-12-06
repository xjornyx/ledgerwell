import { describe, expect, it } from 'vitest';
import { demoBusiness, emptyBusiness } from '../seed';
import { applyRules, ruleMatches } from '../rules';
import { postings, profitAndLoss, profitByTag } from '../ledger';
import { parseOFX } from '../ofx';
import { fillPaymentLink, invoicePayLink } from '../payments';
import { round2 } from '../utils';
import type { Rule, Transaction } from '../types';

const rule = (p: Partial<Rule>): Rule => ({ id: 'r', name: 'r', active: true, op: 'contains', value: 'uber', direction: 'any', set: {}, ...p });
const tx = (p: Partial<Transaction>): Transaction => ({ id: 't', date: '2026-03-01', description: 'UBER TRIP 123', accountId: 'acc_checking', amount: -25, reviewed: false, ...p });

describe('auto-update rules', () => {
  it('matches by text, direction, account and amount range', () => {
    expect(ruleMatches(rule({}), tx({}))).toBe(true);
    expect(ruleMatches(rule({ op: 'startsWith', value: 'trip' }), tx({}))).toBe(false);
    expect(ruleMatches(rule({ op: 'equals', value: 'uber trip 123' }), tx({}))).toBe(true);
    expect(ruleMatches(rule({ direction: 'in' }), tx({}))).toBe(false);
    expect(ruleMatches(rule({ accountId: 'acc_card' }), tx({}))).toBe(false);
    expect(ruleMatches(rule({ minAmount: 30 }), tx({}))).toBe(false);
    expect(ruleMatches(rule({ maxAmount: 20 }), tx({}))).toBe(false);
    expect(ruleMatches(rule({ active: false }), tx({}))).toBe(false);
  });

  it('applies only the first matching rule and merges tags', () => {
    const d = emptyBusiness();
    d.rules.push(rule({ id: 'a', set: { categoryId: 'acc_travel', tagIds: ['x'], reviewed: true } }), rule({ id: 'b', set: { categoryId: 'other' } }));
    const t = tx({ tagIds: ['y'] });
    expect(applyRules(d, t)).toBe(true);
    expect(t.categoryId).toBe('acc_travel');
    expect(t.ruleId).toBe('a');
    expect(t.reviewed).toBe(true);
    expect(t.tagIds?.sort()).toEqual(['x', 'y']);
    expect(applyRules(d, tx({ description: 'coffee' }))).toBe(false);
  });
});

describe('profit by tag', () => {
  it('untagged plus tagged rows add up to total profit when no item has two tags', () => {
    const d = demoBusiness();
    const from = '1970-01-01', to = '2999-12-31';
    const multi = postings(d).some((p) => (p.tagIds?.length || 0) > 1);
    const rows = profitByTag(d, from, to);
    expect(rows.find((r) => r.id === '__untagged')).toBeTruthy();
    if (!multi) expect(round2(rows.reduce((s, r) => s + r.profit, 0))).toBeCloseTo(profitAndLoss(d, from, to).net, 2);
    expect(rows.some((r) => r.id !== '__untagged' && (r.income || r.expense))).toBe(true);
  });
});

describe('OFX import', () => {
  it('reads SGML-style statements', () => {
    const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260305120000<TRNAMT>-42.50<FITID>A1<NAME>Coffee &amp; Co
</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260306<TRNAMT>1200.00<FITID>A2<MEMO>Client deposit
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    expect(parseOFX(ofx)).toEqual([
      { date: '2026-03-05', description: 'Coffee & Co', amount: -42.5, fitid: 'A1' },
      { date: '2026-03-06', description: 'Client deposit', amount: 1200, fitid: 'A2' },
    ]);
  });
});

describe('payment links', () => {
  it('fills placeholders and respects the on/off switch', () => {
    expect(fillPaymentLink('https://pay.example/x?a={amount}&ref={invoice}', 12.5, 'INV 7')).toBe('https://pay.example/x?a=12.50&ref=INV%207');
    const s = emptyBusiness().settings;
    expect(invoicePayLink({ ...s, paymentLink: 'https://p.example', paymentsEnabled: false }, 10, '1')).toBeUndefined();
    expect(invoicePayLink({ ...s, paymentLink: 'https://p.example', paymentsEnabled: true }, 10, '1')).toBe('https://p.example/');
  });
});

describe('split transactions', () => {
  it('posts each split to its own category, keeps the books balanced, and counts split tax', () => {
    const d = emptyBusiness();
    d.accounts.push({ id: 'tx', name: 'Tax', type: 'liability', subtype: 'Sales Taxes' }, { id: 'sup', name: 'Supplies', type: 'expense', subtype: 'Operating Expense' }, { id: 'meal', name: 'Meals', type: 'expense', subtype: 'Operating Expense' });
    d.taxes.push({ id: 't', name: 'Tax', abbreviation: 'T', rate: 10, recoverable: true, accountId: 'tx' });
    d.transactions.push({
      id: 's', date: '2026-03-01', description: 'Walmart', accountId: 'acc_checking', amount: -150, reviewed: true,
      splits: [{ id: 'a', categoryId: 'sup', amount: 110, taxIds: ['t'] }, { id: 'b', categoryId: 'meal', amount: 40 }],
    });
    const ps = postings(d).filter((p) => p.sourceId === 's');
    expect(round2(ps.reduce((s, p) => s + p.amount, 0))).toBe(0);
    const by = (id: string) => round2(ps.filter((p) => p.accountId === id).reduce((s, p) => s + p.amount, 0));
    expect(by('acc_checking')).toBe(-150);
    expect(by('sup')).toBe(100);
    expect(by('tx')).toBe(10);
    expect(by('meal')).toBe(40);
  });
});

describe('compound tax and new reports', () => {
  it('charges a compound tax on the price plus the other taxes, and keeps the books balanced', async () => {
    const { calcTotals } = await import('../utils');
    const d = emptyBusiness();
    d.accounts.push({ id: 'g', name: 'GST', type: 'liability', subtype: 'Sales Taxes' }, { id: 'q', name: 'QST', type: 'liability', subtype: 'Sales Taxes' });
    d.taxes.push({ id: 'gst', name: 'GST', abbreviation: 'GST', rate: 5, recoverable: true, accountId: 'g' }, { id: 'qst', name: 'QST', abbreviation: 'QST', rate: 10, recoverable: true, accountId: 'q', compound: true });
    const t = calcTotals([{ id: 'l', description: 'x', qty: 1, price: 100, accountId: 'acc_sales', taxIds: ['gst', 'qst'] }], d.taxes);
    expect(t.taxes.find((x) => x.tax.id === 'gst')!.amount).toBe(5);
    expect(t.taxes.find((x) => x.tax.id === 'qst')!.amount).toBe(10.5);
    expect(t.total).toBe(115.5);
    d.customers.push({ id: 'c', name: 'C' });
    d.invoices.push({ id: 'i', number: '1', customerId: 'c', date: '2026-01-01', dueDate: '2026-01-31', status: 'sent', createdAt: '2026-01-01', items: [{ id: 'l', description: 'x', qty: 1, price: 100, accountId: 'acc_sales', taxIds: ['gst', 'qst'] }], payments: [{ id: 'p', date: '2026-01-05', amount: 120, accountId: 'acc_checking', method: 'Cash' }] });
    d.transactions.push({ id: 'tx', date: '2026-01-06', description: 'Supplies', accountId: 'acc_checking', amount: -115.5, reviewed: true, taxIds: ['gst', 'qst'] });
    expect(round2(postings(d).reduce((s, p) => s + p.amount, 0))).toBe(0);
    const { customerCredits } = await import('../ledger');
    expect(customerCredits(d, '2026-12-31')).toEqual([{ id: 'c', name: 'C', credit: 4.5, invoices: ['1'] }]);
  });

  it('summarizes payroll and contractor payments', async () => {
    const { payrollSummary, contractorPayments } = await import('../ledger');
    const d = demoBusiness();
    const rows = payrollSummary(d, '1970-01-01', '2999-12-31');
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(round2(r.gross - r.withholding - r.deductions)).toBeCloseTo(r.net, 2);
    expect(contractorPayments(d, '1970-01-01', '2999-12-31').length).toBe(d.vendors.filter((v) => v.contractor).length);
  });
});
