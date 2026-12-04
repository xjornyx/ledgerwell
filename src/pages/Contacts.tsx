import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { Contact } from '../lib/types';
import { billInfo, invoiceInfo, invoiceIsPosted } from '../lib/ledger';
import { fmtDate, formatAddress, money, round2, uid } from '../lib/utils';
import { AddressFields, Badge, Empty, Field, Menu, Modal, PageHeader, SearchInput, confirmAction, statusTone, toast } from '../components/ui';

type Kind = 'customers' | 'vendors';

export function ContactForm({ kind, initial, onClose, onSaved }: { kind: Kind; initial?: Contact; onClose: () => void; onSaved?: (c: Contact) => void }) {
  const upsert = useStore((s) => s.upsert);
  const [c, setC] = useState<Contact>(initial ?? { id: uid(), name: '' });
  const set = (k: keyof Contact) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setC({ ...c, [k]: e.target.value });
  const label = kind === 'customers' ? 'customer' : 'vendor';
  const save = () => {
    if (!c.name.trim()) return toast(`Please enter a ${label} name`);
    upsert(kind, c);
    toast(`${label[0].toUpperCase() + label.slice(1)} saved`);
    onSaved?.(c);
    onClose();
  };
  return (
    <Modal
      title={initial ? `Edit ${label}` : `Add a ${label}`}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={`${label[0].toUpperCase() + label.slice(1)} name *`} className="full">
          <input autoFocus value={c.name} onChange={set('name')} placeholder="Business or person" />
        </Field>
        <Field label="Primary contact">
          <input value={c.contactName || ''} onChange={set('contactName')} />
        </Field>
        <Field label="Email">
          <input type="email" value={c.email || ''} onChange={set('email')} />
        </Field>
        <Field label="Phone">
          <input type="tel" value={c.phone || ''} onChange={set('phone')} />
        </Field>
        <Field label="Website">
          <input value={c.website || ''} onChange={set('website')} />
        </Field>
        <Field label="Account number">
          <input value={c.accountNumber || ''} onChange={set('accountNumber')} />
        </Field>
        <AddressFields value={c.address} onChange={(address) => setC({ ...c, address })} />
        <Field label="Notes" className="full">
          <textarea value={c.notes || ''} onChange={set('notes')} />
        </Field>
      </div>
    </Modal>
  );
}

