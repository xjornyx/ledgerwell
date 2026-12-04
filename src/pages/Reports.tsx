import { useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useBiz } from '../lib/store';
import type { AccountType } from '../lib/types';
import { TYPE_LABEL } from '../lib/seed';
import {
  SOURCE_LABEL,
  accountLedger,
  aging,
  balanceSheet,
  balances,
  cashFlow,
  displayBalance,
  incomeByContact,
  profitAndLoss,
  profitByTag,
  salesTaxReport,
  sourceLink,
  type Section,
} from '../lib/ledger';
import { download, fiscalYearRange, fmtDate, money, round2, toCSV, today } from '../lib/utils';
import { AccountSelect, DateRange, Empty, Field, PageHeader } from '../components/ui';

const REPORTS: { key: string; title: string; desc: string; group: string }[] = [
  { key: 'profit-and-loss', title: 'Profit & Loss (Income Statement)', desc: 'Shows your income, expenses, and net profit over a period.', group: 'Financial Statements' },
  { key: 'balance-sheet', title: 'Balance Sheet', desc: 'Snapshot of what you own (assets), owe (liabilities) and equity on a date.', group: 'Financial Statements' },
  { key: 'cash-flow', title: 'Cash Flow', desc: 'Cash coming in and going out, by operating, investing and financing activity.', group: 'Financial Statements' },
  { key: 'profit-by-tag', title: 'Profit & Loss by Tag', desc: 'Income, expenses and profit for each tag (project, location, department…).', group: 'Financial Statements' },
  { key: 'sales-tax', title: 'Sales Tax Report', desc: 'Tax collected on sales and paid on purchases, and the net you owe.', group: 'Taxes' },
  { key: 'income-by-customer', title: 'Income by Customer', desc: 'Sales and payments received from each customer.', group: 'Customers' },
  { key: 'aged-receivables', title: 'Aged Receivables', desc: 'Unpaid and overdue invoices, grouped by how late they are.', group: 'Customers' },
  { key: 'purchases-by-vendor', title: 'Purchases by Vendor', desc: 'Business purchases, grouped by vendor.', group: 'Vendors' },
  { key: 'aged-payables', title: 'Aged Payables', desc: 'Unpaid and overdue bills, grouped by how late they are.', group: 'Vendors' },
  { key: 'account-balances', title: 'Account Balances', desc: 'Balance of every account on your chart of accounts.', group: 'Detailed Reporting' },
  { key: 'trial-balance', title: 'Trial Balance', desc: 'Debit and credit balances for every account — they must match.', group: 'Detailed Reporting' },
  { key: 'account-transactions', title: 'Account Transactions (General Ledger)', desc: 'Every transaction in an account with running balance.', group: 'Detailed Reporting' },
];

