import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useBiz } from '../lib/store';
import { invoiceInfo, invoiceIsPosted } from '../lib/ledger';
import { addMonths, calcTotals, fmtDate, formatAddress, money, round2, today } from '../lib/utils';
import { Empty, Field, PageHeader } from '../components/ui';

export function Statements() {
  const d = useBiz();
  const [sp] = useSearchParams();
  const [customerId, setCustomer] = useState(sp.get('customer') || d.customers[0]?.id || '');
  const [type, setType] = useState<'outstanding' | 'activity'>('outstanding');
  const [from, setFrom] = useState(addMonths(today(), -3));
  const [to, setTo] = useState(today());
  const c = d.customers.find((x) => x.id === customerId);
  const s = d.settings;

  const invs = d.invoices.filter((i) => i.customerId === customerId && invoiceIsPosted(i));
  let content: React.ReactNode = null;
  if (c && type === 'outstanding') {
    const rows = invs
      .filter((i) => i.date <= to)
      .map((i) => {
        const total = calcTotals(i.items, d.taxes, i.discount).total;
        const paid = round2(i.payments.filter((p) => p.date <= to).reduce((x, p) => x + p.amount, 0));
        return { i, total, paid, due: round2(total - paid) };
      })
      .filter((r) => r.due > 0.004)
      .sort((a, b) => (a.i.date < b.i.date ? -1 : 1));
    const totalDue = round2(rows.reduce((x, r) => x + r.due, 0));
    const overdue = round2(rows.filter((r) => r.i.dueDate < to).reduce((x, r) => x + r.due, 0));
    content = (
      <>
        <div className="row between wrap mb">
          <div>
            <strong>Outstanding invoices as of {fmtDate(to)}</strong>
          </div>
          <div className="r">
            <div>
              Overdue: <strong className={overdue ? 'neg' : ''}>{money(overdue)}</strong>
            </div>
            <div>
              Amount due: <strong>{money(totalDue)}</strong>
            </div>
          </div>
        </div>
        <table className="t">
          <thead>
            <tr>
              <th>Invoice #</th>
              <th>Invoice date</th>
              <th>Due date</th>
              <th className="r">Total</th>
              <th className="r">Paid</th>
              <th className="r">Due</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.i.id}>
                <td>{r.i.number}</td>
                <td>{fmtDate(r.i.date)}</td>
                <td className={r.i.dueDate < to ? 'neg' : ''}>{fmtDate(r.i.dueDate)}</td>
                <td className="r">{money(r.total)}</td>
                <td className="r">{money(r.paid)}</td>
                <td className="r strong">{money(r.due)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  No outstanding invoices.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </>
    );
  } else if (c) {
    const events: { date: string; label: string; amount: number }[] = [];
    let opening = 0;
    for (const i of invs) {
      const total = calcTotals(i.items, d.taxes, i.discount).total;
      if (i.date < from) opening += total;
      else if (i.date <= to) events.push({ date: i.date, label: `Invoice ${i.number} (due ${fmtDate(i.dueDate)})`, amount: total });
      for (const p of i.payments) {
        if (p.date < from) opening -= p.amount;
        else if (p.date <= to) events.push({ date: p.date, label: `Payment on invoice ${i.number}`, amount: -p.amount });
      }
    }
    events.sort((a, b) => (a.date < b.date ? -1 : 1));
    let bal = round2(opening);
    const invoiced = round2(events.filter((e) => e.amount > 0).reduce((x, e) => x + e.amount, 0));
    const paid = round2(-events.filter((e) => e.amount < 0).reduce((x, e) => x + e.amount, 0));
    content = (
      <>
        <div className="grid cols-4 mb">
          <div>
            <div className="muted small">Opening balance</div>
            <strong>{money(opening)}</strong>
          </div>
          <div>
            <div className="muted small">Invoiced</div>
            <strong>{money(invoiced)}</strong>
          </div>
          <div>
            <div className="muted small">Paid</div>
            <strong>{money(paid)}</strong>
          </div>
          <div>
            <div className="muted small">Balance due</div>
            <strong>{money(opening + invoiced - paid)}</strong>
          </div>
        </div>
        <table className="t">
          <thead>
            <tr>
              <th>Date</th>
              <th>Details</th>
              <th className="r">Amount</th>
              <th className="r">Balance</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{fmtDate(from)}</td>
              <td>Opening balance</td>
              <td />
              <td className="r">{money(opening)}</td>
            </tr>
            {events.map((e, k) => {
              bal = round2(bal + e.amount);
              return (
                <tr key={k}>
                  <td>{fmtDate(e.date)}</td>
                  <td>{e.label}</td>
                  <td className="r">{money(e.amount)}</td>
                  <td className="r">{money(bal)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </>
    );
  }

  const email = () => {
    if (!c) return;
    const outstanding = round2(invs.reduce((x, i) => x + invoiceInfo(i, d.taxes).due, 0));
    const body = `Hi ${c.contactName || c.name},\n\nYour current balance with ${s.name} is ${money(outstanding)}. Please find your statement attached.\n\nThank you,\n${s.name}`;
    window.location.href = `mailto:${c.email || ''}?subject=${encodeURIComponent(`Statement from ${s.name}`)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div>
      <PageHeader
        title="Customer statements"
        actions={
          <>
            <button className="btn" onClick={email} disabled={!c}>
              Email
            </button>
            <button className="btn primary" onClick={() => window.print()} disabled={!c}>
              Print / PDF
            </button>
          </>
        }
      />
      <div className="toolbar no-print">
        <Field label="Customer">
          <select value={customerId} onChange={(e) => setCustomer(e.target.value)}>
            {d.customers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Statement type">
          <select value={type} onChange={(e) => setType(e.target.value as 'outstanding' | 'activity')}>
            <option value="outstanding">Outstanding invoices</option>
            <option value="activity">Account activity</option>
          </select>
        </Field>
        {type === 'activity' && (
          <Field label="From">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
        )}
        <Field label={type === 'activity' ? 'To' : 'As of'}>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>
      {!c ? (
        <div className="card">
          <Empty title="Add a customer first" />
        </div>
      ) : (
        <div className="doc">
          <div className="doc-band" style={{ background: s.accentColor }} />
          <div className="doc-top">
            <div>
              <div className="doc-title" style={{ textAlign: 'left' }}>
                STATEMENT OF ACCOUNT
              </div>
              <div className="muted">{type === 'outstanding' ? 'Outstanding invoices' : `Account activity ${fmtDate(from)} – ${fmtDate(to)}`}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="strong">{s.name}</div>
              {formatAddress(s.address).map((l) => (
                <div key={l}>{l}</div>
              ))}
              {s.email && <div>{s.email}</div>}
            </div>
          </div>
          <div className="doc-meta">
            <div>
              <div className="muted small strong">BILL TO</div>
              <div className="strong">{c.name}</div>
              {formatAddress(c.address).map((l) => (
                <div key={l}>{l}</div>
              ))}
              {c.email && <div>{c.email}</div>}
            </div>
            <div>Statement date: {fmtDate(today())}</div>
          </div>
          {content}
        </div>
      )}
    </div>
  );
}
