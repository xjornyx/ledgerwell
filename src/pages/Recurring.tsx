import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { Frequency, RecurringInvoice } from '../lib/types';
import { calcTotals, fmtDate, money, today, uid } from '../lib/utils';
import { Badge, Empty, Field, Menu, PageHeader, confirmAction, toast } from '../components/ui';
import { LineItemsEditor, newLine } from '../components/LineItems';

const FREQ: Record<Frequency, string> = { weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };

export function RecurringList() {
  const d = useBiz();
  const nav = useNavigate();
  const { upsert, remove, runRecurring } = useStore();
  return (
    <div>
      <PageHeader
        title="Recurring invoices"
        sub="Invoices are generated automatically on schedule each time you open the app."
        actions={
          <>
            <button
              className="btn"
              onClick={() => {
                const n = runRecurring();
                toast(n ? `${n} invoice(s) generated` : 'Nothing due yet');
              }}
            >
              Generate due invoices
            </button>
            <button className="btn primary" onClick={() => nav('/sales/recurring/new')}>
              Create a recurring invoice
            </button>
          </>
        }
      />
      <div className="card">
        {d.recurring.length === 0 ? (
          <Empty icon="🔁" title="No recurring invoices" action={<button className="btn primary" onClick={() => nav('/sales/recurring/new')}>Create one</button>}>
            Bill repeat customers automatically on a schedule.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="t responsive">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Customer</th>
                  <th className="hide-sm">Schedule</th>
                  <th className="hide-sm">Next invoice</th>
                  <th className="r">Amount</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {d.recurring.map((r) => (
                  <tr key={r.id} className="click" onClick={() => nav(`/sales/recurring/${r.id}`)}>
                    <td>
                      <Badge tone={r.active ? 'ok' : undefined}>{r.active ? 'Active' : 'Ended'}</Badge>
                    </td>
                    <td>{d.customers.find((c) => c.id === r.customerId)?.name}</td>
                    <td className="hide-sm">{FREQ[r.frequency]}</td>
                    <td className="hide-sm">{r.active ? fmtDate(r.nextDate) : '—'}</td>
                    <td className="r strong">{money(calcTotals(r.items, d.taxes).total)}</td>
                    <td className="r">
                      <Menu
                        items={[
                          { label: 'Edit', onClick: () => nav(`/sales/recurring/${r.id}`) },
                          { label: r.active ? 'End schedule' : 'Reactivate', onClick: () => upsert('recurring', { ...r, active: !r.active, nextDate: r.active ? r.nextDate : r.nextDate < today() ? today() : r.nextDate }) },
                          { label: 'View generated invoices', onClick: () => nav(`/sales/invoices`) },
                          { label: 'Delete', danger: true, onClick: () => confirmAction('Delete this schedule? Generated invoices are kept.') && remove('recurring', r.id) },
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
    </div>
  );
}

export function RecurringEditor() {
  const { id } = useParams();
  const d = useBiz();
  const nav = useNavigate();
  const upsert = useStore((s) => s.upsert);
  const existing = d.recurring.find((r) => r.id === id);
  const [r, setR] = useState<RecurringInvoice>(
    () =>
      existing ? structuredClone(existing) : {
        id: uid(),
        customerId: '',
        items: [newLine(d, 'sell')],
        frequency: 'monthly',
        startDate: today(),
        nextDate: today(),
        termsDays: d.settings.defaultTermsDays,
        autoSend: false,
        active: true,
        notes: d.settings.invoiceNotes,
        createdAt: today(),
      },
  );
  const set = (p: Partial<RecurringInvoice>) => setR((x) => ({ ...x, ...p }));
  const generated = d.invoices.filter((i) => i.recurringId === r.id);
  return (
    <div>
      <PageHeader
        title={existing ? 'Edit recurring invoice' : 'New recurring invoice'}
        actions={
          <>
            <button className="btn" onClick={() => nav('/sales/recurring')}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                if (!r.customerId) return toast('Choose a customer');
                const final = { ...r, nextDate: existing ? r.nextDate : r.startDate };
                upsert('recurring', final);
                toast('Schedule saved');
                nav('/sales/recurring');
              }}
            >
              Save
            </button>
          </>
        }
      />
      <div className="card card-pad stack">
        <div className="form-grid">
          <Field label="Customer *">
            <select value={r.customerId} onChange={(e) => set({ customerId: e.target.value })}>
              <option value="">Choose a customer</option>
              {d.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Repeat this invoice">
            <select value={r.frequency} onChange={(e) => set({ frequency: e.target.value as Frequency })}>
              {Object.entries(FREQ).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="First invoice date">
            <input type="date" value={r.startDate} onChange={(e) => set({ startDate: e.target.value, nextDate: existing ? r.nextDate : e.target.value })} />
          </Field>
          {existing && (
            <Field label="Next invoice date">
              <input type="date" value={r.nextDate} onChange={(e) => set({ nextDate: e.target.value })} />
            </Field>
          )}
          <Field label="End date (optional)">
            <input type="date" value={r.endDate || ''} onChange={(e) => set({ endDate: e.target.value || undefined })} />
          </Field>
          <Field label="Payment due (days after invoice date)">
            <input type="number" min="0" value={r.termsDays} onChange={(e) => set({ termsDays: Number(e.target.value) })} />
          </Field>
          <label className="check full">
            <input type="checkbox" checked={r.autoSend} onChange={(e) => set({ autoSend: e.target.checked })} />
            Mark generated invoices as sent automatically (otherwise they are created as unsent for review)
          </label>
          <Field label="Invoice title">
            <input value={r.title || ''} onChange={(e) => set({ title: e.target.value })} placeholder="Invoice" />
          </Field>
        </div>
        <div className="hr" />
        <LineItemsEditor d={d} items={r.items} onChange={(items) => set({ items })} mode="sell" />
        <div className="hr" />
        <Field label="Notes / Terms">
          <textarea value={r.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        {generated.length > 0 && (
          <div>
            <h3>Generated invoices ({generated.length})</h3>
            <div className="mt-s row wrap">
              {generated.map((i) => (
                <button key={i.id} className="btn sm" onClick={() => nav(`/sales/invoices/${i.id}`)}>
                  {i.number} · {fmtDate(i.date)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
