import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { BizData, BusinessSettings, SalesTax } from '../lib/types';
import { emptyBusiness } from '../lib/seed';
import { download, readFileAsDataURL, today, uid } from '../lib/utils';
import { AddressFields, Badge, Field, Menu, Modal, PageHeader, Tabs, confirmAction, toast } from '../components/ui';
import { DocPreview } from '../components/DocPreview';

type Tab = 'business' | 'taxes' | 'invoices' | 'preferences' | 'data' | 'businesses';

const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD', 'MXN', 'BRL', 'COP', 'CLP', 'ARS', 'PEN', 'INR', 'JPY', 'CNY', 'ZAR', 'NGN', 'KES', 'CHF', 'SEK'];

export function Settings() {
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'business';
  return (
    <div>
      <PageHeader title="Settings" />
      <Tabs
        value={tab}
        onChange={(t) => setSp({ tab: t })}
        tabs={[
          { value: 'business', label: 'Business profile' },
          { value: 'taxes', label: 'Sales taxes' },
          { value: 'invoices', label: 'Invoice customization' },
          { value: 'preferences', label: 'Preferences' },
          { value: 'businesses', label: 'Businesses' },
          { value: 'data', label: 'Backup & data' },
        ]}
      />
      {tab === 'business' && <BusinessProfile />}
      {tab === 'taxes' && <Taxes />}
      {tab === 'invoices' && <InvoiceCustomization />}
      {tab === 'preferences' && <Preferences />}
      {tab === 'businesses' && <Businesses />}
      {tab === 'data' && <DataTab />}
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
                <div className="muted small">{t.taxNumber ? `Tax number ${t.taxNumber}` : 'No tax number'} · {t.recoverable ? 'Recoverable' : 'Not recoverable'}</div>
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
      title={initial ? 'Edit sales tax' : 'Add a sales tax'}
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
        <Field label="Rate (%)">
          <input type="number" step="0.001" value={t.rate} onChange={(e) => setT({ ...t, rate: Number(e.target.value) })} />
        </Field>
        <Field label="Tax number">
          <input value={t.taxNumber || ''} onChange={(e) => setT({ ...t, taxNumber: e.target.value })} />
        </Field>
        <label className="check full">
          <input type="checkbox" checked={t.recoverable} onChange={(e) => setT({ ...t, recoverable: e.target.checked })} /> This tax is recoverable (you can claim tax paid on purchases)
        </label>
      </div>
    </Modal>
  );
}

function InvoiceCustomization() {
  const { d, s, set, save } = useSettingsForm();
  const preview: BizData = { ...d, settings: s };
  const sampleCustomer = d.customers[0]?.id || '';
  return (
    <div className="grid cols-2">
      <div className="card card-pad">
        <div className="form-grid">
          <Field label="Template" className="full">
            <select value={s.template} onChange={(e) => set({ template: e.target.value as BusinessSettings['template'] })}>
              <option value="contemporary">Contemporary</option>
              <option value="classic">Classic</option>
              <option value="modern">Modern (serif)</option>
            </select>
          </Field>
          <Field label="Accent color">
            <input type="color" value={s.accentColor} onChange={(e) => set({ accentColor: e.target.value })} style={{ height: 40, padding: 2 }} />
          </Field>
          <Field label="Logo">
            <input type="file" accept="image/*" onChange={async (e) => e.target.files?.[0] && set({ logoDataUrl: await readFileAsDataURL(e.target.files[0]) })} />
          </Field>
          {s.logoDataUrl && (
            <button className="btn sm" onClick={() => set({ logoDataUrl: undefined })}>
              Remove logo
            </button>
          )}
          <Field label="Default invoice title">
            <input value={s.invoiceTitle} onChange={(e) => set({ invoiceTitle: e.target.value })} />
          </Field>
          <Field label="Default estimate title">
            <input value={s.estimateTitle} onChange={(e) => set({ estimateTitle: e.target.value })} />
          </Field>
          <Field label="Default payment terms (days)">
            <input type="number" min="0" value={s.defaultTermsDays} onChange={(e) => set({ defaultTermsDays: Number(e.target.value) })} />
          </Field>
          <Field label="Estimates valid for (days)">
            <input type="number" min="0" value={s.defaultEstimateDays} onChange={(e) => set({ defaultEstimateDays: Number(e.target.value) })} />
          </Field>
          <Field label="Default notes / terms" className="full">
            <textarea value={s.invoiceNotes} onChange={(e) => set({ invoiceNotes: e.target.value })} />
          </Field>
          <Field label="Default footer" className="full">
            <input value={s.invoiceFooter} onChange={(e) => set({ invoiceFooter: e.target.value })} />
          </Field>
          <label className="check full">
            <input type="checkbox" checked={s.showItemDescription} onChange={(e) => set({ showItemDescription: e.target.checked })} /> Show item descriptions on invoices
          </label>
        </div>
        <div className="mt r">
          <button className="btn primary" onClick={save}>
            Save
          </button>
        </div>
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
          items={[{ id: 'x', description: 'Sample product or service', qty: 2, price: 150, accountId: '', taxIds: [] }]}
          notes={s.invoiceNotes}
          footer={s.invoiceFooter}
          payments={[]}
        />
      </div>
    </div>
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
