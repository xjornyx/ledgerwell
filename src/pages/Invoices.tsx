import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { BizData, Invoice, Payment } from '../lib/types';
import { invoiceInfo, type InvoiceDisplayStatus } from '../lib/ledger';
import { addDays, daysBetween, download, fmtDate, money, round2, toCSV, today, uid } from '../lib/utils';
import { Badge, Empty, Field, Menu, PageHeader, SearchInput, TagPicker, Tabs, confirmAction, statusTone, toast } from '../components/ui';
import { LineItemsEditor, newLine } from '../components/LineItems';
import { DocPreview } from '../components/DocPreview';
import { PaymentModal } from '../components/PaymentModal';
import { ContactForm } from './Contacts';
import { invoicePayLink } from '../lib/payments';

type Tab = 'unpaid' | 'draft' | 'all';

/** Opens the user's email app with a reminder and records when it was sent. */
export function sendReminder(d: BizData, inv: Invoice, upsert: (k: 'invoices', i: Invoice) => void) {
  const info = invoiceInfo(inv, d.taxes);
  const cust = d.customers.find((c) => c.id === inv.customerId);
  const link = invoicePayLink(d.settings, info.due, inv.number);
  const overdue = info.status === 'Overdue';
  const subject = `Reminder: ${d.settings.invoiceTitle} ${inv.number} ${overdue ? 'is overdue' : 'is due soon'}`;
  const body = `Hi ${cust?.contactName || cust?.name || ''},\n\nThis is a friendly reminder that invoice ${inv.number} for ${money(info.due)} ${overdue ? 'was' : 'is'} due on ${fmtDate(inv.dueDate)}.${link ? `\n\nPay online: ${link}` : ''}${d.settings.paymentInstructions ? `\n\n${d.settings.paymentInstructions}` : ''}\n\nThank you,\n${d.settings.name}`;
  window.location.href = `mailto:${cust?.email || ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  upsert('invoices', { ...inv, lastReminderAt: today() });
  toast('Reminder opened in your email app');
}

export function InvoiceList() {
  const d = useBiz();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>('unpaid');
  const [q, setQ] = useState('');
  const [customer, setCustomer] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sortDue, setSortDue] = useState<'asc' | 'desc' | null>(null);
  const upsertInv = useStore((s) => s.upsert);

  const rows = useMemo(
    () =>
      d.invoices
        .map((i) => ({ i, info: invoiceInfo(i, d.taxes), cust: d.customers.find((c) => c.id === i.customerId)?.name ?? '(deleted)' }))
        .sort((a, b) => (a.i.date < b.i.date ? 1 : a.i.date > b.i.date ? -1 : b.i.number.localeCompare(a.i.number))),
    [d],
  );
  const unpaid = rows.filter((r) => !['Paid', 'Draft', 'Void'].includes(r.info.status));
  const drafts = rows.filter((r) => r.info.status === 'Draft');
  const base = tab === 'unpaid' ? unpaid : tab === 'draft' ? drafts : rows;
  // "1 of 3": position of this invoice among the customer's unpaid invoices (oldest first)
  const unpaidRank = new Map<string, string>();
  const byCust = new Map<string, typeof unpaid>();
  for (const r of unpaid) byCust.set(r.i.customerId, [...(byCust.get(r.i.customerId) || []), r]);
  for (const arr of byCust.values()) {
    if (arr.length < 2) continue;
    const sorted = [...arr].sort((a, b) => (a.i.dueDate < b.i.dueDate ? -1 : 1));
    sorted.forEach((r, k) => unpaidRank.set(r.i.id, `${k + 1} of ${arr.length}`));
  }
  const filtersActive = [customer, status, from, to].filter(Boolean).length;
  const list = base.filter(
    (r) =>
      (!customer || r.i.customerId === customer) &&
      (!status || r.info.status === status) &&
      (!from || r.i.date >= from) &&
      (!to || r.i.date <= to) &&
      (r.i.number + ' ' + r.cust).toLowerCase().includes(q.toLowerCase()),
  );
  if (sortDue) list.sort((a, b) => (a.i.dueDate < b.i.dueDate ? -1 : a.i.dueDate > b.i.dueDate ? 1 : 0) * (sortDue === 'asc' ? 1 : -1));

  const overdue = round2(unpaid.filter((r) => r.info.status === 'Overdue').reduce((s, r) => s + r.info.due, 0));
  const due30 = round2(unpaid.filter((r) => r.info.status !== 'Overdue' && daysBetween(today(), r.i.dueDate) <= 30).reduce((s, r) => s + r.info.due, 0));
  const paidDays = rows
    .filter((r) => r.info.status === 'Paid' && r.i.payments.length)
    .map((r) => daysBetween(r.i.date, r.i.payments[r.i.payments.length - 1].date));
  const avgDays = paidDays.length ? Math.round(paidDays.reduce((a, b) => a + b, 0) / paidDays.length) : 0;
  const totalUnpaid = round2(unpaid.reduce((s, r) => s + r.info.due, 0));

  const exportCsv = () => {
    download(
      'invoices.csv',
      toCSV([
        ['Number', 'Customer', 'Date', 'Due date', 'Status', 'Total', 'Paid', 'Amount due'],
        ...list.map((r) => [r.i.number, r.cust, r.i.date, r.i.dueDate, r.info.status, r.info.totals.total, r.info.paid, r.info.due]),
      ]),
      'text/csv',
    );
  };

  const statuses: InvoiceDisplayStatus[] = ['Draft', 'Unsent', 'Sent', 'Viewed', 'Partial', 'Paid', 'Overdue', 'Void'];

  return (
    <div>
      <PageHeader
        title="Invoices"
        actions={
          <>
            <button className="btn" onClick={exportCsv}>
              Export CSV
            </button>
            <button className="btn primary" onClick={() => nav('/sales/invoices/new')}>
              Create an invoice
            </button>
          </>
        }
      />
      <div className="grid cols-4 mb">
        <div className="card stat">
          <div className="label">Overdue</div>
          <div className={`value ${overdue > 0 ? 'neg' : ''}`}>{money(overdue)}</div>
        </div>
        <div className="card stat">
          <div className="label">Due within next 30 days</div>
          <div className="value">{money(due30)}</div>
        </div>
        <div className="card stat">
          <div className="label">Total unpaid</div>
          <div className="value">{money(totalUnpaid)}</div>
        </div>
        <div className="card stat">
          <div className="label">Average time to get paid</div>
          <div className="value">{avgDays} days</div>
        </div>
      </div>
      <div className="toolbar">
        <Field label="Customer">
          <select value={customer} onChange={(e) => setCustomer(e.target.value)}>
            <option value="">All customers</option>
            {d.customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="From">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <SearchInput value={q} onChange={setQ} placeholder="Search invoice # or customer" />
        <span className="muted small">
          <Badge tone={filtersActive ? 'brand' : undefined}>{filtersActive}</Badge> active filters
          {filtersActive > 0 && (
            <>
              {' · '}
              <button
                className="linkbtn"
                onClick={() => {
                  setCustomer('');
                  setStatus('');
                  setFrom('');
                  setTo('');
                }}
              >
                Clear
              </button>
            </>
          )}
        </span>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'unpaid', label: 'Unpaid', count: unpaid.length },
          { value: 'draft', label: 'Draft', count: drafts.length },
          { value: 'all', label: 'All invoices', count: rows.length },
        ]}
      />
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="🧾" title="No invoices found" action={<button className="btn primary" onClick={() => nav('/sales/invoices/new')}>Create an invoice</button>} />
        ) : (
          <div className="table-wrap">
            <table className="t responsive">
              <thead>
                <tr>
                  <th>Status</th>
                  <th className="hide-sm">
                    <button className="linkbtn" style={{ color: 'inherit', textTransform: 'inherit', letterSpacing: 'inherit', fontSize: 'inherit' }} onClick={() => setSortDue(sortDue === 'asc' ? 'desc' : 'asc')}>
                      Due {sortDue === 'asc' ? '▲' : sortDue === 'desc' ? '▼' : '↕'}
                    </button>
                  </th>
                  <th className="hide-sm">Date</th>
                  <th>Number</th>
                  <th>Customer</th>
                  <th className="hide-sm" title="Position among this customer's unpaid invoices">Unpaid by customer</th>
                  <th className="r">Amount due</th>
                  <th className="r">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.map(({ i, info, cust }) => (
                  <tr key={i.id} className="click" onClick={() => nav(`/sales/invoices/${i.id}`)}>
                    <td>
                      <Badge tone={statusTone(info.status)}>{info.status}</Badge>
                    </td>
                    <td className="hide-sm nowrap">
                      {info.status === 'Overdue' ? <span className="neg">{info.daysOverdue} days ago</span> : info.status === 'Paid' ? '—' : fmtDate(i.dueDate)}
                    </td>
                    <td className="hide-sm nowrap">{fmtDate(i.date)}</td>
                    <td>{i.number}</td>
                    <td>{cust}</td>
                    <td className="hide-sm muted">{unpaidRank.get(i.id) || ''}</td>
                    <td className="r strong nowrap">
                      {money(info.due)}
                      {info.due !== info.totals.total && <div className="muted small">of {money(info.totals.total)}</div>}
                    </td>
                    <td className="r nowrap" onClick={(e) => e.stopPropagation()}>
                      {info.status === 'Draft' ? (
                        <button className="linkbtn" onClick={() => nav(`/sales/invoices/${i.id}`)}>
                          Approve
                        </button>
                      ) : info.status === 'Unsent' ? (
                        <button className="linkbtn" onClick={() => nav(`/sales/invoices/${i.id}`)}>
                          Send
                        </button>
                      ) : info.due > 0 && info.status !== 'Void' ? (
                        <button className="linkbtn" onClick={() => sendReminder(d, i, upsertInv)} title={i.lastReminderAt ? `Last reminder ${fmtDate(i.lastReminderAt)}` : undefined}>
                          Send reminder
                        </button>
                      ) : (
                        <button className="linkbtn" onClick={() => nav(`/sales/invoices/${i.id}`)}>
                          View
                        </button>
                      )}{' '}
                      <InvoiceRowMenu id={i.id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function InvoiceRowMenu({ id }: { id: string }) {
  const nav = useNavigate();
  const d = useBiz();
  const { remove, upsert, mutate } = useStore();
  const [pay, setPay] = useState(false);
  const i = d.invoices.find((x) => x.id === id)!;
  const info = invoiceInfo(i, d.taxes);
  return (
    <>
      <Menu
        items={[
          { label: 'View', onClick: () => nav(`/sales/invoices/${id}`) },
          i.status !== 'void' && { label: 'Edit', onClick: () => nav(`/sales/invoices/${id}/edit`) },
          info.due > 0 && i.status !== 'void' && i.status !== 'draft' && { label: 'Record a payment', onClick: () => setPay(true) },
          { label: 'Duplicate', onClick: () => nav(`/sales/invoices/${duplicateInvoice(i, mutate)}/edit`) },
          { label: 'Print / PDF', onClick: () => nav(`/sales/invoices/${id}?print=1`) },
          {
            label: 'Delete',
            danger: true,
            onClick: () => {
              if (confirmAction(`Delete invoice ${i.number}? This removes its payments too.`)) remove('invoices', id);
            },
          },
        ]}
      />
      {pay && <PaymentModal d={d} title={`Record payment for ${i.number}`} due={info.due} onClose={() => setPay(false)} onSave={(p) => upsert('invoices', { ...i, payments: [...i.payments, p] })} />}
    </>
  );
}

function duplicateInvoice(i: Invoice, mutate: (fn: (d: import('../lib/types').BizData) => void) => void): string {
  const id = uid();
  mutate((d) => {
    const t = today();
    const terms = Math.max(0, daysBetween(i.date, i.dueDate));
    d.invoices.push({
      ...structuredClone(i),
      id,
      number: d.settings.invoicePrefix + d.settings.nextInvoiceNumber++,
      date: t,
      dueDate: addDays(t, terms),
      status: 'draft',
      payments: [],
      sentAt: undefined,
      viewedAt: undefined,
      recurringId: undefined,
      estimateId: undefined,
      items: i.items.map((li) => ({ ...li, id: uid() })),
      createdAt: t,
    });
  });
  return id;
}

export function InvoiceEditor() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const d = useBiz();
  const nav = useNavigate();
  const mutate = useStore((s) => s.mutate);
  const existing = d.invoices.find((x) => x.id === id);
  const [showCustomer, setShowCustomer] = useState(false);
  const [inv, setInv] = useState<Invoice>(() => {
    if (existing) return structuredClone(existing);
    const t = today();
    return {
      id: uid(),
      number: d.settings.invoicePrefix + d.settings.nextInvoiceNumber,
      customerId: sp.get('customer') || '',
      date: t,
      dueDate: addDays(t, d.settings.defaultTermsDays),
      items: [newLine(d, 'sell')],
      notes: d.settings.invoiceNotes,
      footer: d.settings.invoiceFooter,
      title: d.settings.invoiceTitle,
      status: 'draft',
      payments: [],
      createdAt: t,
    };
  });
  const set = (patch: Partial<Invoice>) => setInv((x) => ({ ...x, ...patch }));

  const save = (approve: boolean) => {
    if (!inv.customerId) return toast('Choose a customer');
    if (!inv.items.length) return toast('Add at least one item');
    if (inv.items.some((li) => !li.accountId)) return toast('Every item needs an income account');
    if (d.invoices.some((x) => x.number === inv.number && x.id !== inv.id)) return toast('That invoice number is already used');
    const final: Invoice = { ...inv, status: approve && inv.status === 'draft' ? 'unsent' : inv.status };
    mutate((dd) => {
      const i = dd.invoices.findIndex((x) => x.id === final.id);
      if (i >= 0) dd.invoices[i] = final;
      else {
        dd.invoices.push(final);
        // advance numbering if the default number was used
        const n = Number(final.number.replace(dd.settings.invoicePrefix, ''));
        if (Number.isFinite(n) && n >= dd.settings.nextInvoiceNumber) dd.settings.nextInvoiceNumber = n + 1;
      }
    });
    toast(existing ? 'Invoice updated' : approve ? 'Invoice approved' : 'Draft saved');
    nav(`/sales/invoices/${final.id}`);
  };

  const terms = [0, 7, 15, 30, 45, 60, 90];

  return (
    <div>
      <PageHeader
        title={existing ? `Edit invoice ${inv.number}` : 'New invoice'}
        actions={
          <>
            <button className="btn" onClick={() => nav(-1)}>
              Cancel
            </button>
            {inv.status === 'draft' && (
              <button className="btn" onClick={() => save(false)}>
                Save as draft
              </button>
            )}
            <button className="btn primary" onClick={() => save(true)}>
              {inv.status === 'draft' ? 'Save and continue' : 'Save'}
            </button>
          </>
        }
      />
      <div className="card card-pad stack">
        <div className="form-grid">
          <Field label="Invoice title">
            <input value={inv.title || ''} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="Summary (e.g. project name)">
            <input value={inv.summary || ''} onChange={(e) => set({ summary: e.target.value })} />
          </Field>
        </div>
        <div className="hr" />
        <div className="form-grid">
          <Field label="Customer *">
            <div className="row">
              <select
                value={inv.customerId}
                onChange={(e) => {
                  if (e.target.value === '__new') setShowCustomer(true);
                  else set({ customerId: e.target.value });
                }}
              >
                <option value="">Choose a customer</option>
                {d.customers
                  .filter((c) => !c.archived || c.id === inv.customerId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                <option value="__new">+ Add a new customer</option>
              </select>
            </div>
          </Field>
          <Field label="Invoice number">
            <input value={inv.number} onChange={(e) => set({ number: e.target.value })} />
          </Field>
          <Field label="P.O./S.O. number">
            <input value={inv.poNumber || ''} onChange={(e) => set({ poNumber: e.target.value })} />
          </Field>
          <Field label="Invoice date">
            <input type="date" value={inv.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label="Payment due">
            <input type="date" value={inv.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
          </Field>
          <Field label="Terms">
            <select value="" onChange={(e) => e.target.value !== '' && set({ dueDate: addDays(inv.date, Number(e.target.value)) })}>
              <option value="">{`Net ${Math.max(0, daysBetween(inv.date, inv.dueDate))} days`}</option>
              {terms.map((t) => (
                <option key={t} value={t}>
                  {t === 0 ? 'Due on receipt' : `Within ${t} days`}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="hr" />
        <LineItemsEditor d={d} items={inv.items} onChange={(items) => set({ items })} mode="sell" discount={inv.discount} onDiscount={(discount) => set({ discount })} />
        <div className="hr" />
        <div className="form-grid">
          <Field label="Notes / Terms" className="full">
            <textarea value={inv.notes || ''} onChange={(e) => set({ notes: e.target.value })} placeholder="Enter notes or terms of service visible to your customer" />
          </Field>
          <Field label="Footer" className="full">
            <input value={inv.footer || ''} onChange={(e) => set({ footer: e.target.value })} />
          </Field>
          <Field label="Tags (not shown to customer)" className="full">
            <TagPicker d={d} value={inv.tagIds} onChange={(tagIds) => set({ tagIds })} />
          </Field>
        </div>
      </div>
      {showCustomer && <ContactForm kind="customers" onClose={() => setShowCustomer(false)} onSaved={(c) => set({ customerId: c.id })} />}
    </div>
  );
}

export function InvoiceView() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const d = useBiz();
  const nav = useNavigate();
  const { upsert, remove, mutate } = useStore();
  const [pay, setPay] = useState<Payment | null | undefined>(undefined);
  const inv = d.invoices.find((x) => x.id === id);
  const wantPrint = !!sp.get('print');
  useEffect(() => {
    if (wantPrint) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [wantPrint]);
  if (!inv) return <Empty title="Invoice not found" action={<Link to="/sales/invoices">Back to invoices</Link>} />;
  const info = invoiceInfo(inv, d.taxes);
  const cust = d.customers.find((c) => c.id === inv.customerId);

  const send = () => {
    const subject = `${d.settings.invoiceTitle} ${inv.number} from ${d.settings.name}`;
    const link = invoicePayLink(d.settings, info.due, inv.number);
    const body = `Hi ${cust?.contactName || cust?.name || ''},\n\nHere is ${d.settings.invoiceTitle.toLowerCase()} ${inv.number} for ${money(info.totals.total)}, due ${fmtDate(inv.dueDate)}.\nAmount due: ${money(info.due)}\n${link ? `\nPay online: ${link}\n` : ''}${d.settings.paymentInstructions ? `\n${d.settings.paymentInstructions}\n` : ''}\n${inv.notes || ''}\n\nThank you,\n${d.settings.name}`;
    window.location.href = `mailto:${cust?.email || ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    upsert('invoices', { ...inv, status: inv.status === 'draft' || inv.status === 'unsent' ? 'sent' : inv.status, sentAt: inv.sentAt || today() });
    toast('Invoice marked as sent');
  };
  const remind = () => sendReminder(d, inv, upsert);

  const step = (n: number, title: string, body: React.ReactNode, done: boolean) => (
    <div className="card card-pad row between wrap" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 14 }}>
        <div className="brand-mark" style={{ background: done ? 'var(--ok)' : undefined }}>{done ? '✓' : n}</div>
        <div>
          <h3>{title}</h3>
          <div className="muted small">{body}</div>
        </div>
      </div>
    </div>
  );

  return (
    <div>
      <PageHeader
        title={`Invoice ${inv.number}`}
        sub={
          <span className="row wrap">
            <Badge tone={statusTone(info.status)}>{info.status}</Badge>
            <span>
              Customer: <Link to={`/sales/customers/${inv.customerId}`}>{cust?.name ?? '(deleted)'}</Link>
            </span>
            <span>· Amount due: <strong>{money(info.due)}</strong></span>
            <span>· Due {fmtDate(inv.dueDate)}</span>
          </span>
        }
        actions={
          <>
            {inv.status !== 'void' && (
              <button className="btn" onClick={() => nav(`/sales/invoices/${inv.id}/edit`)}>
                Edit
              </button>
            )}
            <button className="btn" onClick={() => window.print()}>
              Print / PDF
            </button>
            <Menu
              label="More ▾"
              items={[
                { label: 'Duplicate', onClick: () => nav(`/sales/invoices/${duplicateInvoice(inv, mutate)}/edit`) },
                inv.status !== 'draft' && inv.status !== 'void' && { label: 'Send reminder', onClick: remind },
                {
                  label: 'Export as CSV',
                  onClick: () =>
                    download(`${inv.number}.csv`, toCSV([['Item', 'Qty', 'Price', 'Amount'], ...inv.items.map((li) => [li.description, li.qty, li.price, round2(li.qty * li.price)]), ['Total', '', '', info.totals.total]]), 'text/csv'),
                },
                inv.status !== 'void' && {
                  label: 'Void invoice',
                  danger: true,
                  onClick: () => confirmAction('Void this invoice? It will be removed from your books but kept for records.') && upsert('invoices', { ...inv, status: 'void' }),
                },
                inv.status === 'void' && { label: 'Restore invoice', onClick: () => upsert('invoices', { ...inv, status: 'unsent' }) },
                {
                  label: 'Delete',
                  danger: true,
                  onClick: () => {
                    if (confirmAction(`Delete invoice ${inv.number}?`)) {
                      remove('invoices', inv.id);
                      nav('/sales/invoices');
                    }
                  },
                },
              ]}
            />
          </>
        }
      />
      <div className="stack no-print" style={{ marginBottom: 24 }}>
        {step(
          1,
          'Create',
          <>
            Created {fmtDate(inv.createdAt)}
            {inv.status === 'draft' && (
              <>
                {' · '}
                <button className="linkbtn" onClick={() => upsert('invoices', { ...inv, status: 'unsent' })}>
                  Approve draft
                </button>
              </>
            )}
          </>,
          inv.status !== 'draft',
        )}
        {step(
          2,
          'Send',
          <>
            {inv.sentAt ? `Last sent ${fmtDate(inv.sentAt)}` : 'Not sent yet'}
            {inv.status !== 'draft' && inv.status !== 'void' && (
              <>
                {' · '}
                <button className="linkbtn" onClick={send}>
                  {inv.sentAt ? 'Resend' : 'Send invoice'}
                </button>
                {!inv.sentAt && (
                  <>
                    {' · '}
                    <button className="linkbtn" onClick={() => upsert('invoices', { ...inv, status: 'sent', sentAt: today() })}>
                      Mark as sent
                    </button>
                  </>
                )}
              </>
            )}
          </>,
          !!inv.sentAt,
        )}
        {step(
          3,
          'Get paid',
          <>
            Amount due {money(info.due)}
            {inv.status !== 'draft' && inv.status !== 'void' && info.due > 0 && (
              <>
                {' · '}
                <button className="linkbtn" onClick={() => setPay(null)}>
                  Record a payment
                </button>
              </>
            )}
            {inv.payments.length > 0 && (
              <div className="mt-s">
                {inv.payments.map((p) => (
                  <div key={p.id} className="row wrap" style={{ gap: 6 }}>
                    {fmtDate(p.date)} — {money(p.amount)} via {p.method} into {d.accounts.find((a) => a.id === p.accountId)?.name}
                    <button className="linkbtn" onClick={() => setPay(p)}>
                      Edit
                    </button>
                    <button
                      className="linkbtn danger"
                      onClick={() => confirmAction('Remove this payment?') && upsert('invoices', { ...inv, payments: inv.payments.filter((x) => x.id !== p.id) })}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>,
          info.status === 'Paid',
        )}
      </div>
      <DocPreview
        d={d}
        kind="invoice"
        number={inv.number}
        customerId={inv.customerId}
        date={inv.date}
        dueLabel="Payment Due"
        dueDate={inv.dueDate}
        poNumber={inv.poNumber}
        title={inv.title}
        summary={inv.summary}
        items={inv.items}
        discount={inv.discount}
        notes={inv.notes}
        footer={inv.footer}
        payments={inv.payments}
        paid={info.status === 'Paid'}
      />
      {pay !== undefined && (
        <PaymentModal
          d={d}
          title={pay ? 'Edit payment' : `Record payment for ${inv.number}`}
          due={pay ? info.due + pay.amount : info.due}
          initial={pay ?? undefined}
          onClose={() => setPay(undefined)}
          onSave={(p) => {
            const payments = pay ? inv.payments.map((x) => (x.id === p.id ? p : x)) : [...inv.payments, p];
            upsert('invoices', { ...inv, payments, status: inv.status === 'unsent' ? 'sent' : inv.status });
            toast('Payment recorded');
          }}
        />
      )}
    </div>
  );
}
