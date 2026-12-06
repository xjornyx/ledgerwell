import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { BizData, BusinessSettings, SalesTax, TemplateKey } from '../lib/types';
import { PLACEHOLDERS, TEMPLATE_GROUPS, TEMPLATE_LABEL, getTemplate, renderTemplate } from '../lib/templates';
import { emptyBusiness } from '../lib/seed';
import { download, fmtDate, money, readFileAsDataURL, today, uid } from '../lib/utils';
import { AddressFields, Badge, Field, Menu, Modal, PageHeader, confirmAction, toast } from '../components/ui';
import { DocPreview } from '../components/DocPreview';
import { cloudEnabled } from '../lib/cloud';
import { AccountSecurity, Team } from './Account';
import { DocTemplates } from './DocTemplates';

type Tab = 'business' | 'taxes' | 'invoices' | 'doc-templates' | 'templates' | 'preferences' | 'data' | 'businesses' | 'account' | 'team';

const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD', 'MXN', 'BRL', 'COP', 'CLP', 'ARS', 'PEN', 'INR', 'JPY', 'CNY', 'ZAR', 'NGN', 'KES', 'CHF', 'SEK'];

const SECTIONS: { title: string; items: { tab?: Tab; to?: string; label: string }[] }[] = [
  { title: 'Business', items: [{ tab: 'business', label: 'Business profile' }, { tab: 'businesses', label: 'Your businesses' }] },
  {
    title: 'Sales & Payments',
    items: [
      { tab: 'invoices', label: 'Invoices and estimates' },
      { tab: 'doc-templates', label: 'Invoice & quote templates' },
      { tab: 'templates', label: 'Message templates' },
      { to: '/sales/payments-setup', label: 'Payments' },
    ],
  },
  { title: 'Accounting', items: [{ tab: 'preferences', label: 'Dates & currency' }, { tab: 'taxes', label: 'Sales taxes' }] },
  { title: 'Payroll', items: [{ to: '/payroll/setup', label: 'Payroll setup' }] },
  { title: 'Other', items: [{ tab: 'data', label: 'Data export & backup' }] },
];
if (cloudEnabled) SECTIONS.unshift({ title: 'Account', items: [{ tab: 'account', label: 'Login & security' }, { tab: 'team', label: 'Team & access' }] });

