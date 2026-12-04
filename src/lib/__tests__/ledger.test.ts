import { describe, expect, it } from 'vitest';
import { demoBusiness, emptyBusiness } from '../seed';
import { aging, balanceSheet, balances, cashFlow, invoiceInfo, postings, profitAndLoss, salesTaxReport } from '../ledger';
import { round2 } from '../utils';
import type { BizData } from '../types';

const sumAll = (d: BizData) => round2(postings(d).reduce((s, p) => s + p.amount, 0));

describe('double-entry ledger', () => {
  it('demo books balance: debits equal credits and the balance sheet ties out', () => {
    for (let i = 0; i < 5; i++) {
      const d = demoBusiness();
      expect(sumAll(d)).toBeCloseTo(0, 2);
      expect(Math.abs(balanceSheet(d, '2999-12-31').check)).toBeLessThan(0.01);
    }
  });

  it('posts an invoice with tax and discount, then a payment', () => {
    const d = emptyBusiness();
    d.accounts.push({ id: 'tx', name: 'Tax', type: 'liability', subtype: 'Sales Taxes' });
    d.taxes.push({ id: 't', name: 'Tax', abbreviation: 'T', rate: 10, recoverable: true, accountId: 'tx' });
    d.customers.push({ id: 'c', name: 'C' });
    d.invoices.push({
      id: 'i', number: '1', customerId: 'c', date: '2026-01-10', dueDate: '2026-02-10', status: 'sent', createdAt: '2026-01-10',
      items: [{ id: 'l', description: 'x', qty: 2, price: 50, accountId: 'acc_sales', taxIds: ['t'] }],
      discount: 20, payments: [{ id: 'p', date: '2026-01-20', amount: 40, accountId: 'acc_checking', method: 'Cash' }],
    });
    const info = invoiceInfo(d.invoices[0], d.taxes, '2026-01-25');
    expect(info.totals.total).toBe(88); // (100-20) + 8 tax
    expect(info.due).toBe(48);
    expect(info.status).toBe('Partial');
    const b = balances(d);
    expect(b.get('acc_ar')).toBe(48);
    expect(b.get('acc_sales')).toBe(-80);
    expect(b.get('tx')).toBe(-8);
    expect(b.get('acc_checking')).toBe(40);
    expect(sumAll(d)).toBeCloseTo(0, 2);
    expect(profitAndLoss(d, '2026-01-01', '2026-12-31').net).toBe(80);
    expect(salesTaxReport(d, '2026-01-01', '2026-12-31')[0].collected).toBe(8);
    expect(aging(d, 'receivable', '2026-03-01')[0].d1_30).toBe(48);
  });

  it('draft and void invoices are not posted', () => {
    const d = emptyBusiness();
    const base = { number: '1', customerId: 'c', date: '2026-01-10', dueDate: '2026-02-10', createdAt: '', payments: [], items: [{ id: 'l', description: '', qty: 1, price: 100, accountId: 'acc_sales', taxIds: [] }] };
    d.invoices.push({ ...base, id: 'a', status: 'draft' }, { ...base, id: 'b', status: 'void' });
    expect(postings(d)).toHaveLength(0);
  });

  it('bank transactions: uncategorized, categorized with included tax, and transfers', () => {
    const d = emptyBusiness();
    d.accounts.push({ id: 'tx', name: 'Tax', type: 'liability', subtype: 'Sales Taxes' });
    d.taxes.push({ id: 't', name: 'Tax', abbreviation: 'T', rate: 10, recoverable: true, accountId: 'tx' });
    d.transactions.push(
      { id: '1', date: '2026-01-01', description: 'x', accountId: 'acc_checking', amount: -50, reviewed: false },
      { id: '2', date: '2026-01-02', description: 'y', accountId: 'acc_checking', amount: -110, categoryId: 'acc_office', taxIds: ['t'], reviewed: true },
      { id: '3', date: '2026-01-03', description: 'z', accountId: 'acc_checking', amount: -200, categoryId: 'acc_savings', reviewed: true },
    );
    const b = balances(d);
    expect(b.get('acc_uncat_exp')).toBe(50);
    expect(b.get('acc_office')).toBe(100);
    expect(b.get('tx')).toBe(10);
    expect(b.get('acc_savings')).toBe(200);
    expect(b.get('acc_checking')).toBe(-360);
    expect(sumAll(d)).toBeCloseTo(0, 2);
    // transfer between cash accounts is not a cash flow
    const cf = cashFlow(d, '2026-01-01', '2026-01-31');
    expect(cf.net).toBe(-160);
  });

  it('payroll posts gross, employer tax, net pay and liabilities', () => {
    const d = emptyBusiness();
    d.payrollRuns.push({ id: 'r', payDate: '2026-01-31', periodStart: '2026-01-01', periodEnd: '2026-01-31', accountId: 'acc_checking', createdAt: '',
      lines: [{ employeeId: 'e', hours: 0, gross: 1000, withholding: 150, deductions: 20, employerTax: 76.5, net: 830 }] });
    const b = balances(d);
    expect(b.get('acc_wages')).toBe(1000);
    expect(b.get('acc_payroll_tax')).toBe(76.5);
    expect(b.get('acc_checking')).toBe(-830);
    expect(b.get('acc_payroll_liab')).toBe(-246.5);
  });
});
