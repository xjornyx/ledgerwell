import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { Bill, Payment } from '../lib/types';
import { billInfo } from '../lib/ledger';
import { addDays, download, fmtDate, lineAmount, money, round2, toCSV, today, uid } from '../lib/utils';
import { Badge, Empty, Field, Menu, PageHeader, SearchInput, TagPicker, Tabs, confirmAction, statusTone, toast } from '../components/ui';
import { LineItemsEditor, TotalsBlock, newLine } from '../components/LineItems';
import { PaymentModal } from '../components/PaymentModal';
import { AttachmentList, AttachmentsField } from '../components/DocExtras';
import { ContactForm } from './Contacts';

export function BillList() {
  const d = useBiz();
  const nav = useNavigate();
  const upsert = useStore((s) => s.upsert);
  const [tab, setTab] = useState<'unpaid' | 'paid' | 'all'>('unpaid');
  const [q, setQ] = useState('');
  const [vendor, setVendor] = useState('');
  const [pay, setPay] = useState<Bill | null>(null);
  const rows = useMemo(() => d.bills.map((b) => ({ b, info: billInfo(b, d.taxes) })).sort((a, b) => (a.b.date < b.b.date ? 1 : -1)), [d]);
  const unpaid = rows.filter((r) => r.info.status !== 'Paid');
  const paid = rows.filter((r) => r.info.status === 'Paid');
  const list = (tab === 'unpaid' ? unpaid : tab === 'paid' ? paid : rows).filter(
    (r) => (!vendor || r.b.vendorId === vendor) && (r.b.number + ' ' + (d.vendors.find((v) => v.id === r.b.vendorId)?.name || '')).toLowerCase().includes(q.toLowerCase()),
  );
  const overdue = round2(unpaid.filter((r) => r.info.status === 'Overdue').reduce((s, r) => s + r.info.due, 0));
  const owing = round2(unpaid.reduce((s, r) => s + r.info.due, 0));
  return (
    <div>
      <PageHeader
        title="Bills"
        actions={
          <>
            <button
              className="btn"
              onClick={() =>
                download(
                  'bills.csv',
                  toCSV([['Number', 'Vendor', 'Date', 'Due', 'Status', 'Total', 'Due amount'], ...list.map((r) => [r.b.number, d.vendors.find((v) => v.id === r.b.vendorId)?.name || '', r.b.date, r.b.dueDate, r.info.status, r.info.totals.total, r.info.due])]),
                  'text/csv',
                )
              }
            >
              Export CSV
            </button>
            <button className="btn primary" onClick={() => nav('/purchases/bills/new')}>
              Create a bill
            </button>
          </>
        }
      />
      <div className="grid cols-3 mb">
        <div className="card stat">
          <div className="label">Total owing</div>
          <div className="value">{money(owing)}</div>
        </div>
        <div className="card stat">
          <div className="label">Overdue</div>
          <div className={`value ${overdue ? 'neg' : ''}`}>{money(overdue)}</div>
        </div>
        <div className="card stat">
          <div className="label">Unpaid bills</div>
          <div className="value">{unpaid.length}</div>
        </div>
      </div>
      <div className="toolbar">
        <Field label="Vendor">
          <select value={vendor} onChange={(e) => setVendor(e.target.value)}>
            <option value="">All vendors</option>
            {d.vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </Field>
        <SearchInput value={q} onChange={setQ} placeholder="Search bills" />
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'unpaid', label: 'Unpaid', count: unpaid.length },
          { value: 'paid', label: 'Paid', count: paid.length },
          { value: 'all', label: 'All', count: rows.length },
        ]}
      />
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="📄" title="No bills" action={<button className="btn primary" onClick={() => nav('/purchases/bills/new')}>Create a bill</button>} />
        ) : (
          <div className="table-wrap">
            <table className="t responsive">
              <thead>
                <tr>
                  <th>Status</th>
                  <th className="hide-sm">Date</th>
                  <th>Number</th>
                  <th>Vendor</th>
                  <th className="hide-sm">Due</th>
                  <th className="r">Amount due</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map(({ b, info }) => (
                  <tr key={b.id} className="click" onClick={() => nav(`/purchases/bills/${b.id}`)}>
                    <td>
                      <Badge tone={statusTone(info.status)}>{info.status}</Badge>
                    </td>
                    <td className="hide-sm">{fmtDate(b.date)}</td>
                    <td>{b.number}</td>
                    <td>{d.vendors.find((v) => v.id === b.vendorId)?.name}</td>
                    <td className="hide-sm">{fmtDate(b.dueDate)}</td>
                    <td className="r strong">{money(info.due)}</td>
                    <td className="r">
                      <Menu
                        items={[
                          { label: 'View', onClick: () => nav(`/purchases/bills/${b.id}`) },
                          { label: 'Edit', onClick: () => nav(`/purchases/bills/${b.id}/edit`) },
                          info.due > 0 && { label: 'Record a payment', onClick: () => setPay(b) },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {pay && (
        <PaymentModal
          d={d}
          title={`Pay bill ${pay.number}`}
          due={billInfo(pay, d.taxes).due}
          onClose={() => setPay(null)}
          onSave={(p) => {
            upsert('bills', { ...pay, payments: [...pay.payments, p] });
            toast('Payment recorded');
          }}
        />
      )}
    </div>
  );
}

export function BillEditor() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const d = useBiz();
  const nav = useNavigate();
  const upsert = useStore((s) => s.upsert);
  const existing = d.bills.find((b) => b.id === id);
  const [showVendor, setShowVendor] = useState(false);
  const [b, setB] = useState<Bill>(() =>
    existing
      ? structuredClone(existing)
      : { id: uid(), number: '', vendorId: sp.get('vendor') || '', date: today(), dueDate: addDays(today(), 30), items: [newLine(d, 'buy')], payments: [], createdAt: today() },
  );
  const set = (p: Partial<Bill>) => setB((x) => ({ ...x, ...p }));
  return (
    <div>
      <PageHeader
        title={existing ? `Edit bill ${b.number}` : 'New bill'}
        actions={
          <>
            <button className="btn" onClick={() => nav(-1)}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                if (!b.vendorId) return toast('Choose a vendor');
                if (!b.items.length || b.items.some((li) => !li.accountId)) return toast('Each item needs an expense category');
                const final = { ...b, number: b.number || `BILL-${d.bills.length + 1}` };
                upsert('bills', final);
                toast('Bill saved');
                nav(`/purchases/bills/${final.id}`);
              }}
            >
              Save
            </button>
          </>
        }
      />
      <div className="card card-pad stack">
        <div className="form-grid">
          <Field label="Vendor *">
            <select value={b.vendorId} onChange={(e) => (e.target.value === '__new' ? setShowVendor(true) : set({ vendorId: e.target.value }))}>
              <option value="">Choose a vendor</option>
              {d.vendors
                .filter((v) => !v.archived || v.id === b.vendorId)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              <option value="__new">+ Add a new vendor</option>
            </select>
          </Field>
          <Field label="Bill #">
            <input value={b.number} onChange={(e) => set({ number: e.target.value })} />
          </Field>
          <Field label="Bill date">
            <input type="date" value={b.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label="Due date">
            <input type="date" value={b.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
          </Field>
          <Field label="P.O./S.O.">
            <input value={b.poNumber || ''} onChange={(e) => set({ poNumber: e.target.value })} />
          </Field>
        </div>
        <div className="hr" />
        <LineItemsEditor d={d} items={b.items} onChange={(items) => set({ items })} mode="buy" paid={round2(b.payments.reduce((x, p) => x + p.amount, 0))} />
        <Field label="Notes">
          <textarea value={b.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <Field label="Tags">
          <TagPicker d={d} value={b.tagIds} onChange={(tagIds) => set({ tagIds })} />
        </Field>
        <div>
          <div className="strong small mb-s">Attachments</div>
          <AttachmentsField value={b.attachments} onChange={(attachments) => set({ attachments })} />
        </div>
      </div>
      {showVendor && <ContactForm kind="vendors" onClose={() => setShowVendor(false)} onSaved={(v) => set({ vendorId: v.id })} />}
    </div>
  );
}

export function BillView() {
  const { id } = useParams();
  const d = useBiz();
  const nav = useNavigate();
  const { upsert, remove } = useStore();
  const [pay, setPay] = useState<Payment | null | undefined>(undefined);
  const b = d.bills.find((x) => x.id === id);
  if (!b) return <Empty title="Bill not found" action={<Link to="/purchases/bills">Back</Link>} />;
  const info = billInfo(b, d.taxes);
  const v = d.vendors.find((x) => x.id === b.vendorId);
  return (
    <div>
      <PageHeader
        title={`Bill ${b.number}`}
        sub={
          <span className="row wrap">
            <Badge tone={statusTone(info.status)}>{info.status}</Badge>
            <Link to={`/purchases/vendors/${b.vendorId}`}>{v?.name}</Link> · due {fmtDate(b.dueDate)} · Amount due <strong>{money(info.due)}</strong>
          </span>
        }
        actions={
          <>
            <button className="btn" onClick={() => nav(`/purchases/bills/${b.id}/edit`)}>
              Edit
            </button>
            {info.due > 0 && (
              <button className="btn primary" onClick={() => setPay(null)}>
                Record a payment
              </button>
            )}
            <Menu
              label="More ▾"
              items={[
                { label: 'Print', onClick: () => window.print() },
                {
                  label: 'Duplicate',
                  onClick: () => {
                    const nid = uid();
                    upsert('bills', { ...structuredClone(b), id: nid, number: b.number + '-copy', payments: [], date: today(), dueDate: addDays(today(), 30), createdAt: today() });
                    nav(`/purchases/bills/${nid}/edit`);
                  },
                },
                {
                  label: 'Delete',
                  danger: true,
                  onClick: () => {
                    if (confirmAction('Delete this bill and its payments?')) {
                      remove('bills', b.id);
                      nav('/purchases/bills');
                    }
                  },
                },
              ]}
            />
          </>
        }
      />
      <div className="card">
        <div className="card-pad">
          <div className="grid cols-4">
            <div>
              <div className="muted small">Vendor</div>
              <strong>{v?.name}</strong>
            </div>
            <div>
              <div className="muted small">Bill date</div>
              {fmtDate(b.date)}
            </div>
            <div>
              <div className="muted small">Due date</div>
              {fmtDate(b.dueDate)}
            </div>
            <div>
              <div className="muted small">P.O./S.O.</div>
              {b.poNumber || '—'}
            </div>
          </div>
        </div>
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Item</th>
                <th>Category</th>
                <th className="r">Qty</th>
                <th className="r">Price</th>
                <th className="r">Amount</th>
              </tr>
            </thead>
            <tbody>
              {b.items.map((li) => (
                <tr key={li.id}>
                  <td>{li.description || d.products.find((p) => p.id === li.productId)?.name}</td>
                  <td>{d.accounts.find((a) => a.id === li.accountId)?.name}</td>
                  <td className="r">{li.qty}</td>
                  <td className="r">{money(li.price)}</td>
                  <td className="r">{money(lineAmount(li))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card-pad row">
          <TotalsBlock d={d} items={b.items} payments={b.payments} />
        </div>
        {b.notes && <div className="card-pad muted">{b.notes}</div>}
        {b.attachments?.length ? (
          <div className="card-pad">
            <AttachmentList files={b.attachments} />
          </div>
        ) : null}
      </div>
      <div className="card mt">
        <div className="card-head">
          <h3>Payments</h3>
        </div>
        {b.payments.length === 0 ? (
          <div className="card-pad muted">No payments recorded.</div>
        ) : (
          <table className="t">
            <tbody>
              {b.payments.map((p) => (
                <tr key={p.id}>
                  <td>{fmtDate(p.date)}</td>
                  <td>{p.method}</td>
                  <td>{d.accounts.find((a) => a.id === p.accountId)?.name}</td>
                  <td className="r">{money(p.amount)}</td>
                  <td className="r">
                    <button className="linkbtn" onClick={() => setPay(p)}>
                      Edit
                    </button>{' '}
                    <button className="linkbtn danger" onClick={() => confirmAction('Remove payment?') && upsert('bills', { ...b, payments: b.payments.filter((x) => x.id !== p.id) })}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {pay !== undefined && (
        <PaymentModal
          d={d}
          title={pay ? 'Edit payment' : `Pay bill ${b.number}`}
          due={pay ? info.due + pay.amount : info.due}
          initial={pay ?? undefined}
          onClose={() => setPay(undefined)}
          onSave={(p) => {
            upsert('bills', { ...b, payments: pay ? b.payments.map((x) => (x.id === p.id ? p : x)) : [...b.payments, p] });
            toast('Payment saved');
          }}
        />
      )}
    </div>
  );
}
