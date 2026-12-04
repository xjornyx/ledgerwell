import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { Estimate, EstimateStatus } from '../lib/types';
import { addDays, calcTotals, fmtDate, money, today, uid } from '../lib/utils';
import { Badge, Empty, Field, Menu, PageHeader, SearchInput, Tabs, confirmAction, statusTone, toast } from '../components/ui';
import { LineItemsEditor, newLine } from '../components/LineItems';
import { DocPreview } from '../components/DocPreview';
import { ContactForm } from './Contacts';

const LABEL: Record<EstimateStatus, string> = {
  draft: 'Draft',
  saved: 'Saved',
  sent: 'Sent',
  accepted: 'Accepted',
  declined: 'Declined',
  converted: 'Converted',
};

function displayStatus(e: Estimate) {
  if ((e.status === 'saved' || e.status === 'sent') && e.expiryDate < today()) return 'Expired';
  return LABEL[e.status];
}

export function EstimateList() {
  const d = useBiz();
  const nav = useNavigate();
  const [tab, setTab] = useState<'active' | 'draft' | 'all'>('active');
  const [q, setQ] = useState('');
  const rows = [...d.estimates].sort((a, b) => (a.date < b.date ? 1 : -1));
  const active = rows.filter((e) => ['saved', 'sent', 'accepted'].includes(e.status));
  const drafts = rows.filter((e) => e.status === 'draft');
  const list = (tab === 'active' ? active : tab === 'draft' ? drafts : rows).filter((e) =>
    (e.number + ' ' + (d.customers.find((c) => c.id === e.customerId)?.name || '')).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <div>
      <PageHeader
        title="Estimates"
        actions={
          <button className="btn primary" onClick={() => nav('/sales/estimates/new')}>
            Create an estimate
          </button>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Search estimates" />
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'active', label: 'Active', count: active.length },
          { value: 'draft', label: 'Draft', count: drafts.length },
          { value: 'all', label: 'All', count: rows.length },
        ]}
      />
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="📝" title="No estimates" action={<button className="btn primary" onClick={() => nav('/sales/estimates/new')}>Create an estimate</button>}>
            Send professional quotes and convert them to invoices in one click.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="t responsive">
              <thead>
                <tr>
                  <th>Status</th>
                  <th className="hide-sm">Date</th>
                  <th>Number</th>
                  <th>Customer</th>
                  <th className="r">Amount</th>
                </tr>
              </thead>
              <tbody>
                {list.map((e) => {
                  const st = displayStatus(e);
                  return (
                    <tr key={e.id} className="click" onClick={() => nav(`/sales/estimates/${e.id}`)}>
                      <td>
                        <Badge tone={statusTone(st)}>{st}</Badge>
                      </td>
                      <td className="hide-sm">{fmtDate(e.date)}</td>
                      <td>{e.number}</td>
                      <td>{d.customers.find((c) => c.id === e.customerId)?.name}</td>
                      <td className="r strong">{money(calcTotals(e.items, d.taxes, e.discount).total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function EstimateEditor() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const d = useBiz();
  const nav = useNavigate();
  const mutate = useStore((s) => s.mutate);
  const existing = d.estimates.find((x) => x.id === id);
  const [showCustomer, setShowCustomer] = useState(false);
  const [est, setEst] = useState<Estimate>(() => {
    if (existing) return structuredClone(existing);
    const t = today();
    return {
      id: uid(),
      number: d.settings.estimatePrefix + d.settings.nextEstimateNumber,
      customerId: sp.get('customer') || '',
      date: t,
      expiryDate: addDays(t, d.settings.defaultEstimateDays),
      items: [newLine(d, 'sell')],
      title: d.settings.estimateTitle,
      notes: '',
      status: 'draft',
      createdAt: t,
    };
  });
  const set = (p: Partial<Estimate>) => setEst((x) => ({ ...x, ...p }));
  const save = (status?: EstimateStatus) => {
    if (!est.customerId) return toast('Choose a customer');
    if (!est.items.length) return toast('Add at least one item');
    const final = { ...est, status: status ?? est.status };
    mutate((dd) => {
      const i = dd.estimates.findIndex((x) => x.id === final.id);
      if (i >= 0) dd.estimates[i] = final;
      else {
        dd.estimates.push(final);
        const n = Number(final.number.replace(dd.settings.estimatePrefix, ''));
        if (Number.isFinite(n) && n >= dd.settings.nextEstimateNumber) dd.settings.nextEstimateNumber = n + 1;
      }
    });
    toast('Estimate saved');
    nav(`/sales/estimates/${final.id}`);
  };
  return (
    <div>
      <PageHeader
        title={existing ? `Edit estimate ${est.number}` : 'New estimate'}
        actions={
          <>
            <button className="btn" onClick={() => nav(-1)}>
              Cancel
            </button>
            {est.status === 'draft' && (
              <button className="btn" onClick={() => save('draft')}>
                Save as draft
              </button>
            )}
            <button className="btn primary" onClick={() => save(est.status === 'draft' ? 'saved' : undefined)}>
              Save and continue
            </button>
          </>
        }
      />
      <div className="card card-pad stack">
        <div className="form-grid">
          <Field label="Title">
            <input value={est.title || ''} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="Summary">
            <input value={est.summary || ''} onChange={(e) => set({ summary: e.target.value })} />
          </Field>
          <Field label="Customer *">
            <select value={est.customerId} onChange={(e) => (e.target.value === '__new' ? setShowCustomer(true) : set({ customerId: e.target.value }))}>
              <option value="">Choose a customer</option>
              {d.customers
                .filter((c) => !c.archived || c.id === est.customerId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              <option value="__new">+ Add a new customer</option>
            </select>
          </Field>
          <Field label="Estimate number">
            <input value={est.number} onChange={(e) => set({ number: e.target.value })} />
          </Field>
          <Field label="Date">
            <input type="date" value={est.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label="Valid until">
            <input type="date" value={est.expiryDate} onChange={(e) => set({ expiryDate: e.target.value })} />
          </Field>
          <Field label="P.O./S.O. number">
            <input value={est.poNumber || ''} onChange={(e) => set({ poNumber: e.target.value })} />
          </Field>
        </div>
        <div className="hr" />
        <LineItemsEditor d={d} items={est.items} onChange={(items) => set({ items })} mode="sell" discount={est.discount} onDiscount={(discount) => set({ discount })} />
        <div className="hr" />
        <div className="form-grid">
          <Field label="Notes / Terms" className="full">
            <textarea value={est.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
          </Field>
          <Field label="Footer" className="full">
            <input value={est.footer || ''} onChange={(e) => set({ footer: e.target.value })} />
          </Field>
        </div>
      </div>
      {showCustomer && <ContactForm kind="customers" onClose={() => setShowCustomer(false)} onSaved={(c) => set({ customerId: c.id })} />}
    </div>
  );
}

export function EstimateView() {
  const { id } = useParams();
  const d = useBiz();
  const nav = useNavigate();
  const { upsert, remove, mutate } = useStore();
  const est = d.estimates.find((x) => x.id === id);
  if (!est) return <Empty title="Estimate not found" action={<Link to="/sales/estimates">Back</Link>} />;
  const st = displayStatus(est);
  const cust = d.customers.find((c) => c.id === est.customerId);
  const total = calcTotals(est.items, d.taxes, est.discount).total;

  const convert = () => {
    const invId = uid();
    mutate((dd) => {
      const t = today();
      dd.invoices.push({
        id: invId,
        number: dd.settings.invoicePrefix + dd.settings.nextInvoiceNumber++,
        customerId: est.customerId,
        date: t,
        dueDate: addDays(t, dd.settings.defaultTermsDays),
        poNumber: est.poNumber,
        title: dd.settings.invoiceTitle,
        summary: est.summary,
        items: est.items.map((li) => ({ ...li, id: uid() })),
        discount: est.discount,
        notes: est.notes || dd.settings.invoiceNotes,
        footer: est.footer,
        status: 'draft',
        payments: [],
        estimateId: est.id,
        createdAt: t,
      });
      const e = dd.estimates.find((x) => x.id === est.id)!;
      e.status = 'converted';
      e.invoiceId = invId;
    });
    toast('Converted to a draft invoice');
    nav(`/sales/invoices/${invId}/edit`);
  };
  const send = () => {
    const subject = `${d.settings.estimateTitle} ${est.number} from ${d.settings.name}`;
    const body = `Hi ${cust?.contactName || cust?.name || ''},\n\nPlease find estimate ${est.number} for ${money(total)}, valid until ${fmtDate(est.expiryDate)}.\n\nThank you,\n${d.settings.name}`;
    window.location.href = `mailto:${cust?.email || ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    upsert('estimates', { ...est, status: est.status === 'draft' || est.status === 'saved' ? 'sent' : est.status });
  };

  return (
    <div>
      <PageHeader
        title={`Estimate ${est.number}`}
        sub={
          <span className="row wrap">
            <Badge tone={statusTone(st)}>{st}</Badge> {cust?.name} · {money(total)}
            {est.invoiceId && (
              <>
                {' · '}
                <Link to={`/sales/invoices/${est.invoiceId}`}>View invoice</Link>
              </>
            )}
          </span>
        }
        actions={
          <>
            {est.status !== 'converted' && (
              <button className="btn" onClick={() => nav(`/sales/estimates/${est.id}/edit`)}>
                Edit
              </button>
            )}
            <button className="btn" onClick={send}>
              Send
            </button>
            <button className="btn" onClick={() => window.print()}>
              Print / PDF
            </button>
            {est.status !== 'converted' && (
              <button className="btn primary" onClick={convert}>
                Convert to invoice
              </button>
            )}
            <Menu
              label="More ▾"
              items={[
                est.status !== 'accepted' && est.status !== 'converted' && { label: 'Mark as accepted', onClick: () => upsert('estimates', { ...est, status: 'accepted' }) },
                est.status !== 'declined' && est.status !== 'converted' && { label: 'Mark as declined', onClick: () => upsert('estimates', { ...est, status: 'declined' }) },
                {
                  label: 'Duplicate',
                  onClick: () => {
                    const nid = uid();
                    mutate((dd) => {
                      dd.estimates.push({ ...structuredClone(est), id: nid, number: dd.settings.estimatePrefix + dd.settings.nextEstimateNumber++, status: 'draft', invoiceId: undefined, date: today(), expiryDate: addDays(today(), dd.settings.defaultEstimateDays), createdAt: today() });
                    });
                    nav(`/sales/estimates/${nid}/edit`);
                  },
                },
                {
                  label: 'Delete',
                  danger: true,
                  onClick: () => {
                    if (confirmAction('Delete this estimate?')) {
                      remove('estimates', est.id);
                      nav('/sales/estimates');
                    }
                  },
                },
              ]}
            />
          </>
        }
      />
      <DocPreview
        d={d}
        kind="estimate"
        number={est.number}
        customerId={est.customerId}
        date={est.date}
        dueLabel="Valid Until"
        dueDate={est.expiryDate}
        poNumber={est.poNumber}
        title={est.title}
        summary={est.summary}
        items={est.items}
        discount={est.discount}
        notes={est.notes}
        footer={est.footer}
      />
    </div>
  );
}
