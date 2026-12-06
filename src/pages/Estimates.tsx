import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { BizData, Estimate, EstimateStatus } from '../lib/types';
import { addDays, calcTotals, daysBetween, fmtDate, formatAddress, money, today, uid } from '../lib/utils';
import { Badge, Empty, Field, Menu, PageHeader, SearchInput, Tabs, confirmAction, statusTone, toast } from '../components/ui';
import { LineItemsEditor, newLine } from '../components/LineItems';
import { DocPreview, depositAmount } from '../components/DocPreview';
import { AttachmentList, AttachmentsField, Collapsible, EditColumnsModal, SplitButton } from '../components/DocExtras';
import { openEmail, renderTemplate } from '../lib/templates';
import { switchTemplate, templateDefaults } from '../lib/docTemplates';
import { TemplatePicker } from './DocTemplates';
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
  const [preview, setPreview] = useState(false);
  const [editCols, setEditCols] = useState(false);
  const s = d.settings;
  const [est, setEst] = useState<Estimate>(() => {
    if (existing) return structuredClone(existing);
    const t = today();
    return {
      id: uid(),
      number: s.estimatePrefix + s.nextEstimateNumber,
      customerId: sp.get('customer') || '',
      date: t,
      expiryDate: addDays(t, s.defaultEstimateDays),
      items: [newLine(d, 'sell')],
      ...templateDefaults(d, 'estimate'),
      status: 'draft',
      createdAt: t,
    };
  });
  const set = (p: Partial<Estimate>) => setEst((x) => ({ ...x, ...p }));
  const total = calcTotals(est.items, d.taxes, est.discount).total;
  const validDays = Math.max(0, daysBetween(est.date, est.expiryDate));
  const save = (status?: EstimateStatus, then?: 'send') => {
    if (!est.customerId) return toast('Choose a customer');
    if (!est.items.length) return toast('Add at least one item');
    if (est.deposit && (est.deposit.value <= 0 || (est.deposit.kind === 'percent' && est.deposit.value > 100))) return toast('Enter a deposit between 0 and 100%, or a positive amount');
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
    nav(`/sales/estimates/${final.id}${then === 'send' ? '?send=1' : ''}`);
  };
  const actions = (
    <>
      <button className="btn" onClick={() => nav(-1)}>
        Cancel
      </button>
      <button className="btn" onClick={() => setPreview((p) => !p)}>
        {preview ? 'Edit' : 'Preview'}
      </button>
      <SplitButton
        label="Save and continue"
        onClick={() => save(est.status === 'draft' ? 'saved' : undefined)}
        items={[...(est.status === 'draft' ? [{ label: 'Save as draft', onClick: () => save('draft') }] : []), { label: 'Save and send', onClick: () => save(est.status === 'draft' ? 'saved' : undefined, 'send') }]}
      />
    </>
  );
  return (
    <div>
      <PageHeader title={existing ? `Edit estimate ${est.number}` : 'New estimate'} actions={actions} />
      {preview ? (
        <DocPreview
          d={d}
          kind="estimate"
          number={est.number}
          customerId={est.customerId}
          date={est.date}
          dueLabel="Valid Until"
          dueDate={est.expiryDate}
          poNumber={est.poNumber}
          refLabel="Customer ref"
          title={est.title}
          summary={est.summary}
          items={est.items}
          discount={est.discount}
          notes={est.notes}
          footer={est.footer}
          columns={est.columns}
          deposit={est.deposit}
          templateId={est.templateId}
        />
      ) : (
        <div className="stack">
          <Collapsible title="Business address and contact details, title, summary, and logo">
            <div className="form-grid">
              <Field label="Estimate title">
                <input value={est.title || ''} onChange={(e) => set({ title: e.target.value })} />
              </Field>
              <Field label="Summary (e.g. project name, description of estimate)">
                <input value={est.summary || ''} onChange={(e) => set({ summary: e.target.value })} />
              </Field>
            </div>
            <div className="small mt-s">
              <span className="strong">{s.name}</span> · {formatAddress(s.address).join(', ') || 'No address yet'} · <Link to="/settings?tab=business">Edit business details</Link> · <Link to="/settings?tab=invoices">Logo and colors</Link>
            </div>
          </Collapsible>
          <div className="card card-pad stack">
            <div className="form-grid">
              <Field label="Customer *">
                <select value={est.customerId} onChange={(e) => (e.target.value === '__new' ? setShowCustomer(true) : set({ customerId: e.target.value }))}>
                  <option value="">Add customer</option>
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
              <Field label="Customer ref" hint="Your customer's P.O. or reference number">
                <input value={est.poNumber || ''} onChange={(e) => set({ poNumber: e.target.value })} />
              </Field>
              <Field label="Date">
                <input type="date" value={est.date} onChange={(e) => set({ date: e.target.value, expiryDate: addDays(e.target.value, validDays) })} />
              </Field>
              <Field label="Valid until" hint={`Within ${validDays} days`}>
                <input type="date" value={est.expiryDate} onChange={(e) => set({ expiryDate: e.target.value })} />
              </Field>
            </div>
            <div className="hr" />
            <div className="row wrap" style={{ gap: 10, alignItems: 'end' }}>
              <TemplatePicker d={d} kind="estimate" value={est.templateId} onChange={(id) => setEst((x) => switchTemplate(d, 'estimate', x, id))} />
              <button className="btn sm" onClick={() => setEditCols(true)}>
                ✎ Edit columns
              </button>
            </div>
            <LineItemsEditor d={d} items={est.items} onChange={(items) => set({ items })} mode="sell" discount={est.discount} onDiscount={(discount) => set({ discount })} />
            <div className="hr" />
            {est.deposit ? (
              <div className="row wrap" style={{ gap: 10, justifyContent: 'flex-end', alignItems: 'flex-end' }}>
                <Field label="Deposit">
                  <select value={est.deposit.kind} onChange={(e) => set({ deposit: { kind: e.target.value as 'percent' | 'amount', value: est.deposit!.value } })}>
                    <option value="percent">Percent of total</option>
                    <option value="amount">Fixed amount</option>
                  </select>
                </Field>
                <Field label={est.deposit.kind === 'percent' ? '%' : 'Amount'}>
                  <input type="number" min="0" step="any" style={{ width: 120 }} value={est.deposit.value} onChange={(e) => set({ deposit: { kind: est.deposit!.kind, value: Number(e.target.value) } })} />
                </Field>
                <div className="strong" style={{ paddingBottom: 10 }}>= {money(depositAmount(total, est.deposit))}</div>
                <button className="btn ghost sm" style={{ marginBottom: 6 }} onClick={() => set({ deposit: undefined })}>
                  Remove deposit
                </button>
              </div>
            ) : (
              <div className="r">
                <button className="linkbtn" onClick={() => set({ deposit: { kind: 'percent', value: 50 } })}>
                  ⊕ Request deposit
                </button>
              </div>
            )}
            <div className="hr" />
            <Field label="Notes / Terms" className="full">
              <textarea value={est.notes || ''} onChange={(e) => set({ notes: e.target.value })} placeholder="Enter notes or terms of service that are visible to your customer" />
            </Field>
            <label className="check">
              <input type="checkbox" checked={!!est.keepNotes} onChange={(e) => set({ keepNotes: e.target.checked })} /> Keep these notes when this estimate is converted to an invoice
            </label>
          </div>
          <Collapsible title="Footer" defaultOpen={!!est.footer}>
            <input aria-label="Footer" value={est.footer || ''} onChange={(e) => set({ footer: e.target.value })} />
          </Collapsible>
          <div className="card card-pad">
            <h3 className="mb">Attachments</h3>
            <AttachmentsField value={est.attachments} onChange={(attachments) => set({ attachments })} />
          </div>
        </div>
      )}
      <div className="row mt" style={{ justifyContent: 'flex-end', gap: 8 }}>
        {actions}
      </div>
      {editCols && <EditColumnsModal value={est.columns} onSave={(columns) => set({ columns })} onClose={() => setEditCols(false)} />}
      {showCustomer && <ContactForm kind="customers" onClose={() => setShowCustomer(false)} onSaved={(c) => set({ customerId: c.id })} />}
    </div>
  );
}

