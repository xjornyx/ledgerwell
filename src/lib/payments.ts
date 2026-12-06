import type { BusinessSettings } from './types';
import { safeUrl } from './utils';

export const PAYMENT_METHODS = ['Credit card', 'Bank transfer (ACH)', 'Apple Pay', 'Google Pay', 'PayPal', 'Zelle', 'Check', 'Cash'];

export function fillPaymentLink(url: string | undefined, amount: number, invoice = ''): string | undefined {
  if (!url?.trim()) return undefined;
  // Only web links are allowed: a javascript: link here would run in whoever clicks Pay now.
  if (!/^https?:\/\//i.test(url.trim())) return undefined;
  return safeUrl(url.trim().replace(/\{amount\}/g, amount.toFixed(2)).replace(/\{invoice\}/g, encodeURIComponent(invoice)));
}

export function invoicePayLink(s: BusinessSettings, amount: number, invoice: string) {
  if (!s.paymentsEnabled) return undefined;
  return fillPaymentLink(s.paymentLink, amount, invoice);
}
