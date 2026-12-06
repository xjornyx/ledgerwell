import { describe, expect, it } from 'vitest';
import { emptyBusiness } from '../seed';
import { newDocTemplate, resolveTemplate, safeColor, switchTemplate, templateDefaults, templatesFor } from '../docTemplates';

describe('invoice & quote templates', () => {
  const d = emptyBusiness('Test');
  const inv = { ...newDocTemplate(d.settings, 'bold'), name: 'Invoices', usedFor: 'invoice' as const, notes: 'Pay in 14 days', title: 'Tax invoice' };
  const quote = { ...newDocTemplate(d.settings, 'minimal'), name: 'Quotes', usedFor: 'estimate' as const, title: 'Quote', notes: 'Valid 30 days' };
  d.settings.docTemplates = [inv, quote];
  d.settings.defaultEstimateTemplateId = quote.id;

  it('without a choice, uses the business default, then the general settings', () => {
    expect(resolveTemplate(d, 'estimate').id).toBe(quote.id);
    expect(resolveTemplate(d, 'invoice').id).toBe(''); // no invoice default yet → general look
    expect(resolveTemplate(d, 'invoice', inv.id).layout).toBe('bold');
  });
  it('only offers templates meant for that kind of document', () => {
    expect(templatesFor(d, 'invoice').map((t) => t.name)).toEqual(['Invoices']);
    expect(templatesFor(d, 'estimate').map((t) => t.name)).toEqual(['Quotes']);
  });
  it('fills new documents from the template', () => {
    expect(templateDefaults(d, 'estimate')).toMatchObject({ title: 'Quote', notes: 'Valid 30 days' });
    expect(templateDefaults(d, 'invoice').title).toBe(d.settings.invoiceTitle);
  });
  it('switching template replaces untouched text but keeps what the user typed', () => {
    const start = { ...templateDefaults(d, 'invoice'), templateId: undefined as string | undefined };
    const switched = switchTemplate(d, 'invoice', start, inv.id);
    expect(switched).toMatchObject({ templateId: inv.id, title: 'Tax invoice', notes: 'Pay in 14 days' });
    const typed = switchTemplate(d, 'invoice', { ...switched, notes: 'My own terms' }, undefined);
    expect(typed.notes).toBe('My own terms');
    expect(typed.title).toBe(d.settings.invoiceTitle);
  });
  it('only accepts #rrggbb colors from saved data', () => {
    expect(safeColor('#AbC123')).toBe('#AbC123');
    expect(safeColor('red;background:url(https://evil.example/x)')).toBe('#0e7c6b');
    expect(safeColor('url(javascript:alert(1))')).toBe('#0e7c6b');
  });
});