export function EstimateView() {
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const d = useBiz();
  const nav = useNavigate();
  const { upsert, remove, mutate } = useStore();
  const est = d.estimates.find((x) => x.id === id);
  /** An invoice made from this estimate keeps its template when that template is for both kinds. */
  const invTpl = (dd: BizData) => {
    const t = dd.settings.docTemplates?.find((x) => x.id === est?.templateId);
    return t?.usedFor === 'both' ? t.id : undefined;
  };
  const sendRef = useRef<() => void>(undefined);
  const wantSend = !!sp.get('send');
  useEffect(() => {
    if (wantSend && est) {
      setSp({}, { replace: true });
      sendRef.current?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantSend]);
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
        title: templateDefaults(dd, 'invoice', invTpl(dd)).title,
        templateId: invTpl(dd),
        summary: est.summary,
        items: est.items.map((li) => ({ ...li, id: uid() })),
        discount: est.discount,
        notes: est.keepNotes ? est.notes : templateDefaults(dd, 'invoice', invTpl(dd)).notes,
        footer: templateDefaults(dd, 'invoice', invTpl(dd)).footer || est.footer,
        columns: est.columns,
        attachments: est.attachments,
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
    const m = renderTemplate(d, 'estimate', { customer: cust?.contactName || cust?.name || '', number: est.number, total: money(total), amountDue: money(total), dueDate: fmtDate(est.expiryDate) });
    openEmail(cust?.email, m.subject, m.body);
    upsert('estimates', { ...est, status: est.status === 'draft' || est.status === 'saved' ? 'sent' : est.status });
  };
  sendRef.current = send;
  const deposit = est.deposit ? depositAmount(total, est.deposit) : 0;
  const depositInvoice = () => {
    if (!est.deposit) return;
    const invId = uid();
    mutate((dd) => {
      const t = today();
      dd.invoices.push({
        id: invId,
        number: dd.settings.invoicePrefix + dd.settings.nextInvoiceNumber++,
        customerId: est.customerId,
        date: t,
        dueDate: t,
        poNumber: est.poNumber,
        ...templateDefaults(dd, 'invoice', invTpl(dd)),
        templateId: invTpl(dd),
        summary: `Deposit for estimate ${est.number}`,
        items: [{ id: uid(), description: `Deposit for estimate ${est.number}${est.summary ? ` – ${est.summary}` : ''}`, qty: 1, price: deposit, accountId: est.items[0]?.accountId || 'acc_sales', taxIds: [] }],
        status: 'draft',
        payments: [],
        estimateId: est.id,
        createdAt: t,
      });
      dd.estimates.find((x) => x.id === est.id)!.depositInvoiceId = invId;
    });
    toast('Deposit invoice created as a draft');
    nav(`/sales/invoices/${invId}/edit`);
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
                est.deposit && !est.depositInvoiceId && { label: `Create deposit invoice (${money(deposit)})`, onClick: depositInvoice },
                !!est.depositInvoiceId && { label: 'View deposit invoice', onClick: () => nav(`/sales/invoices/${est.depositInvoiceId}`) },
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
        columns={est.columns}
        deposit={est.deposit}
        refLabel="Customer ref"
        templateId={est.templateId}
      />
      {est.attachments?.length ? (
        <div className="card card-pad mt no-print">
          <h3 className="mb">Attachments</h3>
          <AttachmentList files={est.attachments} />
        </div>
      ) : null}
    </div>
  );
}
