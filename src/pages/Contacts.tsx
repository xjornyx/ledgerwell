import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { Contact } from '../lib/types';
import { billInfo, invoiceInfo, invoiceIsPosted } from '../lib/ledger';
import { download, fmtDate, formatAddress, money, parseCSV, round2, toCSV, uid } from '../lib/utils';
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
        {kind === 'vendors' && (
          <label className="check full">
            <input type="checkbox" checked={!!c.contractor} onChange={(e) => setC({ ...c, contractor: e.target.checked })} /> Independent contractor (needs a 1099 form)
          </label>
        )}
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
  const [sp, setSp] = useSearchParams();
  useEffect(() => {
    if (sp.get('new')) {
      setEdit(null);
      setSp({}, { replace: true });
    }
  }, [sp, setSp]);
  const [showArchived, setShowArchived] = useState(false);
  const [sort, setSort] = useState<'name' | 'nameDesc' | 'balance'>('name');
  const [filter, setFilter] = useState<'' | 'balance' | 'overdue' | 'contractor'>('');
  const [importing, setImporting] = useState(false);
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

  const list = d[kind]
    .filter(
      (c) =>
        (showArchived || !c.archived) &&
        (!filter || (filter === 'balance' ? (balances.get(c.id)?.due || 0) > 0 : filter === 'overdue' ? (balances.get(c.id)?.overdue || 0) > 0 : !!c.contractor)) &&
        (c.name + ' ' + (c.email || '') + ' ' + (c.contactName || '') + ' ' + (c.phone || '')).toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) => (sort === 'balance' ? (balances.get(b.id)?.due || 0) - (balances.get(a.id)?.due || 0) : a.name.localeCompare(b.name) * (sort === 'nameDesc' ? -1 : 1)));
  const exportCsv = () =>
    download(
      `${kind}.csv`,
      toCSV([
        ['Name', 'Contact', 'Email', 'Phone', 'Website', 'Address 1', 'Address 2', 'City', 'State', 'Postal code', 'Country', 'Account number', 'Notes'],
        ...d[kind].map((c) => [c.name, c.contactName || '', c.email || '', c.phone || '', c.website || '', c.address?.line1 || '', c.address?.line2 || '', c.address?.city || '', c.address?.region || '', c.address?.postal || '', c.address?.country || '', c.accountNumber || '', c.notes || '']),
      ]),
      'text/csv',
    );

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
            <Menu
              label="Import or export ▾"
              items={[
                { label: `Import ${label.toLowerCase()} from CSV`, onClick: () => setImporting(true) },
                { label: `Export ${label.toLowerCase()} to CSV`, onClick: exportCsv },
              ]}
            />
            <button className="btn primary" onClick={() => setEdit(null)}>
              Add a {kind === 'customers' ? 'customer' : 'vendor'}
            </button>
          </>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder={`Search ${label.toLowerCase()}`} />
        <select aria-label="Sort" style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="name">Sort: Name A–Z</option>
          <option value="nameDesc">Sort: Name Z–A</option>
          <option value="balance">Sort: Highest balance</option>
        </select>
        <select aria-label="Filter" style={{ width: 'auto' }} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
          <option value="">Filter: All</option>
          <option value="balance">With a balance</option>
          <option value="overdue">Overdue</option>
          {kind === 'vendors' && <option value="contractor">Contractors (1099)</option>}
        </select>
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
                        {c.archived && <Badge>Archived</Badge>} {c.contractor && <Badge tone="info">1099 contractor</Badge>}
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
      {importing && <ContactImport kind={kind} onClose={() => setImporting(false)} />}
    </div>
  );
}

function ContactImport({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const d = useBiz();
  const mutate = useStore((s) => s.mutate);
  const [rows, setRows] = useState<string[][]>([]);
  const head = (rows[0] || []).map((h) => h.toLowerCase().trim());
  const col = (...keys: string[]) => head.findIndex((h) => keys.some((k) => h === k || h.includes(k)));
  const idx = {
    name: col('customer name', 'vendor name', 'company', 'name'),
    contact: col('contact', 'first name'),
    email: col('email'),
    phone: col('phone', 'mobile'),
    website: col('website'),
    line1: col('address 1', 'address line 1', 'address1', 'street', 'address'),
    line2: col('address 2', 'address line 2', 'address2'),
    city: col('city'),
    region: col('state', 'province', 'region'),
    postal: col('postal', 'zip'),
    country: col('country'),
    acct: col('account number'),
  };
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] || '').trim() : '');
  const data = rows.slice(1).filter((r) => get(r, idx.name));
  const existing = new Set(d[kind].map((c) => c.name.toLowerCase()));
  const fresh = data.filter((r) => !existing.has(get(r, idx.name).toLowerCase()));
  return (
    <Modal
      title={`Import ${kind} from CSV`}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!fresh.length}
            onClick={() => {
              mutate((dd) => {
                for (const r of fresh)
                  dd[kind].push({
                    id: uid(),
                    name: get(r, idx.name),
                    contactName: get(r, idx.contact) || undefined,
                    email: get(r, idx.email) || undefined,
                    phone: get(r, idx.phone) || undefined,
                    website: get(r, idx.website) || undefined,
                    accountNumber: get(r, idx.acct) || undefined,
                    address: { line1: get(r, idx.line1), line2: get(r, idx.line2), city: get(r, idx.city), region: get(r, idx.region), postal: get(r, idx.postal), country: get(r, idx.country) },
                  });
              });
              toast(`Imported ${fresh.length} ${kind}`);
              onClose();
            }}
          >
            Import {fresh.length}
          </button>
        </>
      }
    >
      <p className="muted">Use a CSV with a header row. Columns named like Name, Email, Phone, Address, City, State, Postal code and Country are detected automatically — for example a customer list exported from another accounting app.</p>
      <input type="file" accept=".csv,text/csv" onChange={async (e) => e.target.files?.[0] && setRows(parseCSV(await e.target.files[0].text()))} />
      {rows.length > 0 && (
        <div className="mt">
          {idx.name < 0 ? (
            <div className="alert warn">Couldn't find a “Name” column in this file.</div>
          ) : (
            <div className="alert ok">
              Found {data.length} rows · {fresh.length} new · {data.length - fresh.length} already exist (skipped).
            </div>
          )}
          <div className="table-wrap mt">
            <table className="t">
              <tbody>
                {fresh.slice(0, 6).map((r, k) => (
                  <tr key={k}>
                    <td>{get(r, idx.name)}</td>
                    <td>{get(r, idx.email)}</td>
                    <td>{get(r, idx.phone)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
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
