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
  tagComparison,
  payrollSummary,
  contractorPayments,
  customerCredits,
  salesTaxReport,
  sourceLink,
  type Section,
} from '../lib/ledger';
import { download, fiscalYearRange, fmtDate, formatAddress, money, round2, toCSV, today } from '../lib/utils';
import { AccountSelect, Badge, DateRange, Empty, Field, PageHeader } from '../components/ui';

const GROUPS: { name: string; desc: string }[] = [
  { name: 'Financial Statements', desc: 'Get a clear picture of how your business is doing. Use these core statements to understand your financial health.' },
  { name: 'Taxes', desc: 'A detailed look at the taxes you owe, based on sales taxes collected and paid, and payments to contractors.' },
  { name: 'Payroll', desc: 'Track payroll costs, including employee wages, deductions and your payroll tax liabilities.' },
  { name: 'Tags', desc: 'Go beyond your standard statements. Use transaction tags for simple project-based accounting, to find the true profitability of any project, client or location.' },
  { name: 'Customers', desc: 'Identify your highest value customers, track late payers, and stay on top of credits and amounts due.' },
  { name: 'Vendors', desc: 'Track where your money goes, and how much you owe to vendors.' },
  { name: 'Detailed Reporting', desc: "Dig into the details of your business's transactions, balances and accounts." },
];

const REPORTS: { key: string; title: string; desc: string; group: string }[] = [
  { key: 'profit-and-loss', title: 'Profit & Loss (Income Statement)', desc: 'Your income, expenses, and net profit over a period.', group: 'Financial Statements' },
  { key: 'balance-sheet', title: 'Balance Sheet', desc: 'A snapshot of what you own (assets), owe (liabilities) and equity on a date.', group: 'Financial Statements' },
  { key: 'cash-flow', title: 'Cash Flow', desc: 'Cash coming in and going out, by operating, investing and financing activity.', group: 'Financial Statements' },
  { key: 'sales-tax', title: 'Sales Tax Report', desc: 'Taxes collected on sales and paid on purchases, to prepare tax returns and see what you owe.', group: 'Taxes' },
  { key: 'contractors-1099', title: 'Contractor Payments (1099)', desc: 'Totals paid to vendors marked as 1099 contractors, to prepare 1099-NEC forms.', group: 'Taxes' },
  { key: 'payroll', title: 'Payroll Reports', desc: 'Wages and taxes per employee, plus benefits and deductions withheld from regular wages.', group: 'Payroll' },
  { key: 'profit-by-tag', title: 'Tag Comparison (Profit & Loss by Tag)', desc: 'A side-by-side comparison of income and expenses for the tags you choose.', group: 'Tags' },
  { key: 'income-by-customer', title: 'Income by Customer', desc: 'Invoiced and paid income for every customer.', group: 'Customers' },
  { key: 'aged-receivables', title: 'Aged Receivables', desc: 'Unpaid and overdue invoices for the last 30, 60, and 90+ days.', group: 'Customers' },
  { key: 'customer-credits', title: 'Customer Credits', desc: 'Overpayments and other customer money held on account.', group: 'Customers' },
  { key: 'purchases-by-vendor', title: 'Purchases by Vendor', desc: 'Purchases and bills for every vendor.', group: 'Vendors' },
  { key: 'aged-payables', title: 'Aged Payables', desc: 'Unpaid and overdue bills for the last 30, 60, and 90+ days.', group: 'Vendors' },
  { key: 'account-balances', title: 'Account Balances', desc: 'Summary view of balances and activity for all accounts.', group: 'Detailed Reporting' },
  { key: 'trial-balance', title: 'Trial Balance', desc: 'Debit and credit balances for every account on one day — they must match.', group: 'Detailed Reporting' },
  { key: 'account-transactions', title: 'Account Transactions (General Ledger)', desc: 'Every transaction in every account, with a running balance.', group: 'Detailed Reporting' },
];

