import { useState } from 'react';
import { DocPreview } from '../components/DocPreview';
import { EditColumnsModal } from '../components/DocExtras';
import { Badge, Field, confirmAction, toast } from '../components/ui';
import { FONTS, LAYOUTS, SHOW_LABELS, legacyTemplate, newDocTemplate, safeColor, shows, templatesFor } from '../lib/docTemplates';
import { useBiz, useStore } from '../lib/store';
import type { BizData, DocFont, DocLayout, DocTemplate, DocTemplateShow } from '../lib/types';
import { addDays, today } from '../lib/utils';

const SAMPLE_ITEMS = [
  { id: 's1', description: 'Design consultation', qty: 3, price: 120, accountId: '', taxIds: [] },
  { id: 's2', description: 'Materials and supplies', qty: 1, price: 245.5, accountId: '', taxIds: [] },
];

/** A copy of the business with one sample customer, so previews never show real client data by accident. */
function sampleBiz(d: BizData): BizData {
  return {
    ...d,
    customers: [
      {
        id: '__sample',
        name: 'Sample Customer Ltd.',
        contactName: 'Jordan Lee',
        email: 'jordan@example.com',
        phone: '(555) 010-2030',
        address: { line1: '42 Harbor Road', city: 'Portland', region: 'OR', postal: '97201', country: 'United States' },
      } as BizData['customers'][number],
    ],
  };
}

function Preview({ d, t, kind }: { d: BizData; t: DocTemplate; kind: 'invoice' | 'estimate' }) {
  return (
    <DocPreview
      d={sampleBiz(d)}
      kind={kind}
      template={t}
      number={kind === 'invoice' ? `${d.settings.invoicePrefix}${d.settings.nextInvoiceNumber}` : `${d.settings.estimatePrefix}${d.settings.nextEstimateNumber}`}
      customerId="__sample"
      date={today()}
      dueLabel={kind === 'invoice' ? 'Payment Due' : 'Valid Until'}
      dueDate={addDays(today(), kind === 'invoice' ? d.settings.defaultTermsDays : d.settings.defaultEstimateDays)}
      poNumber="PO-2041"
      items={SAMPLE_ITEMS}
      notes={t.notes || (kind === 'invoice' ? d.settings.invoiceNotes : d.settings.estimateNotes) || 'Thank you for your business.'}
      footer={t.footer || (kind === 'invoice' ? d.settings.invoiceFooter : d.settings.estimateFooter)}
      payments={[]}
    />
  );
}

