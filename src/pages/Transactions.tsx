import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import { parseOFX } from '../lib/ofx';
import type { BizData, JournalEntry, JournalLine, Rule, RuleOp, Transaction, TransactionSplit } from '../lib/types';
import { AttachmentsField } from '../components/DocExtras';
import { applyRules } from '../lib/rules';
import { postings, rawBalance, displayBalance } from '../lib/ledger';
import { download, fmtDate, money, parseCSV, round2, toCSV, today, uid } from '../lib/utils';
import { AccountSelect, Badge, Empty, Field, Menu, Modal, PageHeader, PaymentAccountSelect, SearchInput, TagPicker, confirmAction, toast } from '../components/ui';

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
  tagIds?: string[];
}

function buildRows(d: BizData): Row[] {
  const rows: Row[] = [];
  const acc = (id?: string) => d.accounts.find((a) => a.id === id)?.name ?? '';
  for (const t of d.transactions)
    rows.push({ key: 't' + t.id, kind: 'tx', id: t.id, date: t.date, description: t.description, accountId: t.accountId, amount: t.amount, category: t.splits && t.splits.length > 1 ? `Split (${t.splits.length} categories)` : t.categoryId ? acc(t.categoryId) : '', tx: t, reviewed: t.reviewed, tagIds: t.tagIds });
  for (const i of d.invoices) {
    if (i.status === 'void' || i.status === 'draft') continue;
    for (const p of i.payments)
      rows.push({ key: 'ip' + p.id, kind: 'invoicePayment', id: i.id, date: p.date, description: `Invoice payment ${i.number} – ${d.customers.find((c) => c.id === i.customerId)?.name ?? ''}`, accountId: p.accountId, amount: p.amount, category: `Invoice #${i.number} | Payment from ${d.customers.find((c) => c.id === i.customerId)?.name ?? ''}`, link: `/sales/invoices/${i.id}`, reviewed: true, tagIds: i.tagIds });
  }
  for (const b of d.bills)
    for (const p of b.payments)
      rows.push({ key: 'bp' + p.id, kind: 'billPayment', id: b.id, date: p.date, description: `Bill payment ${b.number} – ${d.vendors.find((v) => v.id === b.vendorId)?.name ?? ''}`, accountId: p.accountId, amount: -p.amount, category: `Bill #${b.number} | Payment to ${d.vendors.find((v) => v.id === b.vendorId)?.name ?? ''}`, link: `/purchases/bills/${b.id}`, reviewed: true, tagIds: b.tagIds });
  for (const j of d.journals) {
    const total = round2(j.lines.reduce((s, l) => s + (l.debit || 0), 0));
    rows.push({ key: 'j' + j.id, kind: 'journal', id: j.id, date: j.date, description: j.description, amount: total, category: 'Journal entry', reviewed: true, tagIds: j.tagIds });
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
  const [sp, setSp] = useSearchParams();
  const { mutate, upsert, remove } = useStore();
  const focus = sp.get('focus');
  const [account, setAccount] = useState(sp.get('account') || '');
  const [type, setType] = useState<'' | 'in' | 'out'>('');
  const [reviewed, setReviewed] = useState<'' | 'yes' | 'no'>('');
  const [category, setCategory] = useState('');
  const [tag, setTag] = useState(sp.get('tag') || '');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<'dateDesc' | 'dateAsc' | 'amtDesc' | 'amtAsc'>('dateDesc');
  const [showFilters, setShowFilters] = useState(false);
  const [showRec, setShowRec] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editTx, setEditTx] = useState<Transaction | null>(null);
  const [editJ, setEditJ] = useState<JournalEntry | null>(null);
  const [importing, setImporting] = useState(false);
  const [rules, setRules] = useState(false);
  const [limit, setLimit] = useState(100);
  const [newDir, setNewDir] = useState<'in' | 'out'>('out');

  const all = useMemo(() => buildRows(d), [d]);
  const reconciledKeys = useMemo(() => {
    const s = new Set<string>();
    for (const r of d.reconciliations) if (r.completed) for (const k of r.clearedIds) s.add(k.split(':').slice(0, 2).join(':'));
    return s;
  }, [d]);
  const isReconciled = (r: Row) => reconciledKeys.has(`${r.kind === 'tx' ? 'transaction' : r.kind}:${r.id}`);
  const filtersActive = [type, reviewed, category, tag, from, to].filter(Boolean).length;
  const list = all
    .filter(
      (r) =>
        (!account || r.accountId === account || (r.kind === 'journal' && d.journals.find((j) => j.id === r.id)?.lines.some((l) => l.accountId === account))) &&
        (!type || (type === 'in' ? r.amount > 0 : r.amount < 0)) &&
        (!reviewed || (reviewed === 'yes' ? r.reviewed : !r.reviewed)) &&
        (!category || (category === '__uncat' ? r.kind === 'tx' && !r.tx?.categoryId && !(r.tx?.splits && r.tx.splits.length > 1) : r.tx?.categoryId === category)) &&
        (!tag || r.tagIds?.includes(tag)) &&
        (!from || r.date >= from) &&
        (!to || r.date <= to) &&
        (r.description + ' ' + r.category + ' ' + Math.abs(r.amount).toFixed(2)).toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) => {
      switch (sort) {
        case 'dateAsc':
          return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
        case 'amtDesc':
          return Math.abs(b.amount) - Math.abs(a.amount);
        case 'amtAsc':
          return Math.abs(a.amount) - Math.abs(b.amount);
        default:
          return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
      }
    });
  const paymentAccounts = d.accounts.filter((a) => a.isPayment && !a.archived);
  const ps = postings(d);
  const balanceOf = (id: string) => {
    const a = d.accounts.find((x) => x.id === id)!;
    return displayBalance(a, rawBalance(ps, id));
  };
  const totalCash = round2(paymentAccounts.reduce((s, a) => s + (a.type === 'asset' ? balanceOf(a.id) : -balanceOf(a.id)), 0));
  const unreviewed = all.filter((r) => !r.reviewed).length;

  const newTx = (dir: 'in' | 'out'): Transaction => {
    setNewDir(dir);
    return { id: uid(), date: today(), description: '', accountId: account || paymentAccounts[0]?.id || '', amount: 0, reviewed: true };
  };
  const want = sp.get('new');
  useEffect(() => {
    if (!want) return;
    if (want === 'journal') setEditJ({ id: uid(), date: today(), description: '', lines: [blankLine(), blankLine()] });
    else setEditTx(newTx(want === 'income' ? 'in' : 'out'));
    setSp((p) => {
      p.delete('new');
      return p;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);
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
  const applyAllRules = () => {
    let n = 0;
    mutate((dd) => {
      for (const t of dd.transactions) if (!t.reviewed && applyRules(dd, t)) n++;
    });
    toast(n ? `Rules updated ${n} transactions` : 'No unreviewed transactions matched your rules');
  };
  const txSelectable = list.filter((r) => r.kind === 'tx');

  return (
    <div>
      <PageHeader
        title="Transactions"
        sub={unreviewed ? <Badge tone="warn">{unreviewed} to review</Badge> : undefined}
        actions={
          <>
            <Menu
              label="Add transaction ▾"
              items={[
                { label: 'Add deposit', onClick: () => setEditTx(newTx('in')) },
                { label: 'Add withdrawal', onClick: () => setEditTx(newTx('out')) },
                { label: 'Scan receipt', onClick: () => nav('/purchases/receipts') },
                { label: 'Add journal entry', onClick: () => setEditJ({ id: uid(), date: today(), description: '', lines: [blankLine(), blankLine()] }) },
              ]}
            />
            <Menu
              label="More ▾"
              items={[
                { label: 'Upload a bank statement (CSV / OFX / QFX)', onClick: () => setImporting(true) },
                { label: 'Reconcile an account', onClick: () => nav('/accounting/reconciliation') },
                {
                  label: 'Export CSV',
                  onClick: () => download('transactions.csv', toCSV([['Date', 'Description', 'Account', 'Category', 'Amount', 'Reviewed', 'Tags'], ...list.map((r) => [r.date, r.description, d.accounts.find((a) => a.id === r.accountId)?.name || '', r.category || 'Uncategorized', r.amount, r.reviewed ? 'yes' : 'no', (r.tagIds || []).map((t) => d.tags.find((x) => x.id === t)?.name).join('; ')])]), 'text/csv'),
                },
              ]}
            />
          </>
        }
      />
      <div className="grid cols-2 mb" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr)' }}>
        <div className="card" style={{ padding: '10px 14px' }}>
          <select aria-label="Account" value={account} onChange={(e) => setAccount(e.target.value)} style={{ border: 0, fontWeight: 600, fontSize: 15 }}>
            <option value="">All accounts — {money(totalCash)}</option>
            {paymentAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.mask ? ` ${a.mask}` : ''} — {money(balanceOf(a.id))}
              </option>
            ))}
          </select>
        </div>
        <label className="card row between" style={{ padding: '10px 14px', cursor: 'pointer' }}>
          <span className="strong">⚖ Reconciliation status</span>
          <input type="checkbox" role="switch" className="switch" checked={showRec} onChange={(e) => setShowRec(e.target.checked)} />
        </label>
      </div>
      <div className="card" style={{ padding: '10px 12px', marginBottom: 10 }}>
        <div className="row wrap between" style={{ gap: 8 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            <label className="check">
              <input
                type="checkbox"
                aria-label="Select all"
                checked={txSelectable.length > 0 && txSelectable.every((r) => selected.has(r.id))}
                onChange={(e) => setSelected(e.target.checked ? new Set(txSelectable.map((r) => r.id)) : new Set())}
              />
              {selected.size ? `${selected.size} selected` : 'Select all'}
            </label>
            {selected.size > 0 && (
              <>
                <div style={{ minWidth: 190 }}>
                  <AccountSelect d={d} value="" onChange={(id) => id && bulk((t) => ((t.categoryId = id), (t.splits = undefined), (t.reviewed = true)))} placeholder="Categorize as…" />
                </div>
                {d.tags.length > 0 && (
                  <select style={{ width: 'auto' }} value="" aria-label="Add tag" onChange={(e) => e.target.value && bulk((t) => (t.tagIds = [...new Set([...(t.tagIds || []), e.target.value])]))}>
                    <option value="">Add tag…</option>
                    {d.tags.filter((t) => !t.archived).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                )}
                <button className="btn sm" onClick={() => bulk((t) => (t.reviewed = true))}>
                  ✓ Mark reviewed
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
                  🗑 Delete
                </button>
              </>
            )}
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            <button className={`btn sm ${filtersActive ? 'primary' : ''}`} onClick={() => setShowFilters((x) => !x)}>
              ⛃ Filter{filtersActive ? ` (${filtersActive})` : ''}
            </button>
            <select aria-label="Sort" style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="dateDesc">Newest first</option>
              <option value="dateAsc">Oldest first</option>
              <option value="amtDesc">Largest amount</option>
              <option value="amtAsc">Smallest amount</option>
            </select>
            <Menu
              label="Auto-updates ▾"
              items={[
                { label: `Manage rules (${d.rules.length})`, onClick: () => setRules(true) },
                { label: 'Apply rules to unreviewed transactions', onClick: applyAllRules },
              ]}
            />
            <SearchInput value={q} onChange={setQ} placeholder="Search transactions" />
          </div>
        </div>
        {showFilters && (
          <div className="toolbar mt-s" style={{ marginBottom: 0 }}>
            <Field label="Type">
              <select value={type} onChange={(e) => setType(e.target.value as '' | 'in' | 'out')}>
                <option value="">Deposits & withdrawals</option>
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
            <Field label="Category">
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All categories</option>
                <option value="__uncat">Uncategorized</option>
                {d.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            {d.tags.length > 0 && (
              <Field label="Tag">
                <select value={tag} onChange={(e) => setTag(e.target.value)}>
                  <option value="">All tags</option>
                  {d.tags.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="From">
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To">
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            {filtersActive > 0 && (
              <button
                className="btn sm ghost"
                onClick={() => {
                  setType('');
                  setReviewed('');
                  setCategory('');
                  setTag('');
                  setFrom('');
                  setTo('');
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="💳" title="No transactions match">
            Add income or expenses, or upload a bank statement (CSV, OFX or QFX).
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="t responsive">
              <thead>
                <tr>
                  <th style={{ width: 32 }} />
                  <th>Date</th>
                  <th>Description</th>
                  <th className="hide-sm">Account</th>
                  <th className="hide-sm">Category</th>
                  <th className="r">Amount</th>
                  {showRec && <th className="hide-sm">Reconciled</th>}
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
                    <td className="nowrap strong">{fmtDate(r.date)}</td>
                    <td>
                      <div className="strong">{r.description || '(no description)'}</div>
                      {r.kind !== 'tx' && <div className="muted small">{r.kind === 'journal' ? 'Journal entry' : r.kind === 'payroll' ? 'Payroll run' : 'Linked payment'}</div>}
                      {!!r.tagIds?.length && (
                        <div className="row wrap" style={{ gap: 4, marginTop: 3 }}>
                          {r.tagIds.map((t) => (
                            <span key={t} className="badge brand">
                              🏷 {d.tags.find((x) => x.id === t)?.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="hide-sm">{d.accounts.find((a) => a.id === r.accountId)?.name || '—'}</td>
                    <td className="hide-sm" onClick={(e) => r.kind === 'tx' && e.stopPropagation()}>
                      {r.kind === 'tx' && r.tx && r.tx.splits && r.tx.splits.length > 1 ? (
                        <button className="linkbtn" onClick={() => openRow(r)}>
                          {r.category}
                        </button>
                      ) : r.kind === 'tx' && r.tx ? (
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
                    <td className={`r strong nowrap ${r.kind === 'journal' ? '' : r.amount >= 0 ? 'pos' : ''}`}>{money(r.kind === 'journal' ? r.amount : Math.abs(r.amount))}</td>
                    {showRec && <td className="hide-sm">{isReconciled(r) ? <Badge tone="ok">Reconciled</Badge> : <span className="muted small">—</span>}</td>}
                    <td className="hide-sm" onClick={(e) => e.stopPropagation()}>
                      {r.kind === 'tx' && r.tx ? (
                        <button className={`review ${r.reviewed ? 'on' : ''}`} aria-label={r.reviewed ? 'Mark unreviewed' : 'Mark reviewed'} aria-pressed={r.reviewed} onClick={() => upsert('transactions', { ...r.tx!, reviewed: !r.reviewed })}>
                          ✓
                        </button>
                      ) : (
                        <span className="review on" aria-label="Reviewed">✓</span>
                      )}{' '}
                      <Menu
                        label="▾"
                        items={
                          r.kind === 'tx' && r.tx
                            ? [
                                { label: 'Edit', onClick: () => openRow(r) },
                                { label: 'Split transaction', onClick: () => setEditTx({ ...r.tx!, splits: r.tx!.splits?.length ? r.tx!.splits : [{ id: uid(), categoryId: r.tx!.categoryId, amount: Math.abs(r.tx!.amount), taxIds: r.tx!.taxIds }, { id: uid(), amount: 0 }] }) },
                                { label: 'Duplicate', onClick: () => setEditTx({ ...structuredClone(r.tx!), id: uid(), reviewed: true, importedFrom: undefined }) },
                                { label: r.reviewed ? 'Mark as unreviewed' : 'Mark as reviewed', onClick: () => upsert('transactions', { ...r.tx!, reviewed: !r.reviewed }) },
                                { label: 'Delete', danger: true, onClick: () => confirmAction('Delete this transaction?') && remove('transactions', r.id) },
                              ]
                            : [{ label: r.kind === 'journal' ? 'Edit journal entry' : 'View', onClick: () => openRow(r) }]
                        }
                      />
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
      {rules && <RulesModal onClose={() => setRules(false)} />}
    </div>
  );
}

function RulesModal({ onClose }: { onClose: () => void }) {
  const d = useBiz();
  const { upsert, remove } = useStore();
  const [edit, setEdit] = useState<Rule | null>(null);
  if (edit)
    return (
      <Modal
        title={d.rules.some((r) => r.id === edit.id) ? 'Edit rule' : 'New rule'}
        onClose={() => setEdit(null)}
        wide
        footer={
          <>
            <button className="btn" onClick={() => setEdit(null)}>
              Back
            </button>
            <button
              className="btn primary"
              onClick={() => {
                if (!edit.value.trim()) return toast('Enter the text to match');
                upsert('rules', { ...edit, name: edit.name.trim() || `Description ${edit.op === 'equals' ? 'is' : edit.op === 'startsWith' ? 'starts with' : 'contains'} "${edit.value}"` });
                toast('Rule saved');
                setEdit(null);
              }}
            >
              Save rule
            </button>
          </>
        }
      >
        <div className="form-grid">
          <Field label="Rule name" className="full">
            <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. Gas stations" />
          </Field>
          <h3 className="full">When a transaction…</h3>
          <Field label="Description">
            <select value={edit.op} onChange={(e) => setEdit({ ...edit, op: e.target.value as RuleOp })}>
              <option value="contains">contains</option>
              <option value="startsWith">starts with</option>
              <option value="equals">is exactly</option>
            </select>
          </Field>
          <Field label="Text">
            <input value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} placeholder="e.g. SHELL" />
          </Field>
          <Field label="Is a">
            <select value={edit.direction} onChange={(e) => setEdit({ ...edit, direction: e.target.value as Rule['direction'] })}>
              <option value="any">Deposit or withdrawal</option>
              <option value="in">Deposit</option>
              <option value="out">Withdrawal</option>
            </select>
          </Field>
          <Field label="In account">
            <AccountSelect d={d} value={edit.accountId} onChange={(v) => setEdit({ ...edit, accountId: v || undefined })} filter={(a) => !!a.isPayment} allowEmpty placeholder="Any account" />
          </Field>
          <Field label="Amount at least">
            <input type="number" step="0.01" value={edit.minAmount ?? ''} onChange={(e) => setEdit({ ...edit, minAmount: e.target.value === '' ? undefined : Number(e.target.value) })} />
          </Field>
          <Field label="Amount at most">
            <input type="number" step="0.01" value={edit.maxAmount ?? ''} onChange={(e) => setEdit({ ...edit, maxAmount: e.target.value === '' ? undefined : Number(e.target.value) })} />
          </Field>
          <h3 className="full">…then</h3>
          <Field label="Categorize as">
            <AccountSelect d={d} value={edit.set.categoryId} onChange={(v) => setEdit({ ...edit, set: { ...edit.set, categoryId: v || undefined } })} allowEmpty placeholder="Don't change" />
          </Field>
          <Field label="Rename description to">
            <input value={edit.set.description || ''} onChange={(e) => setEdit({ ...edit, set: { ...edit.set, description: e.target.value || undefined } })} placeholder="Don't change" />
          </Field>
          <Field label="Vendor (withdrawals)">
            <select value={edit.set.vendorId || ''} onChange={(e) => setEdit({ ...edit, set: { ...edit.set, vendorId: e.target.value || undefined } })}>
              <option value="">Don't change</option>
              {d.vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Customer (deposits)">
            <select value={edit.set.customerId || ''} onChange={(e) => setEdit({ ...edit, set: { ...edit.set, customerId: e.target.value || undefined } })}>
              <option value="">Don't change</option>
              {d.customers.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Add tags" className="full">
            <TagPicker d={d} value={edit.set.tagIds} onChange={(tagIds) => setEdit({ ...edit, set: { ...edit.set, tagIds } })} />
          </Field>
          <label className="check full">
            <input type="checkbox" checked={!!edit.set.reviewed} onChange={(e) => setEdit({ ...edit, set: { ...edit.set, reviewed: e.target.checked } })} /> Mark as reviewed
          </label>
          <label className="check full">
            <input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Rule is active
          </label>
        </div>
      </Modal>
    );
  return (
    <Modal
      title="Auto-update rules"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Close
          </button>
          <button className="btn primary" onClick={() => setEdit({ id: uid(), name: '', active: true, op: 'contains', value: '', direction: 'any', set: {} })}>
            New rule
          </button>
        </>
      }
    >
      <p className="muted">Rules categorize, rename and tag imported transactions automatically. The first matching rule wins.</p>
      {d.rules.length === 0 ? (
        <Empty title="No rules yet" />
      ) : (
        <table className="t">
          <tbody>
            {d.rules.map((r) => (
              <tr key={r.id} className="click" onClick={() => setEdit(r)}>
                <td>
                  <div className="strong">{r.name}</div>
                  <div className="muted small">
                    Description {r.op === 'equals' ? 'is' : r.op === 'startsWith' ? 'starts with' : 'contains'} “{r.value}”
                    {r.set.categoryId && ` → ${d.accounts.find((a) => a.id === r.set.categoryId)?.name}`}
                  </div>
                </td>
                <td>{r.active ? <Badge tone="ok">Active</Badge> : <Badge>Off</Badge>}</td>
                <td className="r">
                  <button
                    className="linkbtn danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirmAction('Delete rule?')) remove('rules', r.id);
                    }}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

function TransactionForm({ initial, onClose, defaultDir }: { initial: Transaction; onClose: () => void; defaultDir: 'in' | 'out' }) {
  const d = useBiz();
  const { upsert, remove } = useStore();
  const isNew = !d.transactions.some((t) => t.id === initial.id);
  const [t, setT] = useState<Transaction>(initial);
  const [dir, setDir] = useState<'in' | 'out'>(initial.amount < 0 ? 'out' : initial.amount > 0 ? 'in' : defaultDir);
  const [amt, setAmt] = useState(Math.abs(initial.amount) || 0);
  const [showTax, setShowTax] = useState(!!initial.taxIds?.length);
  const [showContact, setShowContact] = useState(!!(initial.customerId || initial.vendorId));
  const set = (p: Partial<Transaction>) => setT((x) => ({ ...x, ...p }));
  const splits = t.splits && t.splits.length ? t.splits : undefined;
  const splitTotal = round2((splits || []).reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const setSplit = (i: number, p: Partial<TransactionSplit>) => set({ splits: splits!.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const save = () => {
    if (!t.accountId) return toast('Choose an account');
    let out: Transaction;
    if (splits) {
      const lines = splits.filter((x) => x.amount || x.categoryId);
      if (lines.length < 2) return toast('A split needs at least two lines — or remove the split');
      if (lines.some((x) => !(x.amount > 0))) return toast('Every split line needs an amount');
      out = { ...t, splits: lines.map((x) => ({ ...x, amount: round2(x.amount) })), categoryId: undefined, taxIds: undefined, amount: round2(dir === 'in' ? splitTotal : -splitTotal) };
    } else {
      if (!(amt > 0)) return toast('Enter an amount');
      out = { ...t, splits: undefined, taxIds: showTax ? t.taxIds : undefined, amount: round2(dir === 'in' ? amt : -amt) };
    }
    if (!showContact) out = { ...out, customerId: undefined, vendorId: undefined };
    upsert('transactions', { ...out, reviewed: true });
    toast('Transaction saved');
    onClose();
  };
  const isTransfer = !!d.accounts.find((a) => a.id === t.categoryId)?.isPayment;
  const taxPicker = (value: string[] | undefined, onChange: (v: string[]) => void) => (
    <div className="row wrap">
      {d.taxes.map((x) => (
        <label key={x.id} className="check">
          <input type="checkbox" checked={!!value?.includes(x.id)} onChange={(e) => onChange(e.target.checked ? [...(value || []), x.id] : (value || []).filter((y) => y !== x.id))} />
          {x.abbreviation} {x.rate}%
        </label>
      ))}
    </div>
  );
  const catPlaceholder = dir === 'in' ? 'Uncategorized Income' : 'Uncategorized Expense';
  return (
    <Modal
      title={isNew ? 'Add transaction' : 'Edit transaction'}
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
          <input value={t.description} placeholder="Write a description" onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label="Account">
          <PaymentAccountSelect d={d} value={t.accountId} onChange={(accountId) => set({ accountId })} />
        </Field>
        <Field label="Type">
          <select value={dir} onChange={(e) => setDir(e.target.value as 'in' | 'out')}>
            <option value="in">Deposit</option>
            <option value="out">Withdrawal</option>
          </select>
        </Field>
        <Field label={`Amount (${d.settings.currency})`}>
          {splits ? (
            <input value={money(splitTotal)} readOnly aria-readonly title="The total of the split lines" />
          ) : (
            <input type="number" step="0.01" inputMode="decimal" min="0" value={amt} onChange={(e) => setAmt(Number(e.target.value))} />
          )}
        </Field>
        {!splits ? (
          <Field label="Category" hint={isTransfer ? 'Transfer between your own accounts' : undefined}>
            <AccountSelect d={d} value={t.categoryId} allowEmpty placeholder={catPlaceholder} filter={(a) => a.id !== t.accountId} onChange={(c) => set({ categoryId: c || undefined })} />
          </Field>
        ) : (
          <div />
        )}
        {!splits && (
          <div className="full row wrap small" style={{ gap: 6 }}>
            {d.taxes.length > 0 && !isTransfer && (
              <button type="button" className="linkbtn" onClick={() => setShowTax((v) => !v)}>
                {showTax ? 'Remove sales tax' : 'Include sales tax'}
              </button>
            )}
            {d.taxes.length > 0 && !isTransfer && <span className="muted">·</span>}
            <button type="button" className="linkbtn" onClick={() => setShowContact((v) => !v)}>
              {showContact ? `Remove ${dir === 'in' ? 'customer' : 'vendor'}` : `Add ${dir === 'in' ? 'customer' : 'vendor'}`}
            </button>
          </div>
        )}
        {!splits && showTax && (
          <Field label="Sales tax (included in the amount)" className="full">
            {taxPicker(t.taxIds, (taxIds) => set({ taxIds }))}
          </Field>
        )}
        {showContact &&
          (dir === 'in' ? (
            <Field label="Customer">
              <select value={t.customerId || ''} onChange={(e) => set({ customerId: e.target.value || undefined, vendorId: undefined })}>
                <option value="">Choose a customer</option>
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
                <option value="">Choose a vendor</option>
                {d.vendors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        <div className="full">
          {splits ? (
            <div className="card" style={{ boxShadow: 'none' }}>
              <div className="card-head">
                <h3>Split transaction</h3>
                <button type="button" className="btn sm" onClick={() => set({ splits: undefined, categoryId: splits[0]?.categoryId })}>
                  Remove split
                </button>
              </div>
              <div className="table-wrap">
                <table className="t">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Description</th>
                      {d.taxes.length > 0 && <th>Sales tax</th>}
                      <th className="r">Amount</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {splits.map((x, i) => (
                      <tr key={x.id}>
                        <td style={{ minWidth: 170 }}>
                          <AccountSelect d={d} value={x.categoryId} allowEmpty placeholder={catPlaceholder} filter={(a) => a.id !== t.accountId && !a.isPayment} onChange={(c) => setSplit(i, { categoryId: c || undefined })} />
                        </td>
                        <td>
                          <input aria-label="Split description" value={x.description || ''} onChange={(e) => setSplit(i, { description: e.target.value })} />
                        </td>
                        {d.taxes.length > 0 && <td>{taxPicker(x.taxIds, (taxIds) => setSplit(i, { taxIds }))}</td>}
                        <td style={{ width: 120 }}>
                          <input aria-label="Split amount" type="number" step="0.01" min="0" value={x.amount} onChange={(e) => setSplit(i, { amount: Number(e.target.value) })} />
                        </td>
                        <td style={{ width: 40 }}>
                          <button type="button" className="btn ghost icon" aria-label="Remove line" disabled={splits.length <= 2} onClick={() => set({ splits: splits.filter((_, k) => k !== i) })}>
                            🗑
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={d.taxes.length > 0 ? 3 : 2}>
                        <button type="button" className="linkbtn" onClick={() => set({ splits: [...splits, { id: uid(), amount: 0 }] })}>
                          ⊕ Add a line
                        </button>
                      </td>
                      <td className="r strong">{money(splitTotal)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : (
            !isTransfer && (
              <button type="button" className="btn sm" onClick={() => set({ splits: [{ id: uid(), categoryId: t.categoryId, amount: amt, taxIds: showTax ? t.taxIds : undefined }, { id: uid(), amount: 0 }] })}>
                Split transaction
              </button>
            )
          )}
        </div>
        <Field label="Tags" className="full">
          <TagPicker d={d} value={t.tagIds} onChange={(tagIds) => set({ tagIds })} />
        </Field>
        <Field label="Notes" className="full">
          <textarea value={t.notes || ''} placeholder="Write a note here…" onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <div className="full">
          <div className="strong small mb-s">Receipt</div>
          <AttachmentsField value={t.attachments} onChange={(attachments) => set({ attachments })} />
        </div>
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
        <Field label="Tags" className="full">
          <TagPicker d={d} value={j.tagIds} onChange={(tagIds) => setJ({ ...j, tagIds })} />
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

/** Parses OFX/QFX (SGML or XML) bank downloads. */

export function ImportModal({ onClose, defaultAccount }: { onClose: () => void; defaultAccount?: string }) {
  const d = useBiz();
  const mutate = useStore((s) => s.mutate);
  const [accountId, setAccountId] = useState(defaultAccount || '');
  const [rows, setRows] = useState<string[][]>([]);
  const [hasHeader, setHasHeader] = useState(true);
  const [map, setMap] = useState({ date: 0, desc: 1, amount: 2, debit: -1, credit: -1 });
  const [dateFmt, setDateFmt] = useState<'auto' | 'mdy' | 'dmy'>('auto');
  const [ofx, setOfx] = useState<ReturnType<typeof parseOFX> | null>(null);

  const load = (text: string) => {
    if (/<OFX>|<STMTTRN>/i.test(text)) {
      setOfx(parseOFX(text));
      setRows([]);
      return;
    }
    setOfx(null);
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

  const parsed = ofx ?? data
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
        const tx: Transaction = { id: uid(), date: r.date!, description: r.description, amount: r.amount, accountId, reviewed: false, importedFrom: ofx ? 'ofx' : 'csv' };
        if (!applyRules(dd, tx)) tx.categoryId = guess(r.description);
        dd.transactions.push(tx);
        added++;
      }
      const acc = dd.accounts.find((a) => a.id === accountId);
      if (acc) acc.lastImportAt = today();
    });
    toast(`Imported ${added} transactions${dupes ? `, skipped ${dupes} duplicates` : ''}`);
    onClose();
  };

  return (
    <Modal
      title="Upload a bank statement (CSV, OFX or QFX)"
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
            <input type="file" accept=".csv,.ofx,.qfx,text/csv" onChange={async (e) => e.target.files?.[0] && load(await e.target.files[0].text())} />
          </Field>
        </div>
        <Field label="…or paste CSV text">
          <textarea placeholder={'Date,Description,Amount\n2026-01-03,Coffee shop,-4.50'} onChange={(e) => load(e.target.value)} />
        </Field>
        {ofx && (
          <div className="alert ok">
            Read {ofx.length} transactions from your OFX/QFX file{ofx.length ? ` (${ofx[ofx.length - 1].date} – ${ofx[0].date})` : ''}.
          </div>
        )}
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
