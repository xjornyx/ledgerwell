import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useBiz, useStore } from '../lib/store';
import { billInfo, displayBalance, invoiceInfo, invoiceIsPosted, monthlySeries, postings, profitAndLoss, rawBalance } from '../lib/ledger';
import { addMonths, daysBetween, fiscalYearRange, money, parseISO, round2, today } from '../lib/utils';
import { Badge, Modal, PageHeader } from '../components/ui';
import { remindersDue } from '../lib/reminders';

// Categorical slots 1 & 2 from the validated reference palette (money in / money out).
const SERIES_IN = '#257de0';
const SERIES_OUT = '#f47230';
const SEQ = '#257de0';
// Derived "net change" line: neutral ink so it reads as a summary of the two series, not a third category.
const SERIES_NET = '#3b4a57';

const WIDGETS: { key: string; label: string }[] = [
  { key: 'actions', label: 'Quick actions & to-dos' },
  { key: 'stats', label: 'Key numbers' },
  { key: 'charts', label: 'Cash flow and profit & loss charts' },
  { key: 'overdue', label: 'Overdue invoices and bills' },
  { key: 'owing', label: 'Payable and owing' },
  { key: 'banks', label: 'Bank accounts' },
  { key: 'expenses', label: 'Expense breakdown' },
  { key: 'netincome', label: 'Net income' },
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

const monthShort = (key: string) => parseISO(key + '-01').toLocaleDateString(undefined, { month: 'short' });
const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function MoneyTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="card" style={{ padding: '8px 12px', fontSize: 13 }}>
      <div className="strong" style={{ marginBottom: 4 }}>
        {label && parseISO(label + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
      </div>
      {payload.map((p) => (
        <div key={p.name} className="row" style={{ gap: 8 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: p.color, display: 'inline-block' }} />
          <span>{p.name}</span>
          <span className="strong" style={{ marginLeft: 'auto' }}>
            {money(p.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

function Buckets({ title, items, total, link, empty }: { title: string; items: { label: string; value: number; tone?: 'danger' }[]; total: number; link: string; empty: string }) {
  return (
    <div className="card">
      <div className="card-head">
        <h3>{title}</h3>
        <Link to={link} className="small">
          View all
        </Link>
      </div>
      <div className="card-pad stack">
        {total <= 0 ? (
          <div className="muted">{empty}</div>
        ) : (
          items.map((b) => (
            <div key={b.label}>
              <div className="row between small">
                <span className={b.tone === 'danger' ? 'neg strong' : ''}>{b.label}</span>
                <span className="strong">{money(b.value)}</span>
              </div>
              <div className="progress mt-s" role="img" aria-label={`${b.label}: ${money(b.value)}`}>
                <div style={{ width: `${total ? Math.max(2, (b.value / total) * 100) : 0}%`, background: b.tone === 'danger' ? 'var(--danger)' : SEQ }} />
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const d = useBiz();
  const nav = useNavigate();
  const [months, setMonths] = useState(12);
  const [plMonths, setPlMonths] = useState(12);
  const [customize, setCustomize] = useState(false);
  const updateSettings = useStore((s) => s.updateSettings);
  const hidden = new Set(d.settings.hiddenWidgets || []);
  const show = (k: string) => !hidden.has(k);
  const t = today();
  const series = useMemo(() => monthlySeries(d, months).map((r) => ({ ...r, net: round2(r.inflow - r.outflow) })), [d, months]);
  const plSeries = useMemo(() => monthlySeries(d, plMonths), [d, plMonths]);
  const ps = postings(d);

  const fy = fiscalYearRange(t, d.settings.fiscalYearStartMonth);
  const lastFy = fiscalYearRange(addMonths(t, -12), d.settings.fiscalYearStartMonth);
  const pl = profitAndLoss(d, fy.from, t);
  const plLast = profitAndLoss(d, lastFy.from, addMonths(t, -12));

  // receivables buckets
  const ar = { notDue: 0, d30: 0, d60: 0, d90: 0, over: 0 };
  for (const i of d.invoices) {
    if (!invoiceIsPosted(i)) continue;
    const info = invoiceInfo(i, d.taxes);
    if (info.due <= 0) continue;
    const late = daysBetween(i.dueDate, t);
    if (late <= 0) ar.notDue += info.due;
    else if (late <= 30) ar.d30 += info.due;
    else if (late <= 60) ar.d60 += info.due;
    else if (late <= 90) ar.d90 += info.due;
    else ar.over += info.due;
  }
  const arTotal = round2(ar.notDue + ar.d30 + ar.d60 + ar.d90 + ar.over);
  const ap = { notDue: 0, overdue: 0 };
  for (const b of d.bills) {
    const info = billInfo(b, d.taxes);
    if (info.due <= 0) continue;
    if (b.dueDate < t) ap.overdue += info.due;
    else ap.notDue += info.due;
  }
  const apTotal = round2(ap.notDue + ap.overdue);

  // expense breakdown (fiscal YTD)
  const topExpenses = [...pl.opex.lines, ...pl.cogs.lines].sort((a, b) => b.amount - a.amount);
  const top = topExpenses.slice(0, 6);
  const other = round2(topExpenses.slice(6).reduce((s, l) => s + l.amount, 0));
  if (other > 0) top.push({ id: 'other', name: 'Everything else', amount: other });
  const expMax = Math.max(1, ...top.map((x) => x.amount));

  const cashAccounts = d.accounts.filter((a) => a.isPayment && !a.archived);
  const unreviewed = d.transactions.filter((x) => !x.reviewed).length;
  const reminders = remindersDue(d, t).length;
  const drafts = d.invoices.filter((i) => i.status === 'draft' || i.status === 'unsent').length;
  const overdueCount = d.invoices.filter((i) => invoiceIsPosted(i) && invoiceInfo(i, d.taxes).status === 'Overdue').length;

  const cashIn = round2(series.reduce((s, r) => s + r.inflow, 0));
  const cashOut = round2(series.reduce((s, r) => s + r.outflow, 0));
  const plIn = round2(plSeries.reduce((s, r) => s + r.income, 0));
  const plOut = round2(plSeries.reduce((s, r) => s + r.expense, 0));

  const overdueInv = d.invoices
    .filter((i) => invoiceIsPosted(i) && i.dueDate < t)
    .map((i) => ({ i, info: invoiceInfo(i, d.taxes) }))
    .filter((x) => x.info.due > 0)
    .sort((a, b) => a.i.dueDate.localeCompare(b.i.dueDate));
  const overdueBills = d.bills
    .filter((b) => b.dueDate < t)
    .map((b) => ({ b, info: billInfo(b, d.taxes) }))
    .filter((x) => x.info.due > 0)
    .sort((a, b) => a.b.dueDate.localeCompare(b.b.dueDate));
  const contactName = (list: { id: string; name: string }[], id: string) => list.find((c) => c.id === id)?.name ?? '—';

  const pctChange = (a: number, b: number) => (b === 0 ? null : Math.round(((a - b) / Math.abs(b)) * 100));
  const netChange = pctChange(pl.net, plLast.net);

  return (
    <div>
      <PageHeader
        title={`${greeting()}!`}
        sub={`Here's how ${d.settings.name} is doing`}
        actions={
          <button className="btn" onClick={() => setCustomize(true)}>
            Customize
          </button>
        }
      />

      {show('actions') && (
        <div className="row wrap mb" style={{ gap: 8 }}>
          <button className="btn" onClick={() => nav('/sales/estimates/new')}>
            ＋ Create estimate
          </button>
          <button className="btn primary" onClick={() => nav('/sales/invoices/new')}>
            ＋ Create invoice
          </button>
          <button className="btn" onClick={() => nav('/accounting/transactions?new=expense')}>
            ＋ Add transaction
          </button>
          <button className="btn" onClick={() => nav('/purchases/bills/new')}>
            ＋ Add bill
          </button>
        </div>
      )}

      {show('actions') && (unreviewed > 0 || drafts > 0 || overdueCount > 0 || reminders > 0) && (
        <div className="card card-pad mb">
          <h3>Things you can do</h3>
          <div className="row wrap mt-s" style={{ gap: 8 }}>
            {reminders > 0 && (
              <button className="btn sm" onClick={() => nav('/sales/invoices')}>
                <Badge tone="warn">{reminders}</Badge> payment reminders to send
              </button>
            )}
            {overdueCount > 0 && (
              <button className="btn sm" onClick={() => nav('/sales/invoices')}>
                <Badge tone="danger">{overdueCount}</Badge> overdue invoices — send reminders
              </button>
            )}
            {drafts > 0 && (
              <button className="btn sm" onClick={() => nav('/sales/invoices')}>
                <Badge tone="warn">{drafts}</Badge> invoices to approve or send
              </button>
            )}
            {unreviewed > 0 && (
              <button className="btn sm" onClick={() => nav('/accounting/transactions')}>
                <Badge tone="info">{unreviewed}</Badge> transactions to review
              </button>
            )}
          </div>
        </div>
      )}

      {show('stats') && (
      <div className="grid cols-4 mb">
        <div className="card stat">
          <div className="label">Net profit · this fiscal year</div>
          <div className={`value ${pl.net < 0 ? 'neg' : ''}`}>{money(pl.net)}</div>
          <div className="hint">{netChange === null ? 'No data for last year' : `${netChange >= 0 ? '▲' : '▼'} ${Math.abs(netChange)}% vs same period last year`}</div>
        </div>
        <div className="card stat">
          <div className="label">Income · this fiscal year</div>
          <div className="value">{money(pl.income.total)}</div>
          <div className="hint">Last year to date: {money(plLast.income.total)}</div>
        </div>
        <div className="card stat">
          <div className="label">Owed to you</div>
          <div className="value">{money(arTotal)}</div>
          <div className="hint">{money(round2(arTotal - ar.notDue))} overdue</div>
        </div>
        <div className="card stat">
          <div className="label">You owe (bills)</div>
          <div className="value">{money(apTotal)}</div>
          <div className="hint">{money(round2(ap.overdue))} overdue</div>
        </div>
      </div>
      )}

      {show('charts') && (
      <div className="grid cols-2 mb">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Cash flow</h3>
              <div className="muted small">
                Money in {money(cashIn)} · Money out {money(cashOut)} · Net {money(cashIn - cashOut)}
              </div>
            </div>
            <select style={{ width: 'auto' }} value={months} onChange={(e) => setMonths(Number(e.target.value))} aria-label="Chart period">
              <option value={6}>Last 6 months</option>
              <option value={12}>Last 12 months</option>
              <option value={24}>Last 24 months</option>
            </select>
          </div>
          <div style={{ height: 280, padding: '12px 8px 4px 0' }}>
            <ResponsiveContainer>
              <ComposedChart data={series} barGap={2} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke="#eef2f6" />
                <XAxis dataKey="key" tickFormatter={monthShort} tickLine={false} axisLine={{ stroke: '#e3e8ee' }} tick={{ fontSize: 12, fill: '#7b8794' }} />
                <YAxis tickFormatter={compact} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#7b8794' }} width={48} />
                <Tooltip content={<MoneyTooltip />} cursor={{ fill: 'rgba(16,32,43,0.05)' }} />
                <Legend itemSorter={null} wrapperStyle={{ fontSize: 13, color: '#4a5866' }} />
                <Bar dataKey="inflow" name="Money in" fill={SERIES_IN} radius={[4, 4, 0, 0]} legendType="square" />
                <Bar dataKey="outflow" name="Money out" fill={SERIES_OUT} radius={[4, 4, 0, 0]} legendType="square" />
                <Line dataKey="net" name="Net change" stroke={SERIES_NET} strokeWidth={2} dot={{ r: 4, fill: SERIES_NET, stroke: '#fff', strokeWidth: 2 }} activeDot={{ r: 5 }} legendType="line" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Profit and loss</h3>
              <div className="muted small">
                Income {money(plIn)} · Expenses {money(plOut)} · Profit {money(plIn - plOut)}
              </div>
            </div>
            <select style={{ width: 'auto' }} value={plMonths} onChange={(e) => setPlMonths(Number(e.target.value))} aria-label="Profit and loss period">
              <option value={3}>Last 3 months</option>
              <option value={6}>Last 6 months</option>
              <option value={12}>Last 12 months</option>
            </select>
          </div>
          <div style={{ height: 280, padding: '12px 8px 4px 0' }}>
            <ResponsiveContainer>
              <BarChart data={plSeries} barGap={2} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke="#eef2f6" />
                <XAxis dataKey="key" tickFormatter={monthShort} tickLine={false} axisLine={{ stroke: '#e3e8ee' }} tick={{ fontSize: 12, fill: '#7b8794' }} />
                <YAxis tickFormatter={compact} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#7b8794' }} width={48} />
                <Tooltip content={<MoneyTooltip />} cursor={{ fill: 'rgba(16,32,43,0.05)' }} />
                <Legend itemSorter={null} iconType="square" wrapperStyle={{ fontSize: 13, color: '#4a5866' }} />
                <Bar dataKey="income" name="Income" fill={SERIES_IN} radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="Expenses" fill={SERIES_OUT} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      )}

      {show('overdue') && (
        <div className="grid cols-2 mb">
          <div className="card">
            <div className="card-head">
              <h3>Overdue invoices</h3>
              <Link to="/sales/invoices" className="small">
                View all ({overdueInv.length})
              </Link>
            </div>
            {overdueInv.length === 0 ? (
              <div className="card-pad muted">Nothing overdue — nice work.</div>
            ) : (
              <table className="t">
                <tbody>
                  {overdueInv.slice(0, 3).map(({ i, info }) => (
                    <tr key={i.id} className="click" onClick={() => nav(`/sales/invoices/${i.id}`)}>
                      <td>
                        <div className="strong">{contactName(d.customers, i.customerId)}</div>
                        <div className="muted small">
                          #{i.number} · <span className="neg">{daysBetween(i.dueDate, t)} days overdue</span>
                        </div>
                      </td>
                      <td className="r strong">{money(info.due)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="card">
            <div className="card-head">
              <h3>Overdue bills</h3>
              <Link to="/purchases/bills" className="small">
                View all ({overdueBills.length})
              </Link>
            </div>
            {overdueBills.length === 0 ? (
              <div className="card-pad muted">No overdue bills.</div>
            ) : (
              <table className="t">
                <tbody>
                  {overdueBills.slice(0, 3).map(({ b, info }) => (
                    <tr key={b.id} className="click" onClick={() => nav(`/purchases/bills/${b.id}`)}>
                      <td>
                        <div className="strong">{contactName(d.vendors, b.vendorId)}</div>
                        <div className="muted small">
                          {b.number ? `#${b.number} · ` : ''}
                          <span className="neg">{daysBetween(b.dueDate, t)} days overdue</span>
                        </div>
                      </td>
                      <td className="r strong">{money(info.due)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {(show('owing') || show('banks')) && (
      <div className="grid cols-3 mb">
        {show('owing') && (
        <>
        <Buckets
          title="Invoices payable to you"
          link="/sales/invoices"
          total={arTotal}
          empty="No unpaid invoices. 🎉"
          items={[
            { label: 'Coming due', value: round2(ar.notDue) },
            { label: '1–30 days overdue', value: round2(ar.d30), tone: 'danger' },
            { label: '31–60 days overdue', value: round2(ar.d60), tone: 'danger' },
            { label: '61–90 days overdue', value: round2(ar.d90), tone: 'danger' },
            { label: '> 90 days overdue', value: round2(ar.over), tone: 'danger' },
          ]}
        />
        <Buckets
          title="Bills you owe"
          link="/purchases/bills"
          total={apTotal}
          empty="No unpaid bills."
          items={[
            { label: 'Coming due', value: round2(ap.notDue) },
            { label: 'Overdue', value: round2(ap.overdue), tone: 'danger' },
          ]}
        />
        </>
        )}
        {show('banks') && (
        <div className="card">
          <div className="card-head">
            <h3>Bank accounts</h3>
            <Link to="/banking" className="small">
              Manage
            </Link>
          </div>
          <table className="t">
            <tbody>
              {cashAccounts.map((a) => (
                <tr key={a.id} className="click" onClick={() => nav(`/accounting/transactions?account=${a.id}`)}>
                  <td>
                    <div>{a.name}</div>
                    {(a.institution || a.mask) && <div className="muted small">{[a.institution, a.mask].filter(Boolean).join(' · ')}</div>}
                  </td>
                  <td className="r strong">{money(displayBalance(a, rawBalance(ps, a.id)))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </div>
      )}

      <div className="grid cols-2">
        {show('expenses') && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Expense breakdown</h3>
              <div className="muted small">This fiscal year to date</div>
            </div>
          </div>
          <div className="card-pad stack">
            {top.length === 0 && <div className="muted">No expenses yet.</div>}
            {top.map((x) => (
              <div key={x.id}>
                <div className="row between small">
                  {x.id === 'other' ? <span>{x.name}</span> : <Link to={`/reports/account-transactions?account=${x.id}&from=${fy.from}&to=${t}`}>{x.name}</Link>}
                  <span className="strong">
                    {money(x.amount)} <span className="muted">({Math.round((x.amount / Math.max(1, pl.opex.total + pl.cogs.total)) * 100)}%)</span>
                  </span>
                </div>
                <div className="progress mt-s" role="img" aria-label={`${x.name}: ${money(x.amount)}`}>
                  <div style={{ width: `${(x.amount / expMax) * 100}%`, background: SEQ }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        )}
        {show('netincome') && (
        <div className="card">
          <div className="card-head">
            <h3>Net income</h3>
            <Link to="/reports/profit-and-loss" className="small">
              Details
            </Link>
          </div>
          <table className="t">
            <thead>
              <tr>
                <th>Fiscal year</th>
                <th className="r">{fy.from.slice(0, 4)} (to date)</th>
                <th className="r">{lastFy.from.slice(0, 4)} (same period)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Income</td>
                <td className="r">{money(pl.income.total)}</td>
                <td className="r">{money(plLast.income.total)}</td>
              </tr>
              <tr>
                <td>Expenses</td>
                <td className="r">{money(pl.opex.total + pl.cogs.total)}</td>
                <td className="r">{money(plLast.opex.total + plLast.cogs.total)}</td>
              </tr>
              <tr>
                <td className="strong">Net income</td>
                <td className={`r strong ${pl.net < 0 ? 'neg' : ''}`}>{money(pl.net)}</td>
                <td className={`r strong ${plLast.net < 0 ? 'neg' : ''}`}>{money(plLast.net)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        )}
      </div>
      {customize && (
        <Modal title="Customize dashboard" onClose={() => setCustomize(false)} footer={<button className="btn primary" onClick={() => setCustomize(false)}>Done</button>}>
          <p className="muted">Choose which sections to show. This is saved for this business.</p>
          <div className="stack">
            {WIDGETS.map((w) => (
              <label key={w.key} className="check">
                <input
                  type="checkbox"
                  checked={show(w.key)}
                  onChange={(e) => {
                    const next = new Set(hidden);
                    if (e.target.checked) next.delete(w.key);
                    else next.add(w.key);
                    updateSettings({ hiddenWidgets: [...next] });
                  }}
                />{' '}
                {w.label}
              </label>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
