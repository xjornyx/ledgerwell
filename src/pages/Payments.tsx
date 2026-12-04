import { useState } from 'react';
import { useBiz, useStore } from '../lib/store';
import type { BusinessSettings, Checkout } from '../lib/types';
import { PAYMENT_METHODS, fillPaymentLink } from '../lib/payments';
import { calcTotals, money, round2, today, uid } from '../lib/utils';
import { AccountSelect, Badge, Empty, Field, Menu, Modal, PageHeader, PaymentAccountSelect, confirmAction, toast } from '../components/ui';

export function PaymentsSetup() {
  const d = useBiz();
  const updateSettings = useStore((s) => s.updateSettings);
  const [s, setS] = useState<BusinessSettings>(structuredClone(d.settings));
  const set = (p: Partial<BusinessSettings>) => setS((x) => ({ ...x, ...p }));
  const methods = s.acceptedMethods || [];
  const example = fillPaymentLink(s.paymentLink, 123.45, 'INV-100');
  return (
    <div>
      <PageHeader title="Payments setup" sub="Let customers pay your invoices online with a “Pay now” button, and print your payment instructions on every invoice." />
      <div className="grid cols-2">
        <div className="card card-pad stack">
          <label className="row between">
            <span>
              <strong>Accept online payments on invoices</strong>
              <div className="muted small">Adds a “Pay now” button to invoices, emails and reminders.</div>
            </span>
            <input type="checkbox" className="switch" role="switch" checked={!!s.paymentsEnabled} onChange={(e) => set({ paymentsEnabled: e.target.checked })} />
          </label>
          <Field
            label="Your payment link"
            hint={
              <>
                Create a payment link in your Stripe, Square or PayPal account and paste it here. Use <code>{'{amount}'}</code> and <code>{'{invoice}'}</code> where the link accepts them, e.g. <code>https://paypal.me/yourname/{'{amount}'}</code>.
              </>
            }
          >
            <input type="url" value={s.paymentLink || ''} onChange={(e) => set({ paymentLink: e.target.value })} placeholder="https://buy.stripe.com/… or https://paypal.me/yourname/{amount}" />
          </Field>
          {example && (
            <div className="small">
              Example for invoice INV-100 of $123.45:{' '}
              <a href={example} target="_blank" rel="noreferrer">
                {example}
              </a>
            </div>
          )}
          <Field label="Payment methods you accept">
            <div className="row wrap">
              {PAYMENT_METHODS.map((m) => (
                <label key={m} className="check">
                  <input type="checkbox" checked={methods.includes(m)} onChange={(e) => set({ acceptedMethods: e.target.checked ? [...methods, m] : methods.filter((x) => x !== m) })} />
                  {m}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Payment instructions printed on invoices" hint="e.g. bank details for transfers, Zelle email, who to make checks payable to.">
            <textarea rows={4} value={s.paymentInstructions || ''} onChange={(e) => set({ paymentInstructions: e.target.value })} />
          </Field>
          <div className="r">
            <button
              className="btn primary"
              onClick={() => {
                if (s.paymentsEnabled && s.paymentLink && !/^https?:\/\//.test(s.paymentLink)) return toast('The payment link must start with https://');
                updateSettings(s);
                toast('Payment settings saved');
              }}
            >
              Save
            </button>
          </div>
        </div>
        <div className="card card-pad stack">
          <h3>How it works</h3>
          <ol style={{ paddingLeft: 18, lineHeight: 1.7, margin: 0 }}>
            <li>Open an account with a payment provider (Stripe, Square or PayPal). They charge their own processing fees.</li>
            <li>Create a payment link there and paste it on the left.</li>
            <li>Every invoice now shows a <strong>Pay now</strong> button and your instructions.</li>
            <li>When the money arrives, open the invoice and choose <strong>Record a payment</strong>. Ledgerwell posts it to your books.</li>
          </ol>
          <div className="alert warn small">Ledgerwell never sees or stores card numbers. Payments are processed entirely by your provider.</div>
        </div>
      </div>
    </div>
  );
}

export function Checkouts() {
  const d = useBiz();
  const { upsert, remove } = useStore();
  const [edit, setEdit] = useState<Checkout | null | undefined>(undefined);
  const [view, setView] = useState<Checkout | null>(null);
  const [sale, setSale] = useState<Checkout | null>(null);
  return (
    <div>
      <PageHeader
        title="Checkouts"
        sub="Simple payment pages for things you sell often. Share the link on your website or social media, then record each sale."
        actions={
          <button className="btn primary" onClick={() => setEdit(null)}>
            Create a checkout
          </button>
        }
      />
      <div className="card">
        {d.checkouts.length === 0 ? (
          <Empty icon="🛒" title="Accept payments directly from your website" action={<button className="btn primary" onClick={() => setEdit(null)}>Create a checkout</button>} />
        ) : (
          <table className="t responsive">
            <thead>
              <tr>
                <th>Checkout</th>
                <th className="hide-sm">Status</th>
                <th className="r">Price</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.checkouts.map((c) => (
                <tr key={c.id} className="click" onClick={() => setView(c)}>
                  <td>
                    <div className="strong">{c.name}</div>
                    <div className="muted small">{c.description}</div>
                  </td>
                  <td className="hide-sm">{c.active ? <Badge tone="ok">Active</Badge> : <Badge>Off</Badge>}</td>
                  <td className="r strong">{money(calcTotals([{ id: 'x', description: '', qty: 1, price: c.price, accountId: '', taxIds: c.taxIds }], d.taxes).total)}</td>
                  <td className="r">
                    <Menu
                      items={[
                        { label: 'Preview page', onClick: () => setView(c) },
                        { label: 'Record a sale', onClick: () => setSale(c) },
                        { label: 'Edit', onClick: () => setEdit(c) },
                        { label: c.active ? 'Turn off' : 'Turn on', onClick: () => upsert('checkouts', { ...c, active: !c.active }) },
                        { label: 'Delete', danger: true, onClick: () => confirmAction('Delete checkout?') && remove('checkouts', c.id) },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {edit !== undefined && <CheckoutForm initial={edit ?? undefined} onClose={() => setEdit(undefined)} />}
      {view && <CheckoutPreview c={view} onClose={() => setView(null)} />}
      {sale && <RecordSale c={sale} onClose={() => setSale(null)} />}
    </div>
  );
}

function CheckoutForm({ initial, onClose }: { initial?: Checkout; onClose: () => void }) {
  const d = useBiz();
  const upsert = useStore((s) => s.upsert);
  const [c, setC] = useState<Checkout>(
    initial ?? { id: uid(), name: '', description: '', price: 0, taxIds: [], incomeAccountId: d.accounts.find((a) => a.type === 'income' && !a.system)?.id, paymentUrl: d.settings.paymentLink, buttonLabel: 'Pay now', active: true, createdAt: today() },
  );
  return (
    <Modal
      title={initial ? 'Edit checkout' : 'Create a checkout'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (!c.name.trim()) return toast('Name is required');
              upsert('checkouts', c);
              toast('Checkout saved');
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Item name *" className="full">
          <input autoFocus value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
        </Field>
        <Field label="Description" className="full">
          <textarea value={c.description || ''} onChange={(e) => setC({ ...c, description: e.target.value })} />
        </Field>
        <Field label="Price">
          <input type="number" step="0.01" value={c.price} onChange={(e) => setC({ ...c, price: Number(e.target.value) })} />
        </Field>
        <Field label="Button label">
          <input value={c.buttonLabel || ''} onChange={(e) => setC({ ...c, buttonLabel: e.target.value })} />
        </Field>
        <Field label="Income account">
          <AccountSelect d={d} value={c.incomeAccountId} onChange={(v) => setC({ ...c, incomeAccountId: v })} types={['income']} />
        </Field>
        <Field label="Sales tax">
          <div className="row wrap">
            {d.taxes.map((t) => (
              <label key={t.id} className="check">
                <input type="checkbox" checked={c.taxIds.includes(t.id)} onChange={(e) => setC({ ...c, taxIds: e.target.checked ? [...c.taxIds, t.id] : c.taxIds.filter((x) => x !== t.id) })} />
                {t.abbreviation}
              </label>
            ))}
            {!d.taxes.length && <span className="muted small">None set up</span>}
          </div>
        </Field>
        <Field label="Payment link for this item" className="full" hint="Stripe/Square/PayPal link. {amount} is replaced with the total.">
          <input type="url" value={c.paymentUrl || ''} onChange={(e) => setC({ ...c, paymentUrl: e.target.value })} placeholder="https://buy.stripe.com/…" />
        </Field>
      </div>
    </Modal>
  );
}

function CheckoutPreview({ c, onClose }: { c: Checkout; onClose: () => void }) {
  const d = useBiz();
  const t = calcTotals([{ id: 'x', description: '', qty: 1, price: c.price, accountId: '', taxIds: c.taxIds }], d.taxes);
  const link = fillPaymentLink(c.paymentUrl, t.total, c.name);
  return (
    <Modal
      title="Checkout preview"
      onClose={onClose}
      footer={
        <>
          {link && (
            <button
              className="btn"
              onClick={() => {
                navigator.clipboard?.writeText(link);
                toast('Payment link copied');
              }}
            >
              Copy payment link
            </button>
          )}
          <button className="btn primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="card card-pad" style={{ textAlign: 'center', borderTop: `6px solid ${d.settings.accentColor}` }}>
        {d.settings.logoDataUrl && <img src={d.settings.logoDataUrl} alt="" style={{ maxHeight: 50 }} />}
        <div className="muted">{d.settings.name}</div>
        <h2 className="mt-s">{c.name}</h2>
        <p className="muted">{c.description}</p>
        <div style={{ fontSize: 30, fontWeight: 800 }}>{money(t.total)}</div>
        {t.taxTotal > 0 && <div className="muted small">includes {money(t.taxTotal)} tax</div>}
        {link ? (
          <a className="btn primary mt" href={link} target="_blank" rel="noreferrer" style={{ background: d.settings.accentColor, borderColor: d.settings.accentColor }}>
            {c.buttonLabel || 'Pay now'}
          </a>
        ) : (
          <div className="alert warn mt small">Add a payment link to this checkout to enable the button.</div>
        )}
      </div>
    </Modal>
  );
}

function RecordSale({ c, onClose }: { c: Checkout; onClose: () => void }) {
  const d = useBiz();
  const upsert = useStore((s) => s.upsert);
  const t = calcTotals([{ id: 'x', description: '', qty: 1, price: c.price, accountId: '', taxIds: c.taxIds }], d.taxes);
  const [qty, setQty] = useState(1);
  const [accountId, setAccountId] = useState(d.accounts.find((a) => a.isPayment && a.type === 'asset')?.id || '');
  const [date, setDate] = useState(today());
  return (
    <Modal
      title={`Record a sale — ${c.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              upsert('transactions', { id: uid(), date, description: `Checkout sale: ${c.name}${qty > 1 ? ` ×${qty}` : ''}`, accountId, amount: round2(t.total * qty), categoryId: c.incomeAccountId, taxIds: c.taxIds, reviewed: true });
              toast('Sale recorded in transactions');
              onClose();
            }}
          >
            Record {money(t.total * qty)}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Date">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Quantity">
          <input type="number" min="1" value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value)))} />
        </Field>
        <Field label="Deposited to" className="full">
          <PaymentAccountSelect d={d} value={accountId} onChange={setAccountId} />
        </Field>
      </div>
    </Modal>
  );
}
