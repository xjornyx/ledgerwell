import { describe, expect, it } from 'vitest';
import { emptyBusiness } from '../seed';
import { fillTemplate, renderTemplate } from '../templates';
import { lastScheduledReminder, remindersDue } from '../reminders';
import { depositAmount } from '../../components/DocPreview';
import type { Invoice } from '../types';

describe('email templates', () => {
  it('fills placeholders and drops empty lines from missing values', () => {
    expect(fillTemplate('Hi {customer},\n{payLink}\n\n\nBye {nope}', { customer: 'Ana' })).toBe('Hi Ana,\n\nBye');
  });
  it('uses a customized template when present and labels the pay link', () => {
    const d = emptyBusiness('Galaxy LLC');
    d.settings.templates = { invoice: { subject: '{business} #{number}', body: '{payLink}' } };
    const m = renderTemplate(d, 'invoice', { number: '7', payLink: 'https://pay.example/7' });
    expect(m.subject).toBe('Galaxy LLC #7');
    expect(m.body).toBe('Pay online: https://pay.example/7');
  });
});

describe('reminder schedule', () => {
  const make = (p: Partial<Invoice>): Invoice => ({
    id: 'i', number: '1', customerId: 'c', date: '2026-11-01', dueDate: '2026-11-20', status: 'sent', createdAt: '2026-11-01',
    items: [{ id: 'l', description: 'x', qty: 1, price: 100, accountId: 'acc_sales', taxIds: [] }], payments: [], ...p,
  });
  it('finds the latest scheduled date and whether a reminder is due', () => {
    const d = emptyBusiness();
    d.settings.reminderAfter = [0, 3, 7];
    d.settings.reminderBefore = [3];
    d.invoices.push(make({}));
    expect(lastScheduledReminder(d, d.invoices[0], '2026-11-18')).toBe('2026-11-17');
    expect(lastScheduledReminder(d, d.invoices[0], '2026-11-24')).toBe('2026-11-23');
    expect(remindersDue(d, '2026-11-24')).toHaveLength(1);
    d.invoices[0].lastReminderAt = '2026-11-23';
    expect(remindersDue(d, '2026-11-24')).toHaveLength(0);
    expect(remindersDue(d, '2026-11-27')).toHaveLength(1);
  });
  it('skips paid, draft and unsent invoices', () => {
    const d = emptyBusiness();
    d.invoices.push(make({ id: 'a', status: 'draft' }), make({ id: 'b', status: 'unsent' }), make({ id: 'c', payments: [{ id: 'p', date: '2026-11-02', amount: 100, accountId: 'acc_checking', method: 'Cash' }] }));
    expect(remindersDue(d, '2026-12-30')).toHaveLength(0);
  });
});

describe('estimate deposits', () => {
  it('computes percent and capped fixed deposits', () => {
    expect(depositAmount(1000, { kind: 'percent', value: 25 })).toBe(250);
    expect(depositAmount(1000, { kind: 'amount', value: 1500 })).toBe(1000);
  });
});