export function Settings() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const tab = (sp.get('tab') as Tab) || 'business';
  const current = SECTIONS.flatMap((x) => x.items).find((i) => i.tab === tab);
  return (
    <div>
      <PageHeader title="Settings" sub={current?.label} />
      <div className="settings-layout">
        <nav className="card settings-nav" aria-label="Settings sections">
          {SECTIONS.map((sec) => (
            <div key={sec.title}>
              <h4>{sec.title}</h4>
              {sec.items.map((i) => (
                <button key={i.label} className={i.tab === tab ? 'on' : ''} aria-current={i.tab === tab ? 'page' : undefined} onClick={() => (i.to ? nav(i.to) : setSp({ tab: i.tab! }))}>
                  {i.label}
                  {i.to ? ' ↗' : ''}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div>
          {tab === 'business' && <BusinessProfile />}
          {tab === 'taxes' && <Taxes />}
          {tab === 'invoices' && <InvoiceCustomization />}
          {tab === 'doc-templates' && <DocTemplates />}
          {tab === 'templates' && <MessageTemplates />}
          {tab === 'preferences' && <Preferences />}
          {tab === 'businesses' && <Businesses />}
          {tab === 'data' && <DataTab />}
          {cloudEnabled && tab === 'account' && <AccountSecurity />}
          {cloudEnabled && tab === 'team' && <Team />}
        </div>
      </div>
    </div>
  );
}

function useSettingsForm() {
  const d = useBiz();
  const updateSettings = useStore((s) => s.updateSettings);
  const [s, setS] = useState<BusinessSettings>(structuredClone(d.settings));
  const set = (p: Partial<BusinessSettings>) => setS((x) => ({ ...x, ...p }));
  const save = () => {
    if (!s.name.trim()) return toast('Business name is required');
    updateSettings(s);
    toast('Settings saved');
  };
  return { d, s, set, save };
}

function BusinessProfile() {
  const { s, set, save } = useSettingsForm();
  return (
    <div className="card card-pad">
      <div className="form-grid">
        <Field label="Business name *" className="full">
          <input value={s.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Type of business">
          <input value={s.type} onChange={(e) => set({ type: e.target.value })} />
        </Field>
        <Field label="Email">
          <input type="email" value={s.email || ''} onChange={(e) => set({ email: e.target.value })} />
        </Field>
        <Field label="Phone">
          <input value={s.phone || ''} onChange={(e) => set({ phone: e.target.value })} />
        </Field>
        <Field label="Website">
          <input value={s.website || ''} onChange={(e) => set({ website: e.target.value })} />
        </Field>
        <AddressFields value={s.address} onChange={(address) => set({ address })} />
      </div>
      <div className="mt r">
        <button className="btn primary" onClick={save}>
          Save
        </button>
      </div>
    </div>
  );
}

function Taxes() {
  const d = useBiz();
  const mutate = useStore((s) => s.mutate);
  const [edit, setEdit] = useState<SalesTax | null | undefined>(undefined);
  return (
    <div className="card">
      <div className="card-head">
        <div>
          <h3>Sales taxes</h3>
          <div className="muted small">Each tax gets its own liability account to track what you collect and owe.</div>
        </div>
        <button className="btn primary" onClick={() => setEdit(null)}>
          Add a sales tax
        </button>
      </div>
      <table className="t responsive">
        <tbody>
          {d.taxes.map((t) => (
            <tr key={t.id}>
              <td>
                <div className="strong">
                  {t.name} ({t.abbreviation}) {t.archived && <Badge>Archived</Badge>}
                </div>
                <div className="muted small">{t.taxNumber ? `Tax number ${t.taxNumber}` : 'No tax number'} · {t.recoverable ? 'Recoverable' : 'Not recoverable'}{t.compound ? ' · Compound' : ''}{t.showTaxNumber ? ' · Number shown on invoices' : ''}</div>
              </td>
              <td className="r strong">{t.rate}%</td>
              <td className="r">
                <Menu
                  items={[
                    { label: 'Edit', onClick: () => setEdit(t) },
                    {
                      label: t.archived ? 'Restore' : 'Archive',
                      onClick: () =>
                        mutate((dd) => {
                          const x = dd.taxes.find((y) => y.id === t.id)!;
                          x.archived = !x.archived;
                        }),
                    },
                  ]}
                />
              </td>
            </tr>
          ))}
          {d.taxes.length === 0 && (
            <tr>
              <td className="muted">No sales taxes yet.</td>
            </tr>
          )}
        </tbody>
      </table>
      {edit !== undefined && <TaxForm initial={edit ?? undefined} onClose={() => setEdit(undefined)} />}
    </div>
  );
}

function TaxForm({ initial, onClose }: { initial?: SalesTax; onClose: () => void }) {
  const mutate = useStore((s) => s.mutate);
  const [t, setT] = useState<SalesTax>(initial ?? { id: uid(), name: '', abbreviation: '', rate: 0, recoverable: true, accountId: '' });
  return (
    <Modal
      title={initial ? 'Edit sales tax' : 'Create a sales tax'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (!t.name.trim() || !t.abbreviation.trim()) return toast('Name and abbreviation are required');
              if (!(t.rate >= 0 && t.rate <= 100)) return toast('Tax rate should be a number from 0 to 100, without a percent sign');
              mutate((dd) => {
                let accountId = t.accountId;
                if (!accountId || !dd.accounts.some((a) => a.id === accountId)) {
                  accountId = uid();
                  dd.accounts.push({ id: accountId, name: `${t.name} Payable`, type: 'liability', subtype: 'Sales Taxes' });
                } else {
                  const acc = dd.accounts.find((a) => a.id === accountId)!;
                  acc.name = `${t.name} Payable`;
                }
                const final = { ...t, accountId };
                const i = dd.taxes.findIndex((x) => x.id === t.id);
                if (i >= 0) dd.taxes[i] = final;
                else dd.taxes.push(final);
              });
              toast('Sales tax saved');
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Tax name *">
          <input value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} placeholder="e.g. State Sales Tax" />
        </Field>
        <Field label="Abbreviation *">
          <input value={t.abbreviation} onChange={(e) => setT({ ...t, abbreviation: e.target.value })} placeholder="e.g. ST" />
        </Field>
        <Field label="Description" className="full">
          <textarea value={t.description || ''} onChange={(e) => setT({ ...t, description: e.target.value })} />
        </Field>
        <Field label="Your tax number">
          <input value={t.taxNumber || ''} onChange={(e) => setT({ ...t, taxNumber: e.target.value })} />
        </Field>
        <Field label="Tax rate (%) *" hint="A number only, without a percent sign">
          <input type="number" step="0.0001" min="0" max="100" value={t.rate} onChange={(e) => setT({ ...t, rate: Number(e.target.value) })} />
        </Field>
        <label className="check full">
          <input type="checkbox" checked={!!t.showTaxNumber} onChange={(e) => setT({ ...t, showTaxNumber: e.target.checked })} /> Show tax number on invoices
        </label>
        <label className="check full">
          <input type="checkbox" checked={t.recoverable} onChange={(e) => setT({ ...t, recoverable: e.target.checked })} /> This tax is recoverable — you can claim back the tax you pay on purchases, so it's tracked separately instead of added to the expense
        </label>
        <label className="check full">
          <input type="checkbox" checked={!!t.compound} onChange={(e) => setT({ ...t, compound: e.target.checked })} /> This is a compound tax — charged on the price plus the other taxes on the same item
        </label>
      </div>
    </Modal>
  );
}

function DayBoxes({ label, options, value, onChange, fmt }: { label: string; options: number[]; value: number[]; onChange: (v: number[]) => void; fmt: (n: number) => string }) {
  return (
    <div>
      <div className="strong small mb-s">{label}</div>
      <div className="dayboxes">
        {options.map((n) => (
          <label key={n}>
            <input type="checkbox" checked={value.includes(n)} onChange={(e) => onChange(e.target.checked ? [...value, n].sort((a, b) => a - b) : value.filter((x) => x !== n))} />
            {fmt(n)}
          </label>
        ))}
      </div>
    </div>
  );
}

const TERM_OPTIONS = [0, 7, 15, 30, 45, 60, 90];

function InvoiceCustomization() {
  const { d, s, set, save } = useSettingsForm();
  const preview: BizData = { ...d, settings: s };
  const sampleCustomer = d.customers[0]?.id || '';
  const saveBtn = (
    <div className="mt">
      <button className="btn primary" onClick={save}>
        Save all changes
      </button>
    </div>
  );
  return (
    <div className="stack">
      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <div className="card card-pad">
          <h3 className="mb">General settings</h3>
          <div className="form-grid">
            <Field label="Logo" className="full">
              <input type="file" accept="image/*" onChange={async (e) => e.target.files?.[0] && set({ logoDataUrl: await readFileAsDataURL(e.target.files[0]) })} />
            </Field>
            {s.logoDataUrl && (
              <div className="row full" style={{ gap: 12 }}>
                <img src={s.logoDataUrl} alt="Your logo" style={{ maxHeight: 60, maxWidth: 160 }} />
                <button className="btn sm" onClick={() => set({ logoDataUrl: undefined })}>
                  Remove logo
                </button>
              </div>
            )}
            <label className="check full">
              <input type="checkbox" checked={s.displayLogo !== false} onChange={(e) => set({ displayLogo: e.target.checked })} /> Display logo on invoices and estimates
            </label>
            <Field label="Accent color">
              <input type="color" value={s.accentColor} onChange={(e) => set({ accentColor: e.target.value })} style={{ height: 40, padding: 2 }} />
            </Field>
            <Field label="Template">
              <select value={s.template} onChange={(e) => set({ template: e.target.value as BusinessSettings['template'] })}>
                <option value="contemporary">Contemporary</option>
                <option value="modern">Modern</option>
                <option value="classic">Classic</option>
              </select>
            </Field>
            <label className="check full">
              <input type="checkbox" checked={s.showItemDescription} onChange={(e) => set({ showItemDescription: e.target.checked })} /> Show item descriptions
            </label>
          </div>
          {saveBtn}
        </div>
        <div style={{ transform: 'scale(0.85)', transformOrigin: 'top center' }}>
          <DocPreview
            d={preview}
            kind="invoice"
            number={`${s.invoicePrefix}${s.nextInvoiceNumber}`}
            customerId={sampleCustomer}
            date={today()}
            dueLabel="Payment Due"
            dueDate={today()}
            summary={s.invoiceSubheading}
            items={[{ id: 'x', description: 'Sample product or service', qty: 2, price: 150, accountId: '', taxIds: [] }]}
            notes={s.invoiceNotes}
            footer={s.invoiceFooter}
            payments={[]}
          />
        </div>
      </div>

      <div className="card card-pad">
        <h3 className="mb">Invoice settings</h3>
        <div className="form-grid">
          <Field label="Default payment terms" hint="Does not apply to recurring invoices">
            <select value={s.defaultTermsDays} onChange={(e) => set({ defaultTermsDays: Number(e.target.value) })}>
              {[...new Set([...TERM_OPTIONS, s.defaultTermsDays])].sort((a, b) => a - b).map((t) => (
                <option key={t} value={t}>
                  {t === 0 ? 'Due upon receipt' : `Within ${t} days`}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Default title *" hint="You can change this on each invoice">
            <input value={s.invoiceTitle} onChange={(e) => set({ invoiceTitle: e.target.value })} />
          </Field>
          <Field label="Default subheading" hint="Shown below the title. Useful for things like ABN numbers.">
            <input value={s.invoiceSubheading || ''} onChange={(e) => set({ invoiceSubheading: e.target.value })} />
          </Field>
          <Field label="Default footer" hint="Shown at the bottom of each invoice">
            <input value={s.invoiceFooter} onChange={(e) => set({ invoiceFooter: e.target.value })} />
          </Field>
          <Field label="Default notes / terms" className="full" hint="Appears on each invoice. You can override it when you create an invoice.">
            <textarea value={s.invoiceNotes} onChange={(e) => set({ invoiceNotes: e.target.value })} />
          </Field>
        </div>
        {saveBtn}
      </div>

      <div className="card card-pad stack">
        <h3>Reminder settings</h3>
        <p className="muted small" style={{ margin: 0 }}>
          Ledgerwell tracks when each unpaid invoice needs a reminder and lists them on your dashboard and invoice list. Because the app has no mail server, you send each one with a single click from your own email app, using your “Invoice reminder” message template.
        </p>
        <DayBoxes label="Reminders after the due date" options={[0, 3, 7, 14, 30]} value={s.reminderAfter || []} onChange={(reminderAfter) => set({ reminderAfter })} fmt={(n) => (n === 0 ? 'On due date' : `${n} days after`)} />
        <DayBoxes label="Reminders before the due date" options={[14, 7, 3, 1]} value={s.reminderBefore || []} onChange={(reminderBefore) => set({ reminderBefore })} fmt={(n) => `${n} day${n > 1 ? 's' : ''} before`} />
        <div>{saveBtn}</div>
      </div>

      <div className="card card-pad">
        <h3 className="mb">Estimate settings</h3>
        <div className="form-grid">
          <Field label="Default valid until" hint="You can change this on each estimate">
            <select value={s.defaultEstimateDays} onChange={(e) => set({ defaultEstimateDays: Number(e.target.value) })}>
              {[...new Set([7, 14, 30, 45, 60, 90, s.defaultEstimateDays])].sort((a, b) => a - b).map((t) => (
                <option key={t} value={t}>
                  {t} days
                </option>
              ))}
            </select>
          </Field>
          <Field label="Default title *">
            <input value={s.estimateTitle} onChange={(e) => set({ estimateTitle: e.target.value })} />
          </Field>
          <Field label="Default subheading">
            <input value={s.estimateSubheading || ''} onChange={(e) => set({ estimateSubheading: e.target.value })} />
          </Field>
          <Field label="Default footer">
            <input value={s.estimateFooter || ''} onChange={(e) => set({ estimateFooter: e.target.value })} />
          </Field>
          <Field label="Default notes / terms" className="full">
            <textarea value={s.estimateNotes || ''} onChange={(e) => set({ estimateNotes: e.target.value })} placeholder="e.g. The prices in this quote do not include materials." />
          </Field>
        </div>
        {saveBtn}
      </div>
    </div>
  );
}

function MessageTemplates() {
  const d = useBiz();
  const updateSettings = useStore((s) => s.updateSettings);
  const [edit, setEdit] = useState<TemplateKey | null>(null);
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>
        Add your own voice to your invoices and estimates with custom messages. They are used when Ledgerwell opens an email for you.
      </p>
      {TEMPLATE_GROUPS.map((g) => (
        <div key={g.title} className="card">
          <div className="card-head">
            <h3>{g.title}</h3>
          </div>
          <table className="t">
            <thead>
              <tr>
                <th>Type</th>
                <th className="hide-sm">Subject</th>
                <th className="r">Action</th>
              </tr>
            </thead>
            <tbody>
              {g.keys.map((k) => (
                <tr key={k} className="click" onClick={() => setEdit(k)}>
                  <td>
                    <span className="strong">{TEMPLATE_LABEL[k]}</span> {d.settings.templates?.[k] && <Badge tone="brand">Customized</Badge>}
                  </td>
                  <td className="muted hide-sm">{getTemplate(d, k).subject}</td>
                  <td className="r">
                    <button className="btn sm" aria-label={`Edit ${TEMPLATE_LABEL[k]} template`}>
                      ✎ Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {edit && (
        <TemplateForm
          k={edit}
          onClose={() => setEdit(null)}
          onSave={(t) => {
            const templates = { ...(d.settings.templates || {}) };
            if (t) templates[edit] = t;
            else delete templates[edit];
            updateSettings({ templates });
            toast(t ? 'Template saved' : 'Template reset to default');
          }}
        />
      )}
    </div>
  );
}

function TemplateForm({ k, onClose, onSave }: { k: TemplateKey; onClose: () => void; onSave: (t: { subject: string; body: string } | null) => void }) {
  const d = useBiz();
  const [t, setT] = useState(() => ({ ...getTemplate(d, k) }));
  const sample = renderTemplate(d, k, {
    customer: 'Alex Rivera',
    number: `${d.settings.invoicePrefix}1042`,
    total: money(1250),
    amountDue: money(750),
    dueDate: fmtDate(today()),
    paymentAmount: money(500),
    paymentDate: fmtDate(today()),
    payLink: d.settings.paymentsEnabled && d.settings.paymentLink ? d.settings.paymentLink : undefined,
  });
  return (
    <Modal
      title={`${TEMPLATE_LABEL[k]} message`}
      wide
      onClose={onClose}
      footer={
        <>
          <button
            className="btn"
            onClick={() => {
              onSave(null);
              onClose();
            }}
          >
            Reset to default
          </button>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (!t.subject.trim()) return toast('Subject is required');
              onSave(t);
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="grid cols-2">
        <div className="stack">
          <Field label="Subject">
            <input value={t.subject} onChange={(e) => setT({ ...t, subject: e.target.value })} />
          </Field>
          <Field label="Message">
            <textarea rows={12} value={t.body} onChange={(e) => setT({ ...t, body: e.target.value })} />
          </Field>
          <div className="small muted">
            Placeholders (click to insert):
            <div className="row wrap mt-s" style={{ gap: 6 }}>
              {PLACEHOLDERS.map((p) => (
                <button key={p.key} type="button" className="chip" title={p.help} onClick={() => setT({ ...t, body: `${t.body}{${p.key}}` })}>
                  {`{${p.key}}`}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div>
          <div className="strong small mb-s">Preview with sample data</div>
          <div className="card card-pad" style={{ background: 'var(--bg)' }}>
            <div className="strong">{sample.subject}</div>
            <div className="mt-s small" style={{ whiteSpace: 'pre-wrap' }}>
              {sample.body}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function Preferences() {
  const { s, set, save } = useSettingsForm();
  const months = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'long' }));
  return (
    <div className="card card-pad">
      <div className="form-grid">
        <Field label="Business currency">
          <select value={s.currency} onChange={(e) => set({ currency: e.target.value })}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Fiscal year starts in">
          <select value={s.fiscalYearStartMonth} onChange={(e) => set({ fiscalYearStartMonth: Number(e.target.value) })}>
            {months.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Invoice number prefix">
          <input value={s.invoicePrefix} onChange={(e) => set({ invoicePrefix: e.target.value })} />
        </Field>
        <Field label="Next invoice number">
          <input type="number" min="1" value={s.nextInvoiceNumber} onChange={(e) => set({ nextInvoiceNumber: Number(e.target.value) })} />
        </Field>
        <Field label="Estimate number prefix">
          <input value={s.estimatePrefix} onChange={(e) => set({ estimatePrefix: e.target.value })} />
        </Field>
        <Field label="Next estimate number">
          <input type="number" min="1" value={s.nextEstimateNumber} onChange={(e) => set({ nextEstimateNumber: Number(e.target.value) })} />
        </Field>
      </div>
      <div className="mt r">
        <button className="btn primary" onClick={save}>
          Save
        </button>
      </div>
    </div>
  );
}

function Businesses() {
  const { businesses, currentId, switchBusiness, addBusiness, deleteBusiness } = useStore();
  const nav = useNavigate();
  const [name, setName] = useState('');
  return (
    <div className="grid cols-2">
      <div className="card">
        <div className="card-head">
          <h3>Your businesses</h3>
        </div>
        <table className="t">
          <tbody>
            {businesses.map((b) => (
              <tr key={b.id}>
                <td>
                  <div className="strong">{b.settings.name}</div>
                  <div className="muted small">
                    {b.settings.currency} · {b.invoices.length} invoices
                  </div>
                </td>
                <td className="r">
                  {b.id === currentId ? (
                    <Badge tone="brand">Current</Badge>
                  ) : (
                    <button
                      className="btn sm"
                      onClick={() => {
                        switchBusiness(b.id);
                        nav('/');
                      }}
                    >
                      Switch
                    </button>
                  )}{' '}
                  <button
                    className="btn sm danger"
                    onClick={() => {
                      if (confirmAction(`Permanently delete "${b.settings.name}" and all of its data? Download a backup first if unsure.`)) deleteBusiness(b.id);
                    }}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card card-pad stack">
        <h3>Create a business</h3>
        <Field label="Business name">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. My Consulting LLC" />
        </Field>
        <div className="row wrap">
          <button
            className="btn primary"
            onClick={() => {
              if (!name.trim()) return toast('Enter a name');
              addBusiness(name.trim());
              setName('');
              toast('Business created');
              nav('/');
            }}
          >
            Create business
          </button>
          <button
            className="btn"
            onClick={() => {
              addBusiness('', true);
              toast('Demo business created');
              nav('/');
            }}
          >
            Create a demo business
          </button>
        </div>
      </div>
    </div>
  );
}

function DataTab() {
  const d = useBiz();
  const { replaceBusiness, mutate } = useStore();
  return (
    <div className="grid cols-2">
      <div className="card card-pad stack">
        <h3>Backup</h3>
        <p className="muted">Your data is stored privately on this device (browser storage). Download a backup regularly, and use it to move your books to another device such as your phone.</p>
        <button className="btn primary" onClick={() => download(`ledgerwell-${d.settings.name.replace(/\W+/g, '-')}-${today()}.json`, JSON.stringify({ app: 'ledgerwell', version: 1, business: d }, null, 1), 'application/json')}>
          Download backup (JSON)
        </button>
      </div>
      <div className="card card-pad stack">
        <h3>Restore</h3>
        <p className="muted">Restoring a backup of an existing business replaces it; otherwise it is added as a new business.</p>
        <input
          type="file"
          accept="application/json,.json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              const data = JSON.parse(await f.text());
              const b: BizData = data.business ?? data;
              if (!b?.settings || !Array.isArray(b.accounts)) throw new Error('bad file');
              // fill any collections missing from older backups
              const base = emptyBusiness();
              for (const k of Object.keys(base) as (keyof BizData)[]) if ((b as unknown as Record<string, unknown>)[k] === undefined) (b as unknown as Record<string, unknown>)[k] = base[k];
              if (confirmAction(`Restore "${b.settings.name}"?`)) {
                replaceBusiness(b);
                toast('Backup restored');
              }
            } catch {
              toast('That file is not a valid Ledgerwell backup');
            }
            e.target.value = '';
          }}
        />
      </div>
      <div className="card card-pad stack">
        <h3>Start fresh</h3>
        <p className="muted">Erase all transactions, invoices, bills, contacts and payroll for “{d.settings.name}”, keeping settings and the chart of accounts.</p>
        <button
          className="btn danger"
          onClick={() => {
            if (!confirmAction('Erase all activity for this business? This cannot be undone.')) return;
            mutate((dd) => {
              dd.invoices = [];
              dd.estimates = [];
              dd.recurring = [];
              dd.bills = [];
              dd.transactions = [];
              dd.journals = [];
              dd.receipts = [];
              dd.payrollRuns = [];
              dd.reconciliations = [];
              dd.customers = [];
              dd.vendors = [];
              dd.products = [];
              dd.employees = [];
              for (const a of dd.accounts) a.openingBalance = 0;
            });
            toast('Business data erased');
          }}
        >
          Erase activity
        </button>
      </div>
    </div>
  );
}