export function ReportsIndex() {
  return (
    <div>
      <PageHeader title="Reports" sub="Get the clearest picture of how your business is doing." />
      <div className="stack">
        {GROUPS.map((g) => (
          <div key={g.name} className="card report-group">
            <div className="card-pad">
              <h2 style={{ fontSize: 18 }}>{g.name}</h2>
              <div className="muted small mt-s">{g.desc}</div>
            </div>
            <div>
              {REPORTS.filter((r) => r.group === g.name).map((r) => (
                <Link key={r.key} to={`/reports/${r.key}`} className="report-link">
                  <span>
                    <span className="strong" style={{ color: 'var(--brand-600)' }}>
                      {r.title}
                    </span>
                    <span className="muted small" style={{ display: 'block' }}>
                      {r.desc}
                    </span>
                  </span>
                  <span aria-hidden>›</span>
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
  const [range, setRange] = useState({ from: sp.get('from') || fy.from, to: sp.get('to') || (key === 'balance-sheet' || key?.startsWith('aged') || key === 'account-balances' || key === 'trial-balance' || key === 'customer-credits' ? today() : fy.to) });
  const [tagSel, setTagSel] = useState<string[] | null>(null);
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
      const totals = profitByTag(d, from, to);
      const all = totals.map((r) => r.id);
      const sel = (tagSel ?? all.slice(0, 6)).filter((x) => all.includes(x));
      const cmp = tagComparison(d, from, to, sel);
      const name = (id: string) => {
        const r = totals.find((x) => x.id === id)!;
        return `${r.group ? `${r.group}: ` : ''}${r.name}`;
      };
      const sum = (tag: string, accs: { id: string }[]) => round2(accs.reduce((x, a) => x + cmp.cell(tag, a.id), 0));
      extra = (
        <Field label="Tags to compare" className="full">
          <div className="row wrap" style={{ gap: 6 }}>
            {totals.map((r) => {
              const on = sel.includes(r.id);
              return (
                <button key={r.id} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setTagSel(on ? sel.filter((x) => x !== r.id) : [...sel, r.id])}>
                  {on ? '✓ ' : '+ '}
                  {name(r.id)}
                </button>
              );
            })}
          </div>
        </Field>
      );
      const block = (title: string, accs: typeof cmp.income) => (
        <>
          <tr className="report-head-row">
            <td colSpan={sel.length + 1} className="strong">
              {title}
            </td>
          </tr>
          {accs.map((a) => (
            <tr key={a.id}>
              <td style={{ paddingLeft: 24 }}>{a.name}</td>
              {sel.map((t) => (
                <td key={t} className="r">
                  {money(cmp.cell(t, a.id))}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <td className="strong">Total {title.toLowerCase()}</td>
            {sel.map((t) => (
              <td key={t} className="r strong">
                {money(sum(t, accs))}
              </td>
            ))}
          </tr>
        </>
      );
      body = !sel.length ? (
        <Empty title="Choose at least one tag to compare" />
      ) : (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Account</th>
                {sel.map((t) => (
                  <th key={t} className="r">
                    {name(t)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block('Income', cmp.income)}
              {block('Expenses', cmp.expense)}
            </tbody>
            <tfoot>
              <tr>
                <td>Net profit</td>
                {sel.map((t) => (
                  <td key={t} className="r">
                    {money(round2(sum(t, cmp.income) - sum(t, cmp.expense)))}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
          <p className="muted small" style={{ padding: '10px 14px', margin: 0 }}>
            A transaction with several tags counts fully under each of them, so columns can add up to more than your total profit.
          </p>
        </div>
      );
      csv = [
        ['Account', ...sel.map(name)],
        ...cmp.income.map((a) => [a.name, ...sel.map((t) => cmp.cell(t, a.id))]),
        ['Total income', ...sel.map((t) => sum(t, cmp.income))],
        ...cmp.expense.map((a) => [a.name, ...sel.map((t) => cmp.cell(t, a.id))]),
        ['Total expenses', ...sel.map((t) => sum(t, cmp.expense))],
        ['Net profit', ...sel.map((t) => round2(sum(t, cmp.income) - sum(t, cmp.expense)))],
      ];
      break;
    }
    case 'payroll': {
      const rows = payrollSummary(d, from, to);
      const tot = (k: 'gross' | 'withholding' | 'deductions' | 'employerTax' | 'net' | 'cost') => round2(rows.reduce((x, r) => x + r[k], 0));
      body = !rows.length ? (
        <Empty title="No payroll in this period" />
      ) : (
        <>
          <h3 className="card-pad" style={{ paddingBottom: 0 }}>Wages and taxes</h3>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th className="r">Gross pay</th>
                  <th className="r">Employee taxes withheld</th>
                  <th className="r">Employer taxes</th>
                  <th className="r">Net pay</th>
                  <th className="r">Total cost</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {r.name}
                      <div className="muted small">
                        {r.runs} pay run{r.runs === 1 ? '' : 's'}
                        {r.hours ? ` · ${r.hours} hours` : ''}
                      </div>
                    </td>
                    <td className="r">{money(r.gross)}</td>
                    <td className="r">{money(r.withholding)}</td>
                    <td className="r">{money(r.employerTax)}</td>
                    <td className="r">{money(r.net)}</td>
                    <td className="r strong">{money(r.cost)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="r">{money(tot('gross'))}</td>
                  <td className="r">{money(tot('withholding'))}</td>
                  <td className="r">{money(tot('employerTax'))}</td>
                  <td className="r">{money(tot('net'))}</td>
                  <td className="r">{money(tot('cost'))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <h3 className="card-pad" style={{ paddingBottom: 0 }}>Benefits and deductions</h3>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th className="r">Deducted from wages</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td className="r">{money(r.deductions)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="r">{money(tot('deductions'))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="muted small" style={{ padding: '10px 14px', margin: 0 }}>
            Taxes owed to tax agencies (withheld plus employer taxes): <strong>{money(round2(tot('withholding') + tot('employerTax')))}</strong>. The unpaid balance is in the Payroll Liabilities account on your balance sheet.
          </p>
        </>
      );
      csv = [['Employee', 'Gross', 'Withheld', 'Deductions', 'Employer taxes', 'Net', 'Total cost'], ...rows.map((r) => [r.name, r.gross, r.withholding, r.deductions, r.employerTax, r.net, r.cost])];
      break;
    }
    case 'contractors-1099': {
      const rows = contractorPayments(d, from, to);
      body = !rows.length ? (
        <Empty title="No contractors yet">Mark a vendor as an “Independent contractor (1099)” in Purchases → Vendors.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Contractor</th>
                <th className="hide-sm">Address</th>
                <th className="r">Paid in period</th>
                <th>1099-NEC</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/purchases/vendors/${r.id}`}>{r.name}</Link>
                  </td>
                  <td className="muted small hide-sm">{formatAddress(r.address).join(', ') || 'Missing — add it to the vendor'}</td>
                  <td className="r strong">{money(r.total)}</td>
                  <td>{r.total >= 600 ? <Badge tone="warn">Likely required</Badge> : <span className="muted small">Under $600</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small" style={{ padding: '10px 14px', margin: 0 }}>
            US businesses generally file a 1099-NEC for each contractor paid $600 or more in a calendar year. Card and payment-app payments are reported by the processor instead (that's Form 1099-K). Check the current rules with your accountant.
          </p>
        </div>
      );
      csv = [['Contractor', 'Address', 'Paid'], ...rows.map((r) => [r.name, formatAddress(r.address).join(', '), r.total])];
      break;
    }
    case 'customer-credits': {
      single = true;
      subtitle = asOfLabel;
      const rows = customerCredits(d, to);
      body = !rows.length ? (
        <Empty title="No customer credits">Credits appear when a customer pays more than an invoice total.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Customer</th>
                <th>From invoices</th>
                <th className="r">Credit</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/sales/customers/${r.id}`}>{r.name}</Link>
                  </td>
                  <td className="muted">{r.invoices.join(', ')}</td>
                  <td className="r strong">{money(r.credit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      csv = [['Customer', 'Invoices', 'Credit'], ...rows.map((r) => [r.name, r.invoices.join(' '), r.credit])];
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