export function ContactsPage({ kind }: { kind: Kind }) {
  const d = useBiz();
  const remove = useStore((s) => s.remove);
  const upsert = useStore((s) => s.upsert);
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Contact | null | undefined>(undefined);
  const [showArchived, setShowArchived] = useState(false);
  const label = kind === 'customers' ? 'Customers' : 'Vendors';
  const base = kind === 'customers' ? '/sales/customers' : '/purchases/vendors';

  const balances = useMemo(() => {
    const m = new Map<string, { due: number; overdue: number }>();
    if (kind === 'customers')
      for (const i of d.invoices) {
        if (!invoiceIsPosted(i)) continue;
        const info = invoiceInfo(i, d.taxes);
        const r = m.get(i.customerId) || { due: 0, overdue: 0 };
        r.due += info.due;
        if (info.status === 'Overdue') r.overdue += info.due;
        m.set(i.customerId, r);
      }
    else
      for (const b of d.bills) {
        const info = billInfo(b, d.taxes);
        const r = m.get(b.vendorId) || { due: 0, overdue: 0 };
        r.due += info.due;
        if (info.status === 'Overdue') r.overdue += info.due;
        m.set(b.vendorId, r);
      }
    return m;
  }, [d, kind]);

  const list = d[kind].filter((c) => (showArchived || !c.archived) && (c.name + ' ' + (c.email || '') + ' ' + (c.contactName || '')).toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader
        title={label}
        actions={
          <>
            {kind === 'customers' && (
              <button className="btn" onClick={() => nav('/sales/statements')}>
                Customer statements
              </button>
            )}
            <button className="btn primary" onClick={() => setEdit(null)}>
              Add a {kind === 'customers' ? 'customer' : 'vendor'}
            </button>
          </>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder={`Search ${label.toLowerCase()}`} />
        <label className="check">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived
        </label>
      </div>
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="👥" title={`No ${label.toLowerCase()} yet`} action={<button className="btn primary" onClick={() => setEdit(null)}>Add one</button>} />
        ) : (
          <div className="table-wrap">
            <table className="t responsive">
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="hide-sm">Email</th>
                  <th className="hide-sm">Phone</th>
                  <th className="r">{kind === 'customers' ? 'Balance | Overdue' : 'Owing | Overdue'}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((c) => {
                  const b = balances.get(c.id);
                  return (
                    <tr key={c.id} className="click" onClick={() => nav(`${base}/${c.id}`)}>
                      <td>
                        <div className="strong">{c.name}</div>
                        {c.contactName && <div className="muted small">{c.contactName}</div>}
                        {c.archived && <Badge>Archived</Badge>}
                      </td>
                      <td className="hide-sm">{c.email}</td>
                      <td className="hide-sm">{c.phone}</td>
                      <td className="r nowrap">
                        {money(round2(b?.due || 0))}
                        {b && b.overdue > 0 && <div className="neg small">{money(round2(b.overdue))} overdue</div>}
                      </td>
                      <td className="r">
                        <Menu
                          items={[
                            { label: 'Edit', onClick: () => setEdit(c) },
                            kind === 'customers' && { label: 'Create invoice', onClick: () => nav(`/sales/invoices/new?customer=${c.id}`) },
                            kind === 'customers' && { label: 'Create estimate', onClick: () => nav(`/sales/estimates/new?customer=${c.id}`) },
                            kind === 'vendors' && { label: 'Create bill', onClick: () => nav(`/purchases/bills/new?vendor=${c.id}`) },
                            { label: c.archived ? 'Restore' : 'Archive', onClick: () => upsert(kind, { ...c, archived: !c.archived }) },
                            {
                              label: 'Delete',
                              danger: true,
                              onClick: () => {
                                const used = kind === 'customers' ? d.invoices.some((i) => i.customerId === c.id) || d.estimates.some((e) => e.customerId === c.id) : d.bills.some((b) => b.vendorId === c.id);
                                if (used) return toast('This contact has documents. Archive it instead.');
                                if (confirmAction(`Delete ${c.name}?`)) remove(kind, c.id);
                              },
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {edit !== undefined && <ContactForm kind={kind} initial={edit ?? undefined} onClose={() => setEdit(undefined)} />}
    </div>
  );
}

export function ContactDetail({ kind }: { kind: Kind }) {
  const { id } = useParams();
  const d = useBiz();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const c = d[kind].find((x) => x.id === id);
  if (!c) return <Empty title="Not found" action={<Link to={kind === 'customers' ? '/sales/customers' : '/purchases/vendors'}>Back</Link>} />;
  const docs =
    kind === 'customers'
      ? d.invoices
          .filter((i) => i.customerId === c.id)
          .map((i) => {
            const info = invoiceInfo(i, d.taxes);
            return { id: i.id, link: `/sales/invoices/${i.id}`, number: i.number, date: i.date, due: i.dueDate, total: info.totals.total, balance: info.due, status: info.status };
          })
      : d.bills
          .filter((b) => b.vendorId === c.id)
          .map((b) => {
            const info = billInfo(b, d.taxes);
            return { id: b.id, link: `/purchases/bills/${b.id}`, number: b.number, date: b.date, due: b.dueDate, total: info.totals.total, balance: info.due, status: info.status };
          });
  docs.sort((a, b) => (a.date < b.date ? 1 : -1));
  const outstanding = round2(docs.filter((x) => x.status !== 'Void' && x.status !== 'Draft').reduce((s, x) => s + x.balance, 0));
  const overdue = round2(docs.filter((x) => x.status === 'Overdue').reduce((s, x) => s + x.balance, 0));
  const paidTotal = round2(docs.filter((x) => x.status !== 'Void' && x.status !== 'Draft').reduce((s, x) => s + x.total - x.balance, 0));
  return (
    <div>
      <PageHeader
        title={c.name}
        sub={<Link to={kind === 'customers' ? '/sales/customers' : '/purchases/vendors'}>← All {kind}</Link>}
        actions={
          <>
            <button className="btn" onClick={() => setEdit(true)}>
              Edit
            </button>
            {kind === 'customers' ? (
              <>
                <button className="btn" onClick={() => nav(`/sales/statements?customer=${c.id}`)}>
                  Statement
                </button>
                <button className="btn primary" onClick={() => nav(`/sales/invoices/new?customer=${c.id}`)}>
                  Create invoice
                </button>
              </>
            ) : (
              <button className="btn primary" onClick={() => nav(`/purchases/bills/new?vendor=${c.id}`)}>
                Create bill
              </button>
            )}
          </>
        }
      />
      <div className="grid cols-3 mb">
        <div className="card stat">
          <div className="label">Outstanding</div>
          <div className="value">{money(outstanding)}</div>
        </div>
        <div className="card stat">
          <div className="label">Overdue</div>
          <div className={`value ${overdue > 0 ? 'neg' : ''}`}>{money(overdue)}</div>
        </div>
        <div className="card stat">
          <div className="label">Paid to date</div>
          <div className="value">{money(paidTotal)}</div>
        </div>
      </div>
      <div className="grid cols-3">
        <div className="card card-pad">
          <h3>Contact</h3>
          <div className="mt-s stack" style={{ lineHeight: 1.6 }}>
            <div>
              {c.contactName && <div>{c.contactName}</div>}
              {c.email && <div><a href={`mailto:${c.email}`}>{c.email}</a></div>}
              {c.phone && <div><a href={`tel:${c.phone}`}>{c.phone}</a></div>}
              {c.website && <div>{c.website}</div>}
              {formatAddress(c.address).map((l) => <div key={l}>{l}</div>)}
              {c.accountNumber && <div className="muted">Account #{c.accountNumber}</div>}
              {c.notes && <div className="muted mt-s">{c.notes}</div>}
            </div>
          </div>
        </div>
        <div className="card" style={{ gridColumn: 'span 2' }}>
          <div className="card-head">
            <h3>{kind === 'customers' ? 'Invoices' : 'Bills'}</h3>
          </div>
          {docs.length === 0 ? (
            <Empty title="Nothing here yet" />
          ) : (
            <div className="table-wrap">
              <table className="t responsive">
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>Number</th>
                    <th className="hide-sm">Date</th>
                    <th className="r">Amount due</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((x) => (
                    <tr key={x.id} className="click" onClick={() => nav(x.link)}>
                      <td>
                        <Badge tone={statusTone(x.status)}>{x.status}</Badge>
                      </td>
                      <td>{x.number}</td>
                      <td className="hide-sm">{fmtDate(x.date)}</td>
                      <td className="r">{money(x.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {edit && <ContactForm kind={kind} initial={c} onClose={() => setEdit(false)} />}
    </div>
  );
}
