import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { BizData, JournalEntry, JournalLine, Transaction } from '../lib/types';
import { postings, rawBalance, displayBalance } from '../lib/ledger';
import { download, fmtDate, money, parseCSV, round2, toCSV, today, uid } from '../lib/utils';
import { AccountSelect, Badge, Empty, Field, Menu, Modal, PageHeader, PaymentAccountSelect, SearchInput, confirmAction, toast } from '../components/ui';

interface Row {
  key: string;
  kind: 'tx' | 'invoicePayment' | 'billPayment' | 'journal' | 'payroll';
  id: string;
  date: string;
  description: string;
  accountId?: string;
  amount: number;
  category: string;
  tx?: Transaction;
  link?: string;
  reviewed: boolean;
}

function buildRows(d: BizData): Row[] {
  const rows: Row[] = [];
  const acc = (id?: string) => d.accounts.find((a) => a.id === id)?.name ?? '';
  for (const t of d.transactions)
    rows.push({ key: 't' + t.id, kind: 'tx', id: t.id, date: t.date, description: t.description, accountId: t.accountId, amount: t.amount, category: t.categoryId ? acc(t.categoryId) : '', tx: t, reviewed: t.reviewed });
  for (const i of d.invoices) {
    if (i.status === 'void' || i.status === 'draft') continue;
    for (const p of i.payments)
      rows.push({ key: 'ip' + p.id, kind: 'invoicePayment', id: i.id, date: p.date, description: `Invoice payment ${i.number} – ${d.customers.find((c) => c.id === i.customerId)?.name ?? ''}`, accountId: p.accountId, amount: p.amount, category: 'Accounts Receivable', link: `/sales/invoices/${i.id}`, reviewed: true });
  }
  for (const b of d.bills)
    for (const p of b.payments)
      rows.push({ key: 'bp' + p.id, kind: 'billPayment', id: b.id, date: p.date, description: `Bill payment ${b.number} – ${d.vendors.find((v) => v.id === b.vendorId)?.name ?? ''}`, accountId: p.accountId, amount: -p.amount, category: 'Accounts Payable', link: `/purchases/bills/${b.id}`, reviewed: true });
  for (const j of d.journals) {
    const total = round2(j.lines.reduce((s, l) => s + (l.debit || 0), 0));
    rows.push({ key: 'j' + j.id, kind: 'journal', id: j.id, date: j.date, description: j.description, amount: total, category: 'Journal entry', reviewed: true });
  }
  for (const r of d.payrollRuns) {
    const net = round2(r.lines.reduce((s, l) => s + l.net, 0));
    rows.push({ key: 'p' + r.id, kind: 'payroll', id: r.id, date: r.payDate, description: `Payroll ${fmtDate(r.periodStart)} – ${fmtDate(r.periodEnd)}`, accountId: r.accountId, amount: -net, category: 'Payroll', link: `/payroll/runs/${r.id}`, reviewed: true });
  }
  return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function Transactions() {
  const d = useBiz();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { mutate, upsert } = useStore();
  const focus = sp.get('focus');
  const [account, setAccount] = useState(sp.get('account') || '');
  const [type, setType] = useState<'' | 'in' | 'out'>('');
  const [reviewed, setReviewed] = useState<'' | 'yes' | 'no'>('');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editTx, setEditTx] = useState<Transaction | null>(null);
  const [editJ, setEditJ] = useState<JournalEntry | null>(null);
  const [importing, setImporting] = useState(false);
  const [limit, setLimit] = useState(100);

  const all = useMemo(() => buildRows(d), [d]);
  const list = all.filter(
    (r) =>
      (!account || r.accountId === account || (r.kind === 'journal' && d.journals.find((j) => j.id === r.id)?.lines.some((l) => l.accountId === account))) &&
      (!type || (type === 'in' ? r.amount > 0 : r.amount < 0)) &&
      (!reviewed || (reviewed === 'yes' ? r.reviewed : !r.reviewed)) &&
      (!from || r.date >= from) &&
      (!to || r.date <= to) &&
      (r.description + ' ' + r.category).toLowerCase().includes(q.toLowerCase()),
  );
  const paymentAccounts = d.accounts.filter((a) => a.isPayment && !a.archived);
  const ps = postings(d);
  const unreviewed = all.filter((r) => !r.reviewed).length;

  const [newDir, setNewDir] = useState<'in' | 'out'>('out');
  const newTx = (dir: 'in' | 'out'): Transaction => {
    setNewDir(dir);
    return { id: uid(), date: today(), description: '', accountId: account || paymentAccounts[0]?.id || '', amount: 0, reviewed: true };
  };

  const bulk = (fn: (t: Transaction) => void) => {
    mutate((dd) => {
      for (const t of dd.transactions) if (selected.has(t.id)) fn(t);
    });
    setSelected(new Set());
  };

  const openRow = (r: Row) => {
    if (r.kind === 'tx' && r.tx) setEditTx(r.tx);
    else if (r.kind === 'journal') setEditJ(d.journals.find((j) => j.id === r.id) || null);
    else if (r.link) nav(r.link);
  };

  return (
    <div>
      <PageHeader
        title="Transactions"
        sub={unreviewed ? <span><Badge tone="warn">{unreviewed} to review</Badge></span> : undefined}
        actions={
          <>
            <button className="btn" onClick={() => setImporting(true)}>
              Upload bank statement
            </button>
            <Menu
              label="More ▾"
              items={[
                { label: 'Add journal entry', onClick: () => setEditJ({ id: uid(), date: today(), description: '', lines: [blankLine(), blankLine()] }) },
                {
                  label: 'Export CSV',
                  onClick: () => download('transactions.csv', toCSV([['Date', 'Description', 'Account', 'Category', 'Amount', 'Reviewed'], ...list.map((r) => [r.date, r.description, d.accounts.find((a) => a.id === r.accountId)?.name || '', r.category || 'Uncategorized', r.amount, r.reviewed ? 'yes' : 'no'])]), 'text/csv'),
                },
              ]}
            />
            <button className="btn" onClick={() => setEditTx(newTx('in'))}>
              Add income
            </button>
            <button className="btn primary" onClick={() => setEditTx(newTx('out'))}>
              Add expense
            </button>
          </>
        }
      />
      <div className="grid cols-4 mb">
        {paymentAccounts.slice(0, 4).map((a) => (
          <button key={a.id} className="card stat" style={{ textAlign: 'left', cursor: 'pointer', borderColor: account === a.id ? 'var(--brand)' : undefined, font: 'inherit' }} onClick={() => setAccount(account === a.id ? '' : a.id)}>
            <div className="label">{a.name}</div>
            <div className="value" style={{ fontSize: 20 }}>{money(displayBalance(a, rawBalance(ps, a.id)))}</div>
            <div className="hint">{a.type === 'liability' ? 'Balance owed' : 'Balance in books'}</div>
          </button>
        ))}
      </div>
      <div className="toolbar">
        <Field label="Account">
          <select value={account} onChange={(e) => setAccount(e.target.value)}>
            <option value="">All accounts</option>
            {d.accounts
              .filter((a) => a.isPayment)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Type">
          <select value={type} onChange={(e) => setType(e.target.value as '' | 'in' | 'out')}>
            <option value="">All</option>
            <option value="in">Deposits</option>
            <option value="out">Withdrawals</option>
          </select>
        </Field>
        <Field label="Status">
          <select value={reviewed} onChange={(e) => setReviewed(e.target.value as '' | 'yes' | 'no')}>
            <option value="">All</option>
            <option value="no">Not reviewed</option>
            <option value="yes">Reviewed</option>
          </select>
        </Field>
        <Field label="From">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <SearchInput value={q} onChange={setQ} placeholder="Search description or category" />
      </div>
      {selected.size > 0 && (
        <div className="alert row wrap mb">
          <strong>{selected.size} selected</strong>
          <span>Categorize as</span>
          <div style={{ minWidth: 200 }}>
            <AccountSelect d={d} value="" onChange={(id) => id && bulk((t) => (t.categoryId = id))} placeholder="Choose category…" />
          </div>
          <button className="btn sm" onClick={() => bulk((t) => (t.reviewed = true))}>
            Mark reviewed
          </button>
          <button className="btn sm" onClick={() => bulk((t) => (t.reviewed = false))}>
            Mark unreviewed
          </button>
          <button
            className="btn sm danger"
            onClick={() => {
              if (!confirmAction(`Delete ${selected.size} transactions?`)) return;
              mutate((dd) => {
                dd.transactions = dd.transactions.filter((t) => !selected.has(t.id));
              });
              setSelected(new Set());
            }}
          >
            Delete
          </button>
          <button className="btn sm ghost" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="💳" title="No transactions match">
            Add income or expenses manually, or upload a CSV bank statement.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="t responsive">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={list.filter((r) => r.kind === 'tx').length > 0 && list.filter((r) => r.kind === 'tx').every((r) => selected.has(r.id))}
                      onChange={(e) => setSelected(e.target.checked ? new Set(list.filter((r) => r.kind === 'tx').map((r) => r.id)) : new Set())}
                    />
                  </th>
                  <th>Date</th>
                  <th>Description</th>
                  <th className="hide-sm">Account</th>
                  <th className="hide-sm">Category</th>
                  <th className="r">Amount</th>
                  <th className="hide-sm">Reviewed</th>
                </tr>
              </thead>
              <tbody>
                {list.slice(0, limit).map((r) => (
                  <tr key={r.key} className={`click ${focus === r.id ? 'focus' : ''}`} onClick={() => openRow(r)}>
                    <td onClick={(e) => e.stopPropagation()}>
                      {r.kind === 'tx' && (
                        <input
                          type="checkbox"
                          aria-label="Select transaction"
                          checked={selected.has(r.id)}
                          onChange={(e) => {
                            const s = new Set(selected);
                            if (e.target.checked) s.add(r.id);
                            else s.delete(r.id);
                            setSelected(s);
                          }}
                        />
                      )}
                    </td>
                    <td className="nowrap">{fmtDate(r.date)}</td>
                    <td>
                      <div className="strong">{r.description || '(no description)'}</div>
                      {r.kind !== 'tx' && <div className="muted small">{r.kind === 'journal' ? 'Journal entry' : r.kind === 'payroll' ? 'Payroll run' : 'Linked payment'}</div>}
                    </td>
                    <td className="hide-sm">{d.accounts.find((a) => a.id === r.accountId)?.name || '—'}</td>
                    <td className="hide-sm" onClick={(e) => r.kind === 'tx' && e.stopPropagation()}>
                      {r.kind === 'tx' && r.tx ? (
                        <AccountSelect
                          d={d}
                          value={r.tx.categoryId}
                          allowEmpty
                          placeholder={r.amount >= 0 ? 'Uncategorized Income' : 'Uncategorized Expense'}
                          filter={(a) => a.id !== r.tx!.accountId}
                          onChange={(categoryId) => upsert('transactions', { ...r.tx!, categoryId: categoryId || undefined, reviewed: true })}
                        />
                      ) : (
                        <span className="muted">{r.category}</span>
                      )}
                    </td>
                    <td className={`r strong nowrap ${r.kind === 'journal' ? '' : r.amount >= 0 ? 'pos' : ''}`}>{money(r.amount)}</td>
                    <td className="hide-sm" onClick={(e) => e.stopPropagation()}>
                      {r.kind === 'tx' && r.tx ? (
                        <input type="checkbox" aria-label="Reviewed" checked={r.reviewed} onChange={(e) => upsert('transactions', { ...r.tx!, reviewed: e.target.checked })} />
                      ) : (
                        <span className="muted">✓</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length > limit && (
              <div className="card-pad r">
                <button className="btn" onClick={() => setLimit(limit + 200)}>
                  Show more ({list.length - limit} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {editTx && <TransactionForm initial={editTx} defaultDir={newDir} onClose={() => setEditTx(null)} />}
      {editJ && <JournalForm initial={editJ} onClose={() => setEditJ(null)} />}
      {importing && <ImportModal onClose={() => setImporting(false)} defaultAccount={account || paymentAccounts[0]?.id} />}
    </div>
  );
}

function TransactionForm({ initial, onClose, defaultDir }: { initial: Transaction; onClose: () => void; defaultDir: 'in' | 'out' }) {
  const d = useBiz();
  const { upsert, remove } = useStore();
  const isNew = !d.transactions.some((t) => t.id === initial.id);
  const [t, setT] = useState<Transaction>(initial);
  const [dir, setDir] = useState<'in' | 'out'>(initial.amount < 0 ? 'out' : initial.amount > 0 ? 'in' : defaultDir);
  const [amt, setAmt] = useState(Math.abs(initial.amount) || 0);
  const set = (p: Partial<Transaction>) => setT((x) => ({ ...x, ...p }));
  const save = () => {
    if (!t.accountId) return toast('Choose an account');
    if (!(amt > 0)) return toast('Enter an amount');
    upsert('transactions', { ...t, amount: round2(dir === 'in' ? amt : -amt), reviewed: true });
    toast('Transaction saved');
    onClose();
  };
  const isTransfer = !!d.accounts.find((a) => a.id === t.categoryId)?.isPayment;
  return (
    <Modal
      title={isNew ? (dir === 'in' ? 'Add income' : 'Add expense') : 'Edit transaction'}
      onClose={onClose}
      wide
      footer={
        <>
          {!isNew && (
            <button
              className="btn danger"
              onClick={() => {
                if (confirmAction('Delete this transaction?')) {
                  remove('transactions', t.id);
                  onClose();
                }
              }}
            >
              Delete
            </button>
          )}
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
        <Field label="Date">
          <input type="date" value={t.date} onChange={(e) => set({ date: e.target.value })} />
        </Field>
        <Field label="Description">
          <input value={t.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label="Account">
          <PaymentAccountSelect d={d} value={t.accountId} onChange={(accountId) => set({ accountId })} />
        </Field>
        <Field label="Type">
          <select value={dir} onChange={(e) => setDir(e.target.value as 'in' | 'out')}>
            <option value="in">Deposit (money in)</option>
            <option value="out">Withdrawal (money out)</option>
          </select>
        </Field>
        <Field label="Amount">
          <input type="number" step="0.01" inputMode="decimal" min="0" value={amt} onChange={(e) => setAmt(Number(e.target.value))} />
        </Field>
        <Field label="Category" hint={isTransfer ? 'Transfer between your own accounts' : 'Pick another payment account to record a transfer'}>
          <AccountSelect d={d} value={t.categoryId} allowEmpty placeholder={dir === 'in' ? 'Uncategorized Income' : 'Uncategorized Expense'} filter={(a) => a.id !== t.accountId} onChange={(c) => set({ categoryId: c || undefined })} />
        </Field>
        {dir === 'in' ? (
          <Field label="Customer">
            <select value={t.customerId || ''} onChange={(e) => set({ customerId: e.target.value || undefined, vendorId: undefined })}>
              <option value="">—</option>
              {d.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Vendor">
            <select value={t.vendorId || ''} onChange={(e) => set({ vendorId: e.target.value || undefined, customerId: undefined })}>
              <option value="">—</option>
              {d.vendors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {d.taxes.length > 0 && !isTransfer && (
          <Field label="Sales tax (included in amount)">
            <div className="row wrap">
              {d.taxes.map((x) => (
                <label key={x.id} className="check">
                  <input type="checkbox" checked={!!t.taxIds?.includes(x.id)} onChange={(e) => set({ taxIds: e.target.checked ? [...(t.taxIds || []), x.id] : (t.taxIds || []).filter((y) => y !== x.id) })} />
                  {x.abbreviation} {x.rate}%
                </label>
              ))}
            </div>
          </Field>
        )}
        <Field label="Notes" className="full">
          <textarea value={t.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

const blankLine = (): JournalLine => ({ id: uid(), accountId: '', debit: 0, credit: 0 });

export function JournalForm({ initial, onClose }: { initial: JournalEntry; onClose: () => void }) {
  const d = useBiz();
  const { upsert, remove } = useStore();
  const isNew = !d.journals.some((j) => j.id === initial.id);
  const [j, setJ] = useState<JournalEntry>(structuredClone(initial));
  const setLine = (i: number, p: Partial<JournalLine>) => setJ((x) => ({ ...x, lines: x.lines.map((l, k) => (k === i ? { ...l, ...p } : l)) }));
  const dr = round2(j.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0));
  const cr = round2(j.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0));
  return (
    <Modal
      title={isNew ? 'New journal entry' : 'Edit journal entry'}
      onClose={onClose}
      wide
      footer={
        <>
          {!isNew && (
            <button className="btn danger" onClick={() => confirmAction('Delete journal entry?') && (remove('journals', j.id), onClose())}>
              Delete
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (dr !== cr) return toast('Debits must equal credits');
              if (dr === 0) return toast('Enter amounts');
              if (j.lines.some((l) => (l.debit || l.credit) && !l.accountId)) return toast('Every line needs an account');
              upsert('journals', { ...j, lines: j.lines.filter((l) => l.debit || l.credit) });
              toast('Journal entry saved');
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="form-grid mb">
        <Field label="Date">
          <input type="date" value={j.date} onChange={(e) => setJ({ ...j, date: e.target.value })} />
        </Field>
        <Field label="Description">
          <input value={j.description} onChange={(e) => setJ({ ...j, description: e.target.value })} />
        </Field>
      </div>
      <div className="table-wrap">
        <table className="t items-table">
          <thead>
            <tr>
              <th>Account</th>
              <th>Line description</th>
              <th className="r">Debit</th>
              <th className="r">Credit</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {j.lines.map((l, i) => (
              <tr key={l.id}>
                <td style={{ minWidth: 180 }}>
                  <AccountSelect d={d} value={l.accountId} onChange={(accountId) => setLine(i, { accountId })} />
                </td>
                <td>
                  <input value={l.description || ''} onChange={(e) => setLine(i, { description: e.target.value })} />
                </td>
                <td style={{ width: 120 }}>
                  <input type="number" step="0.01" value={l.debit || ''} onChange={(e) => setLine(i, { debit: Number(e.target.value), credit: 0 })} />
                </td>
                <td style={{ width: 120 }}>
                  <input type="number" step="0.01" value={l.credit || ''} onChange={(e) => setLine(i, { credit: Number(e.target.value), debit: 0 })} />
                </td>
                <td>
                  <button className="btn ghost icon" aria-label="Remove line" onClick={() => setJ({ ...j, lines: j.lines.filter((_, k) => k !== i) })}>
                    🗑
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>
                <button className="btn sm" onClick={() => setJ({ ...j, lines: [...j.lines, blankLine()] })}>
                  + Add line
                </button>
              </td>
              <td className="r">{money(dr)}</td>
              <td className="r">{money(cr)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {dr !== cr && <div className="alert warn mt">Out of balance by {money(Math.abs(dr - cr))}</div>}
    </Modal>
  );
}

// ---------- CSV import ----------
function parseDate(s: string, fmt: 'auto' | 'mdy' | 'dmy'): string | null {
  s = s.trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    let a = Number(m[1]);
    let b = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    let month = a;
    let day = b;
    if (fmt === 'dmy' || (fmt === 'auto' && a > 12)) {
      month = b;
      day = a;
    }
    if (month > 12) [month, day] = [day, month];
    a = month;
    b = day;
    return `${y}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
  }
  const dt = new Date(s);
  if (!isNaN(dt.getTime())) return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  return null;
}
const parseAmount = (s: string) => {
  if (!s) return 0;
  const neg = /^\(.*\)$/.test(s.trim()) || s.trim().startsWith('-');
  const v = Number(s.replace(/[^0-9.]/g, ''));
  return neg ? -v : v;
};

function ImportModal({ onClose, defaultAccount }: { onClose: () => void; defaultAccount?: string }) {
  const d = useBiz();
  const mutate = useStore((s) => s.mutate);
  const [accountId, setAccountId] = useState(defaultAccount || '');
  const [rows, setRows] = useState<string[][]>([]);
  const [hasHeader, setHasHeader] = useState(true);
  const [map, setMap] = useState({ date: 0, desc: 1, amount: 2, debit: -1, credit: -1 });
  const [dateFmt, setDateFmt] = useState<'auto' | 'mdy' | 'dmy'>('auto');

  const load = (text: string) => {
    const r = parseCSV(text);
    setRows(r);
    if (r.length) {
      const h = r[0].map((x) => x.toLowerCase());
      const find = (...keys: string[]) => h.findIndex((c) => keys.some((k) => c.includes(k)));
      const date = find('date');
      const desc = find('desc', 'memo', 'payee', 'name', 'details');
      const amount = find('amount');
      const debit = find('debit', 'withdraw');
      const credit = find('credit', 'deposit');
      setHasHeader(date >= 0 || desc >= 0);
      setMap({ date: Math.max(0, date), desc: desc >= 0 ? desc : 1, amount, debit: amount >= 0 ? -1 : debit, credit: amount >= 0 ? -1 : credit });
    }
  };
  const data = hasHeader ? rows.slice(1) : rows;
  const cols = rows[0]?.length || 0;
  const colName = (i: number) => (hasHeader ? rows[0]?.[i] : `Column ${i + 1}`) || `Column ${i + 1}`;

  // simple rule learning: reuse the category of the most recent transaction with a similar description
  const guess = (desc: string) => {
    const key = desc.toLowerCase().replace(/[^a-z ]/g, '').trim().split(/\s+/).slice(0, 2).join(' ');
    if (!key) return undefined;
    const hit = [...d.transactions].reverse().find((t) => t.categoryId && t.description.toLowerCase().replace(/[^a-z ]/g, '').trim().startsWith(key));
    return hit?.categoryId;
  };

  const parsed = data
    .map((r) => {
      const date = parseDate(r[map.date] || '', dateFmt);
      const description = (r[map.desc] || '').trim();
      let amount = 0;
      if (map.amount >= 0) amount = parseAmount(r[map.amount] || '');
      else amount = parseAmount(r[map.credit] || '') - Math.abs(parseAmount(r[map.debit] || ''));
      return { date, description, amount: round2(amount) };
    })
    .filter((r) => r.date && r.amount !== 0);

  const doImport = () => {
    if (!accountId) return toast('Choose the account these transactions belong to');
    const existing = new Set(d.transactions.filter((t) => t.accountId === accountId).map((t) => `${t.date}|${t.amount}|${t.description}`));
    let added = 0;
    let dupes = 0;
    mutate((dd) => {
      for (const r of parsed) {
        const k = `${r.date}|${r.amount}|${r.description}`;
        if (existing.has(k)) {
          dupes++;
          continue;
        }
        dd.transactions.push({ id: uid(), date: r.date!, description: r.description, amount: r.amount, accountId, categoryId: guess(r.description), reviewed: false, importedFrom: 'csv' });
        added++;
      }
    });
    toast(`Imported ${added} transactions${dupes ? `, skipped ${dupes} duplicates` : ''}`);
    onClose();
  };

  return (
    <Modal
      title="Upload a bank statement (CSV)"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!parsed.length} onClick={doImport}>
            Import {parsed.length} transactions
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="form-grid">
          <Field label="Import into account">
            <PaymentAccountSelect d={d} value={accountId} onChange={setAccountId} />
          </Field>
          <Field label="CSV file">
            <input type="file" accept=".csv,text/csv" onChange={async (e) => e.target.files?.[0] && load(await e.target.files[0].text())} />
          </Field>
        </div>
        <Field label="…or paste CSV text">
          <textarea placeholder={'Date,Description,Amount\n2026-01-03,Coffee shop,-4.50'} onChange={(e) => load(e.target.value)} />
        </Field>
        {rows.length > 0 && (
          <>
            <div className="form-grid">
              <label className="check">
                <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} /> First row is a header
              </label>
              <Field label="Date format">
                <select value={dateFmt} onChange={(e) => setDateFmt(e.target.value as 'auto' | 'mdy' | 'dmy')}>
                  <option value="auto">Auto-detect</option>
                  <option value="mdy">MM/DD/YYYY</option>
                  <option value="dmy">DD/MM/YYYY</option>
                </select>
              </Field>
              {(['date', 'desc', 'amount', 'debit', 'credit'] as const).map((k) => (
                <Field key={k} label={{ date: 'Date column', desc: 'Description column', amount: 'Amount column (signed)', debit: 'Withdrawal column', credit: 'Deposit column' }[k]}>
                  <select value={map[k]} onChange={(e) => setMap({ ...map, [k]: Number(e.target.value) })}>
                    {k !== 'date' && k !== 'desc' && <option value={-1}>— not used —</option>}
                    {Array.from({ length: cols }, (_, i) => (
                      <option key={i} value={i}>
                        {colName(i)}
                      </option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
            <div className="table-wrap card">
              <table className="t">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Description</th>
                    <th className="r">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.slice(0, 8).map((r, i) => (
                    <tr key={i}>
                      <td>{r.date}</td>
                      <td>{r.description}</td>
                      <td className="r">{money(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {parsed.length > 8 && <div className="card-pad muted small">…and {parsed.length - 8} more</div>}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