export function ReportsIndex() {
  const groups = [...new Set(REPORTS.map((r) => r.group))];
  return (
    <div>
      <PageHeader title="Reports" sub="Get the clearest picture of how your business is doing." />
      <div className="stack">
        {groups.map((g) => (
          <div key={g}>
            <h2 className="mb">{g}</h2>
            <div className="grid cols-2 report-list">
              {REPORTS.filter((r) => r.group === g).map((r) => (
                <Link key={r.key} to={`/reports/${r.key}`} className="card">
                  <h3 style={{ color: 'var(--brand-600)' }}>{r.title}</h3>
                  <div className="muted mt-s">{r.desc}</div>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Row({ label, value, cls, to }: { label: ReactNode; value?: number; cls?: string; to?: string }) {
  return (
    <div className={`report-row ${cls || ''}`}>
      <span>{to ? <Link to={to}>{label}</Link> : label}</span>
      <span>{value !== undefined ? money(value) : ''}</span>
    </div>
  );
}

function SectionBlock({ s, from, to }: { s: Section; from?: string; to?: string }) {
  return (
    <>
      <Row label={s.title} cls="head" />
      {s.lines.map((l) => (
        <Row key={l.id} label={l.name} value={l.amount} cls="indent" to={from !== undefined && !['profit'].includes(l.id) && l.id.length > 3 ? `/reports/account-transactions?account=${l.id}&from=${from}&to=${to}` : undefined} />
      ))}
      {s.lines.length === 0 && <Row label={<span className="muted">No activity</span>} cls="indent" />}
      <Row label={`Total ${s.title}`} value={s.total} cls="total" />
    </>
  );
}

export function ReportView() {
  const { key } = useParams();
  const [sp, setSp] = useSearchParams();
  const d = useBiz();
  const fy = fiscalYearRange(today(), d.settings.fiscalYearStartMonth);
  const [range, setRange] = useState({ from: sp.get('from') || fy.from, to: sp.get('to') || (key === 'balance-sheet' || key?.startsWith('aged') || key === 'account-balances' || key === 'trial-balance' ? today() : fy.to) });
  const meta = REPORTS.find((r) => r.key === key);
  if (!meta) return <Empty title="Report not found" action={<Link to="/reports">All reports</Link>} />;

  let body: ReactNode = null;
  let csv: (string | number)[][] = [];
  let single = false;
  let extra: ReactNode = null;
  const { from, to } = range;
  const asOfLabel = `As of ${fmtDate(to)}`;
  const periodLabel = from === '1970-01-01' ? `All dates to ${fmtDate(to)}` : `${fmtDate(from)} – ${fmtDate(to)}`;
  let subtitle = periodLabel;

  switch (key) {
    case 'profit-and-loss': {
      const p = profitAndLoss(d, from, to);
      body = (
        <>
          <SectionBlock s={p.income} from={from} to={to} />
          <SectionBlock s={p.cogs} from={from} to={to} />
          <Row label="Gross Profit" value={p.gross} cls="grand" />
          <SectionBlock s={p.opex} from={from} to={to} />
          <Row label="Net Profit" value={p.net} cls="grand" />
        </>
      );
      csv = [['Account', 'Amount'], ...[p.income, p.cogs, p.opex].flatMap((s) => [[s.title, ''], ...s.lines.map((l) => [l.name, l.amount]), [`Total ${s.title}`, s.total]]), ['Gross Profit', p.gross], ['Net Profit', p.net]];
      break;
    }
    case 'balance-sheet': {
      single = true;
      subtitle = asOfLabel;
      const b = balanceSheet(d, to);
      const block = (title: string, g: { sections: Section[]; total: number }) => (
        <>
          <Row label={title} cls="grand" />
          {g.sections.map((s) => (
            <SectionBlock key={s.title} s={s} from="1970-01-01" to={to} />
          ))}
          <Row label={`Total ${title}`} value={g.total} cls="grand" />
        </>
      );
      body = (
        <>
          {block('Assets', b.assets)}
          {block('Liabilities', b.liabilities)}
          {block('Equity', b.equity)}
          <Row label="Total Liabilities + Equity" value={round2(b.liabilities.total + b.equity.total)} cls="grand" />
        </>
      );
      if (Math.abs(b.check) > 0.01) extra = <div className="alert warn mb">Books are out of balance by {money(b.check)}.</div>;
      csv = [['Section', 'Account', 'Amount'], ...(['assets', 'liabilities', 'equity'] as const).flatMap((k) => b[k].sections.flatMap((s) => s.lines.map((l) => [k, l.name, l.amount])))];
      break;
    }
    case 'cash-flow': {
      const c = cashFlow(d, from, to);
      body = (
        <>
          <Row label="Starting cash balance" value={c.start} cls="grand" />
          <SectionBlock s={c.operating} />
          <SectionBlock s={c.investing} />
          <SectionBlock s={c.financing} />
          <Row label="Net change in cash" value={c.net} cls="grand" />
          <Row label="Ending cash balance" value={c.end} cls="grand" />
        </>
      );
      csv = [['Line', 'Amount'], ['Starting balance', c.start], ...[c.operating, c.investing, c.financing].flatMap((s) => s.lines.map((l) => [`${s.title}: ${l.name}`, l.amount])), ['Net change', c.net], ['Ending balance', c.end]];
      break;
    }
    case 'sales-tax': {
      const rows = salesTaxReport(d, from, to);
      body = rows.length ? (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Tax</th>
                <th className="r">Sales subject to tax</th>
                <th className="r">Tax collected</th>
                <th className="r">Purchases subject to tax</th>
                <th className="r">Tax paid on purchases</th>
                <th className="r">Net tax owing</th>
                <th className="r">Balance as of {fmtDate(to)}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.tax.id}>
                  <td>
                    {r.tax.name} ({r.tax.rate}%){!r.tax.recoverable && <div className="muted small">Not recoverable</div>}
                  </td>
                  <td className="r">{money(r.sales)}</td>
                  <td className="r">{money(r.collected)}</td>
                  <td className="r">{money(r.purchases)}</td>
                  <td className="r">{money(r.paidOnPurchases)}</td>
                  <td className="r strong">{money(r.net)}</td>
                  <td className="r">{money(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No sales taxes set up" action={<Link to="/settings?tab=taxes">Add a sales tax</Link>} />
      );
      csv = [['Tax', 'Sales', 'Collected', 'Purchases', 'Paid', 'Net'], ...rows.map((r) => [r.tax.name, r.sales, r.collected, r.purchases, r.paidOnPurchases, r.net])];
      break;
    }
    case 'profit-by-tag': {
      const rows = profitByTag(d, from, to);
      body = (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Tag</th>
                <th className="r">Income</th>
                <th className="r">Expenses</th>
                <th className="r">Net profit</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.id === '__untagged' ? <span className="muted">{r.name}</span> : <Link to={`/accounting/transactions?tag=${r.id}`}>{r.group ? `${r.group}: ` : ''}{r.name}</Link>}
                  </td>
                  <td className="r">{money(r.income)}</td>
                  <td className="r">{money(r.expense)}</td>
                  <td className="r strong">{money(r.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small" style={{ padding: "10px 14px", margin: 0 }}>A transaction with several tags counts fully under each of them, so tag rows can add up to more than your total profit.</p>
        </div>
      );
      csv = [['Tag', 'Group', 'Income', 'Expenses', 'Net profit'], ...rows.map((r) => [r.name, r.group || '', r.income, r.expense, r.profit])];
      break;
    }
    case 'income-by-customer':
    case 'purchases-by-vendor': {
      const kind = key === 'income-by-customer' ? 'customers' : 'vendors';
      const rows = incomeByContact(d, kind, from, to);
      body = (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>{kind === 'customers' ? 'Customer' : 'Vendor'}</th>
                <th className="r">{kind === 'customers' ? 'All income (invoiced)' : 'Purchases'}</th>
                <th className="r">{kind === 'customers' ? 'Paid income' : 'Paid'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/${kind === 'customers' ? 'sales/customers' : 'purchases/vendors'}/${r.id}`}>{r.name}</Link>
                  </td>
                  <td className="r">{money(r.total)}</td>
                  <td className="r">{money(r.paid)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="r">{money(rows.reduce((s, r) => s + r.total, 0))}</td>
                <td className="r">{money(rows.reduce((s, r) => s + r.paid, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      );
      csv = [['Name', 'Total', 'Paid'], ...rows.map((r) => [r.name, r.total, r.paid])];
      break;
    }
    case 'aged-receivables':
    case 'aged-payables': {
      single = true;
      subtitle = asOfLabel;
      const rows = aging(d, key === 'aged-receivables' ? 'receivable' : 'payable', to);
      const tot = (k: 'current' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90' | 'total') => round2(rows.reduce((s, r) => s + r[k], 0));
      body = (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>{key === 'aged-receivables' ? 'Customer' : 'Vendor'}</th>
                <th className="r">Not yet overdue</th>
                <th className="r">1–30 days</th>
                <th className="r">31–60 days</th>
                <th className="r">61–90 days</th>
                <th className="r">&gt; 90 days</th>
                <th className="r">Total unpaid</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.contactId}>
                  <td>{r.name}</td>
                  <td className="r">{money(r.current)}</td>
                  <td className="r">{money(r.d1_30)}</td>
                  <td className="r">{money(r.d31_60)}</td>
                  <td className="r">{money(r.d61_90)}</td>
                  <td className="r">{money(r.d90)}</td>
                  <td className="r strong">{money(r.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="r">{money(tot('current'))}</td>
                <td className="r">{money(tot('d1_30'))}</td>
                <td className="r">{money(tot('d31_60'))}</td>
                <td className="r">{money(tot('d61_90'))}</td>
                <td className="r">{money(tot('d90'))}</td>
                <td className="r">{money(tot('total'))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      );
      csv = [['Name', 'Current', '1-30', '31-60', '61-90', '>90', 'Total'], ...rows.map((r) => [r.name, r.current, r.d1_30, r.d31_60, r.d61_90, r.d90, r.total])];
      break;
    }
    case 'account-balances': {
      single = true;
      subtitle = asOfLabel;
      const bal = balances(d, to);
      const types: AccountType[] = ['asset', 'liability', 'equity', 'income', 'expense'];
      body = types.map((t) => {
        const accs = d.accounts.filter((a) => a.type === t);
        return (
          <div key={t}>
            <Row label={TYPE_LABEL[t]} cls="head" />
            {accs.map((a) => (
              <Row key={a.id} label={a.name} value={displayBalance(a, bal.get(a.id) || 0)} cls="indent" to={`/reports/account-transactions?account=${a.id}&to=${to}`} />
            ))}
          </div>
        );
      });
      csv = [['Type', 'Account', 'Balance'], ...d.accounts.map((a) => [a.type, a.name, displayBalance(a, bal.get(a.id) || 0)])];
      break;
    }
    case 'trial-balance': {
      single = true;
      subtitle = asOfLabel;
      const bal = balances(d, to);
      const rows = d.accounts.map((a) => ({ a, v: bal.get(a.id) || 0 })).filter((r) => Math.abs(r.v) > 0.004);
      const dr = round2(rows.filter((r) => r.v > 0).reduce((s, r) => s + r.v, 0));
      const cr = round2(-rows.filter((r) => r.v < 0).reduce((s, r) => s + r.v, 0));
      body = (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Account</th>
                <th>Type</th>
                <th className="r">Debit</th>
                <th className="r">Credit</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ a, v }) => (
                <tr key={a.id}>
                  <td>
                    <Link to={`/reports/account-transactions?account=${a.id}&to=${to}`}>{a.name}</Link>
                  </td>
                  <td className="muted">{TYPE_LABEL[a.type]}</td>
                  <td className="r">{v > 0 ? money(v) : ''}</td>
                  <td className="r">{v < 0 ? money(-v) : ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>Total</td>
                <td className="r">{money(dr)}</td>
                <td className="r">{money(cr)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      );
      if (Math.abs(dr - cr) > 0.01) extra = <div className="alert warn mb">Debits and credits differ by {money(dr - cr)}.</div>;
      csv = [['Account', 'Debit', 'Credit'], ...rows.map(({ a, v }) => [a.name, v > 0 ? v : '', v < 0 ? -v : ''])];
      break;
    }
    case 'account-transactions': {
      const accountId = sp.get('account') || d.accounts.find((a) => a.isPayment)?.id || d.accounts[0]?.id;
      const L = accountLedger(d, accountId!, from, to);
      extra = (
        <div className="toolbar no-print">
          <Field label="Account">
            <AccountSelect
              d={d}
              value={accountId}
              onChange={(v) => {
                const n = new URLSearchParams(sp);
                n.set('account', v);
                setSp(n, { replace: true });
              }}
            />
          </Field>
        </div>
      );
      subtitle = `${L.acc?.name ?? ''} · ${periodLabel}`;
      body = (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th className="hide-sm">Source</th>
                <th className="r">Debit</th>
                <th className="r">Credit</th>
                <th className="r">Balance</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td />
                <td className="strong">Starting balance</td>
                <td className="hide-sm" />
                <td />
                <td />
                <td className="r strong">{money(L.sign * L.start)}</td>
              </tr>
              {L.rows.map((r) => (
                <tr key={r.id}>
                  <td className="nowrap">{fmtDate(r.date)}</td>
                  <td>{sourceLink(r) ? <Link to={sourceLink(r)!}>{r.description}</Link> : r.description}</td>
                  <td className="hide-sm muted">{SOURCE_LABEL[r.source]}</td>
                  <td className="r">{r.amount > 0 ? money(r.amount) : ''}</td>
                  <td className="r">{r.amount < 0 ? money(-r.amount) : ''}</td>
                  <td className="r">{money(L.sign * r.balance)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td />
                <td>Ending balance</td>
                <td className="hide-sm" />
                <td className="r">{money(L.rows.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0))}</td>
                <td className="r">{money(-L.rows.filter((r) => r.amount < 0).reduce((s, r) => s + r.amount, 0))}</td>
                <td className="r">{money(L.sign * L.end)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      );
      csv = [['Date', 'Description', 'Source', 'Debit', 'Credit', 'Balance'], ...L.rows.map((r) => [r.date, r.description, SOURCE_LABEL[r.source], r.amount > 0 ? r.amount : '', r.amount < 0 ? -r.amount : '', L.sign * r.balance])];
      break;
    }
  }

  return (
    <div className="report">
      <PageHeader
        title={meta.title}
        sub={<Link to="/reports">← All reports</Link>}
        actions={
          <>
            <button className="btn" onClick={() => download(`${key}-${to}.csv`, toCSV(csv), 'text/csv')}>
              Export CSV
            </button>
            <button className="btn" onClick={() => window.print()}>
              Print / PDF
            </button>
          </>
        }
      />
      <div className="toolbar no-print">
        <DateRange from={from} to={to} onChange={setRange} fyStart={d.settings.fiscalYearStartMonth} single={single} />
      </div>
      {extra}
      <div className="card">
        <div className="card-head">
          <div>
            <h3>{d.settings.name}</h3>
            <div className="muted small">
              {meta.title} · {subtitle}
            </div>
          </div>
        </div>
        {body}
      </div>
    </div>
  );
}
