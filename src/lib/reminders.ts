import { invoiceInfo, invoiceIsPosted } from './ledger';
import type { BizData, Invoice } from './types';
import { addDays } from './utils';

/**
 * The most recent scheduled reminder date (on or before `asOf`) for an invoice,
 * from the business's "before due" and "after due" reminder settings.
 */
export function lastScheduledReminder(d: BizData, inv: Invoice, asOf: string): string | undefined {
  const s = d.settings;
  const dates = [...(s.reminderBefore || []).map((n) => addDays(inv.dueDate, -n)), ...(s.reminderAfter || []).map((n) => addDays(inv.dueDate, n))]
    .filter((x) => x <= asOf && x >= inv.date)
    .sort();
  return dates[dates.length - 1];
}

/** Invoices that have a reminder scheduled for today or earlier that hasn't been sent yet. */
export function remindersDue(d: BizData, asOf: string): Invoice[] {
  return d.invoices.filter((inv) => {
    if (!invoiceIsPosted(inv) || inv.status === 'unsent') return false;
    if (invoiceInfo(inv, d.taxes).due <= 0) return false;
    const when = lastScheduledReminder(d, inv, asOf);
    if (!when) return false;
    return !inv.lastReminderAt || inv.lastReminderAt < when;
  });
}
