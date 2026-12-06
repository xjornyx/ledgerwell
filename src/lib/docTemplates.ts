import type { BizData, BusinessSettings, DocFont, DocLayout, DocTemplate, DocTemplateShow } from './types';

export const LAYOUTS: { id: DocLayout; label: string; help: string }[] = [
  { id: 'contemporary', label: 'Contemporary', help: 'Color band on top, colored table header' },
  { id: 'classic', label: 'Classic', help: 'Black and white, ruled lines, prints well' },
  { id: 'modern', label: 'Modern', help: 'Large title and a colored side panel for totals' },
  { id: 'minimal', label: 'Minimal', help: 'Lots of white space, thin lines' },
  { id: 'bold', label: 'Bold', help: 'Full-width colored header with your name in white' },
];

export const FONTS: Record<DocFont, { label: string; stack: string }> = {
  sans: { label: 'Clean (sans-serif)', stack: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  serif: { label: 'Traditional (serif)', stack: "Georgia, 'Times New Roman', serif" },
  rounded: { label: 'Friendly (rounded)', stack: "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Segoe UI', system-ui, sans-serif" },
  mono: { label: 'Technical (monospace)', stack: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" },
};

export const SHOW_LABELS: Record<keyof DocTemplateShow, string> = {
  businessAddress: 'Your business address',
  businessContact: 'Your phone, email and website',
  customerAddress: 'Customer address',
  customerContact: "Customer's contact, phone and email",
  reference: 'P.O. / reference number',
  itemDescriptions: 'Item descriptions',
  taxNumbers: 'Tax registration numbers',
  paymentBox: 'How to pay box (invoices)',
  notes: 'Notes / terms',
  footer: 'Footer',
  signature: 'Signature line',
};

/** Every switch is on unless the template turns it off (signature is off by default). */
export const shows = (t: DocTemplate, k: keyof DocTemplateShow) => (k === 'signature' ? !!t.show[k] : t.show[k] !== false);

const HEX = /^#[0-9a-f]{6}$/i;
/** Colors come from saved data; only accept #rrggbb so nothing else can be injected into styles. */
export const safeColor = (c: string | undefined, fallback = '#0e7c6b') => (c && HEX.test(c) ? c : fallback);

/** The look a business had before templates existed, built from its general settings. */
export function legacyTemplate(s: BusinessSettings): DocTemplate {
  return {
    id: '',
    name: 'Standard',
    usedFor: 'both',
    layout: s.template || 'contemporary',
    accentColor: s.accentColor || '#0e7c6b',
    font: s.template === 'modern' ? 'serif' : 'sans',
    logoPosition: 'left',
    logoSize: 'md',
    show: { itemDescriptions: s.showItemDescription },
  };
}

export function newDocTemplate(s: BusinessSettings, layout: DocLayout = 'contemporary'): DocTemplate {
  return {
    ...legacyTemplate(s),
    id: crypto.randomUUID(),
    name: `${LAYOUTS.find((l) => l.id === layout)!.label} template`,
    layout,
    font: layout === 'classic' || layout === 'modern' ? 'serif' : 'sans',
    show: {},
  };
}

export function templatesFor(d: BizData, kind: 'invoice' | 'estimate') {
  return (d.settings.docTemplates || []).filter((t) => t.usedFor === 'both' || t.usedFor === kind);
}

/** The template a document uses: its own choice, else the business default for that kind, else the general settings. */
export function resolveTemplate(d: BizData, kind: 'invoice' | 'estimate', templateId?: string): DocTemplate {
  const list = d.settings.docTemplates || [];
  const id = templateId || (kind === 'invoice' ? d.settings.defaultInvoiceTemplateId : d.settings.defaultEstimateTemplateId);
  const t = list.find((x) => x.id === id);
  return t ?? legacyTemplate(d.settings);
}

/** Title, subheading, notes and footer a new document gets from its template (falling back to general settings). */
export function templateDefaults(d: BizData, kind: 'invoice' | 'estimate', templateId?: string) {
  const s = d.settings;
  const t = resolveTemplate(d, kind, templateId);
  return kind === 'invoice'
    ? { title: t.title || s.invoiceTitle, summary: t.subheading || s.invoiceSubheading || undefined, notes: t.notes ?? s.invoiceNotes, footer: t.footer ?? s.invoiceFooter }
    : { title: t.title || s.estimateTitle, summary: t.subheading || s.estimateSubheading || undefined, notes: t.notes ?? (s.estimateNotes || ''), footer: t.footer ?? (s.estimateFooter || undefined) };
}

/**
 * Switching a document to another template: fields still holding the old template's
 * defaults take the new template's; anything the user typed is kept.
 */
export function switchTemplate<T extends { templateId?: string; title?: string; summary?: string; notes?: string; footer?: string }>(d: BizData, kind: 'invoice' | 'estimate', doc: T, templateId: string | undefined): T {
  const before = templateDefaults(d, kind, doc.templateId);
  const after = templateDefaults(d, kind, templateId);
  const out = { ...doc, templateId };
  for (const k of ['title', 'summary', 'notes', 'footer'] as const) if ((doc[k] || '') === (before[k] || '')) out[k] = after[k] as never;
  return out;
}
