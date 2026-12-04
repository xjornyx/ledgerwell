import type { BizData, TemplateKey } from './types';

export const TEMPLATE_GROUPS: { title: string; keys: TemplateKey[] }[] = [
  { title: 'Invoices', keys: ['invoice', 'reminder', 'recurring', 'receipt', 'statement'] },
  { title: 'Estimates', keys: ['estimate'] },
];

export const TEMPLATE_LABEL: Record<TemplateKey, string> = {
  invoice: 'Invoice',
  reminder: 'Invoice reminder',
  recurring: 'Recurring invoice',
  receipt: 'Invoice payment receipt',
  statement: 'Customer statement',
  estimate: 'Estimate',
};

/** Placeholders that can be used in every template, with a short explanation. */
export const PLACEHOLDERS: { key: string; help: string }[] = [
  { key: 'customer', help: 'Customer contact or company name' },
  { key: 'business', help: 'Your business name' },
  { key: 'number', help: 'Invoice or estimate number' },
  { key: 'total', help: 'Document total' },
  { key: 'amountDue', help: 'Amount still owed' },
  { key: 'dueDate', help: 'Due date (or “valid until” for estimates)' },
  { key: 'paymentAmount', help: 'Amount of the payment (receipts)' },
  { key: 'paymentDate', help: 'Date of the payment (receipts)' },
  { key: 'payLink', help: 'Your online payment link, when turned on' },
  { key: 'instructions', help: 'Your payment instructions' },
];

export const DEFAULT_TEMPLATES: Record<TemplateKey, { subject: string; body: string }> = {
  invoice: {
    subject: 'Invoice {number} from {business}',
    body: 'Hi {customer},\n\nHere is invoice {number} for {total}, due {dueDate}.\nAmount due: {amountDue}\n{payLink}\n{instructions}\n\nThank you for your business,\n{business}',
  },
  reminder: {
    subject: 'Reminder: invoice {number} from {business}',
    body: 'Hi {customer},\n\nThis is a friendly reminder that invoice {number} for {amountDue} is due on {dueDate}.\n{payLink}\n{instructions}\n\nIf you have already paid, please ignore this message.\n\nThank you,\n{business}',
  },
  recurring: {
    subject: 'Your invoice {number} from {business}',
    body: 'Hi {customer},\n\nYour regular invoice {number} for {total} is ready and due {dueDate}.\n{payLink}\n{instructions}\n\nThank you,\n{business}',
  },
  receipt: {
    subject: 'Payment receipt for invoice {number}',
    body: 'Hi {customer},\n\nThank you! We received your payment of {paymentAmount} on {paymentDate} for invoice {number}.\nRemaining balance: {amountDue}\n\n{business}',
  },
  statement: {
    subject: 'Statement from {business}',
    body: 'Hi {customer},\n\nYour current balance with {business} is {amountDue}. Your statement is attached.\n\nThank you,\n{business}',
  },
  estimate: {
    subject: 'Estimate {number} from {business}',
    body: 'Hi {customer},\n\nPlease find estimate {number} for {total}, valid until {dueDate}.\n\nLet us know if you have any questions.\n\n{business}',
  },
};

export function getTemplate(d: BizData, key: TemplateKey) {
  return d.settings.templates?.[key] ?? DEFAULT_TEMPLATES[key];
}

/** Fills {placeholders}; unknown or empty ones are removed and blank-line runs collapsed. */
export function fillTemplate(text: string, vars: Record<string, string | undefined>) {
  return text
    .replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function renderTemplate(d: BizData, key: TemplateKey, vars: Record<string, string | undefined>) {
  const t = getTemplate(d, key);
  const all: Record<string, string | undefined> = { business: d.settings.name, instructions: d.settings.paymentInstructions || '', ...vars };
  if (all.payLink) all.payLink = `Pay online: ${all.payLink}`;
  return { subject: fillTemplate(t.subject, all), body: fillTemplate(t.body, all) };
}

/** Opens the user's own email app with a prefilled message. */
export function openEmail(to: string | undefined, subject: string, body: string) {
  window.location.href = `mailto:${to || ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