export function DocTemplates() {
  const d = useBiz();
  const updateSettings = useStore((s) => s.updateSettings);
  const s = d.settings;
  const list = s.docTemplates || [];
  const [editing, setEditing] = useState<DocTemplate | null>(null);

  const save = (t: DocTemplate) => {
    const exists = list.some((x) => x.id === t.id);
    const docTemplates = exists ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t];
    const patch: Parameters<typeof updateSettings>[0] = { docTemplates };
    // The first template becomes the default automatically.
    if (!s.defaultInvoiceTemplateId && t.usedFor !== 'estimate') patch.defaultInvoiceTemplateId = t.id;
    if (!s.defaultEstimateTemplateId && t.usedFor !== 'invoice') patch.defaultEstimateTemplateId = t.id;
    updateSettings(patch);
    toast('Template saved');
    setEditing(null);
  };

  if (editing) return <Designer d={d} initial={editing} onSave={save} onCancel={() => setEditing(null)} />;

  const isDefault = (t: DocTemplate) => [s.defaultInvoiceTemplateId === t.id && 'invoices', s.defaultEstimateTemplateId === t.id && 'estimates'].filter(Boolean).join(' and ');

  return (
    <div className="stack">
      <div className="card card-pad stack">
        <div className="row between wrap" style={{ gap: 12 }}>
          <div>
            <h3>Invoice & quote templates</h3>
            <p className="muted small">Design how your invoices and estimates (quotes) look. Pick a default for each, or choose a template on each document.</p>
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            {LAYOUTS.map((l) => (
              <button key={l.id} className="btn sm" title={l.help} onClick={() => setEditing(newDocTemplate(s, l.id))}>
                ＋ {l.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!list.length && (
        <div className="card card-pad">
          <p>
            You have no templates yet, so documents use your <strong>{legacyTemplate(s).layout}</strong> look from “Invoices and estimates” settings. Start one from a layout above.
          </p>
        </div>
      )}

      <div className="template-grid">
        {list.map((t) => (
          <div key={t.id} className="card template-card">
            <div className="template-thumb" aria-hidden>
              <div className="template-thumb-inner">
                <Preview d={d} t={t} kind={t.usedFor === 'estimate' ? 'estimate' : 'invoice'} />
              </div>
            </div>
            <div className="card-pad stack" style={{ gap: 6 }}>
              <div className="row between" style={{ gap: 8 }}>
                <strong>{t.name}</strong>
                <span className="color-dot" style={{ background: safeColor(t.accentColor) }} />
              </div>
              <div className="small muted">
                {{ both: 'Invoices and estimates', invoice: 'Invoices only', estimate: 'Estimates only' }[t.usedFor]} · {LAYOUTS.find((l) => l.id === t.layout)?.label}
              </div>
              {isDefault(t) && <Badge tone="brand">Default for {isDefault(t)}</Badge>}
              <div className="row wrap" style={{ gap: 6 }}>
                <button className="btn sm primary" onClick={() => setEditing(structuredClone(t))}>
                  Edit
                </button>
                <button className="btn sm" onClick={() => setEditing({ ...structuredClone(t), id: crypto.randomUUID(), name: `${t.name} (copy)` })}>
                  Duplicate
                </button>
                {t.usedFor !== 'estimate' && s.defaultInvoiceTemplateId !== t.id && (
                  <button className="btn sm" onClick={() => updateSettings({ defaultInvoiceTemplateId: t.id })}>
                    Use for invoices
                  </button>
                )}
                {t.usedFor !== 'invoice' && s.defaultEstimateTemplateId !== t.id && (
                  <button className="btn sm" onClick={() => updateSettings({ defaultEstimateTemplateId: t.id })}>
                    Use for estimates
                  </button>
                )}
                <button
                  className="btn sm"
                  onClick={() => {
                    if (!confirmAction(`Delete the template “${t.name}”? Documents using it switch to your default look.`)) return;
                    updateSettings({
                      docTemplates: list.filter((x) => x.id !== t.id),
                      defaultInvoiceTemplateId: s.defaultInvoiceTemplateId === t.id ? undefined : s.defaultInvoiceTemplateId,
                      defaultEstimateTemplateId: s.defaultEstimateTemplateId === t.id ? undefined : s.defaultEstimateTemplateId,
                    });
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Designer({ d, initial, onSave, onCancel }: { d: BizData; initial: DocTemplate; onSave: (t: DocTemplate) => void; onCancel: () => void }) {
  const [t, setT] = useState<DocTemplate>(initial);
  const [kind, setKind] = useState<'invoice' | 'estimate'>(initial.usedFor === 'estimate' ? 'estimate' : 'invoice');
  const [cols, setCols] = useState(false);
  const set = (p: Partial<DocTemplate>) => setT((x) => ({ ...x, ...p }));
  const setShow = (k: keyof DocTemplateShow, v: boolean) => setT((x) => ({ ...x, show: { ...x.show, [k]: v } }));

  return (
    <div className="designer">
      <div className="card card-pad stack designer-form">
        <div className="row between">
          <h3>Design template</h3>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" onClick={onCancel}>
              Cancel
            </button>
            <button className="btn primary" onClick={() => (t.name.trim() ? onSave({ ...t, name: t.name.trim().slice(0, 80) }) : toast('Give the template a name'))}>
              Save template
            </button>
          </div>
        </div>
        <Field label="Template name">
          <input value={t.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} />
        </Field>
        <Field label="Use for">
          <select
            value={t.usedFor}
            onChange={(e) => {
              const usedFor = e.target.value as DocTemplate['usedFor'];
              set({ usedFor });
              if (usedFor !== 'both') setKind(usedFor);
            }}
          >
            <option value="both">Invoices and estimates</option>
            <option value="invoice">Invoices only</option>
            <option value="estimate">Estimates (quotes) only</option>
          </select>
        </Field>

        <h4>Look</h4>
        <div className="layout-picker" role="radiogroup" aria-label="Layout">
          {LAYOUTS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={t.layout === l.id} className={t.layout === l.id ? 'on' : ''} onClick={() => set({ layout: l.id as DocLayout })} title={l.help}>
              <span className={`mini-layout ${l.id}`} style={{ ['--accent' as string]: safeColor(t.accentColor) }}>
                <i />
                <b />
                <b />
              </span>
              {l.label}
            </button>
          ))}
        </div>
        <div className="form-grid">
          <Field label="Accent color">
            <div className="row" style={{ gap: 8 }}>
              <input type="color" value={safeColor(t.accentColor)} onChange={(e) => set({ accentColor: e.target.value })} style={{ height: 40, width: 56, padding: 2 }} />
              {['#0e7c6b', '#1c64c4', '#6741d9', '#c2255c', '#e8590c', '#212529'].map((c) => (
                <button key={c} type="button" className="color-dot big" style={{ background: c }} aria-label={`Use color ${c}`} onClick={() => set({ accentColor: c })} />
              ))}
            </div>
          </Field>
          <Field label="Font">
            <select value={t.font} onChange={(e) => set({ font: e.target.value as DocFont })}>
              {(Object.keys(FONTS) as DocFont[]).map((f) => (
                <option key={f} value={f}>
                  {FONTS[f].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Logo position">
            <select value={t.logoPosition} onChange={(e) => set({ logoPosition: e.target.value as DocTemplate['logoPosition'] })}>
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </Field>
          <Field label="Logo size" hint={d.settings.logoDataUrl ? undefined : 'Upload your logo in Business profile or Invoices settings'}>
            <select value={t.logoSize} onChange={(e) => set({ logoSize: e.target.value as DocTemplate['logoSize'] })}>
              <option value="sm">Small</option>
              <option value="md">Medium</option>
              <option value="lg">Large</option>
            </select>
          </Field>
        </div>

        <h4>Wording</h4>
        <div className="form-grid">
          <Field label="Document title" hint="e.g. Quote, Proposal, Tax invoice. Empty = Invoice / Estimate">
            <input value={t.title || ''} onChange={(e) => set({ title: e.target.value || undefined })} maxLength={40} />
          </Field>
          <Field label="Subheading">
            <input value={t.subheading || ''} onChange={(e) => set({ subheading: e.target.value || undefined })} maxLength={120} />
          </Field>
          <Field label="Default notes / terms" className="full" hint="Filled in on new documents that use this template">
            <textarea rows={3} value={t.notes || ''} onChange={(e) => set({ notes: e.target.value || undefined })} maxLength={4000} />
          </Field>
          <Field label="Default footer" className="full">
            <input value={t.footer || ''} onChange={(e) => set({ footer: e.target.value || undefined })} maxLength={300} />
          </Field>
        </div>
        <div>
          <button type="button" className="btn sm" onClick={() => setCols(true)}>
            ✎ Column names
          </button>
        </div>

        <h4>Show on the document</h4>
        <div className="show-grid">
          {(Object.keys(SHOW_LABELS) as (keyof DocTemplateShow)[]).map((k) => (
            <label key={k} className="check">
              <input type="checkbox" checked={shows(t, k)} onChange={(e) => setShow(k, e.target.checked)} /> {SHOW_LABELS[k]}
            </label>
          ))}
        </div>
        {shows(t, 'signature') && (
          <Field label="Text under the signature line">
            <input value={t.signatureLabel || ''} placeholder={kind === 'estimate' ? 'Accepted by (signature and date)' : 'Signature'} onChange={(e) => set({ signatureLabel: e.target.value || undefined })} maxLength={80} />
          </Field>
        )}
      </div>

      <div className="designer-preview">
        {t.usedFor === 'both' && (
          <div className="doc-tabs" role="tablist" aria-label="Preview as">
            <button role="tab" aria-selected={kind === 'invoice'} className={kind === 'invoice' ? 'on' : ''} onClick={() => setKind('invoice')}>
              Invoice preview
            </button>
            <button role="tab" aria-selected={kind === 'estimate'} className={kind === 'estimate' ? 'on' : ''} onClick={() => setKind('estimate')}>
              Estimate preview
            </button>
          </div>
        )}
        <Preview d={d} t={t} kind={kind} />
      </div>
      {cols && <EditColumnsModal value={t.columns} onSave={(columns) => set({ columns })} onClose={() => setCols(false)} />}
    </div>
  );
}

/** "Template" dropdown on invoice and estimate editors. */
export function TemplatePicker({ d, kind, value, onChange }: { d: BizData; kind: 'invoice' | 'estimate'; value?: string; onChange: (id: string | undefined) => void }) {
  const list = templatesFor(d, kind);
  if (!list.length) return null;
  const defId = kind === 'invoice' ? d.settings.defaultInvoiceTemplateId : d.settings.defaultEstimateTemplateId;
  const defName = list.find((t) => t.id === defId)?.name ?? 'Standard';
  return (
    <Field label="Template">
      <select value={value || ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Default ({defName})</option>
        {list.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
