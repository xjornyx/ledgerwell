import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { BizData, Reconciliation as Rec } from '../lib/types';
import { displayBalance, postings, rawBalance } from '../lib/ledger';
import { fmtDate, money, round2, today, uid } from '../lib/utils';
import { Badge, Empty, Field, Modal, PageHeader, confirmAction, toast } from '../components/ui';

/** Stable keys for an account's postings so cleared state survives re-computation. */
function accountItems(d: BizData, accountId: string) {
  const seen = new Map<string, number>();
  return postings(d)
    .filter((p) => p.accountId === accountId)
    .map((p) => {
      const base = `${p.source}:${p.sourceId}:${p.date}:${p.amount}`;
      const n = seen.get(base) || 0;
      seen.set(base, n + 1);
      return { ...p, key: `${base}:${n}` };
    });
}

export function ReconciliationList() {
  const d = useBiz();
  const nav = useNavigate();
  const [start, setStart] = useState<string | null>(null);
  const accounts = d.accounts.filter((a) => a.isPayment && !a.archived);
  const ps = postings(d);
  return (
    <div>
      <PageHeader title="Reconciliation" sub="Match your books to your bank and credit card statements." />
      <div className="card">
        <div className="table-wrap">
          <table className="t responsive">
            <thead>
              <tr>
                <th>Account</th>
                <th className="hide-sm">Last reconciled</th>
                <th className="r">Balance in books</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => {
                const recs = d.reconciliations.filter((r) => r.accountId === a.id).sort((x, y) => (x.statementDate < y.statementDate ? 1 : -1));
                const last = recs.find((r) => r.completed);
                const open = recs.find((r) => !r.completed);
                return (
                  <tr key={a.id}>
                    <td>
                      <div className="strong">{a.name}</div>
                      <div className="muted small">{a.subtype}</div>
                    </td>
                    <td className="hide-sm">{last ? `${fmtDate(last.statementDate)} · ${money(last.statementBalance)}` : <span className="muted">Never</span>}</td>
                    <td className="r">{money(displayBalance(a, rawBalance(ps, a.id)))}</td>
                    <td className="r">
                      {open ? (
                        <button className="btn sm primary" onClick={() => nav(`/accounting/reconciliation/${open.id}`)}>
                          Continue
                        </button>
                      ) : (
                        <button className="btn sm" onClick={() => setStart(a.id)}>
                          Reconcile
                        </button>
                      )}
                      {recs.filter((r) => r.completed).length > 0 && (
                        <button className="btn sm ghost" onClick={() => nav(`/accounting/reconciliation/${recs.find((r) => r.completed)!.id}`)}>
                          History
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {start && <StartModal accountId={start} onClose={() => setStart(null)} />}
    </div>
  );
}

function StartModal({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const d = useBiz();
  const nav = useNavigate();
  const upsert = useStore((s) => s.upsert);
  const [date, setDate] = useState(today());
  const [bal, setBal] = useState(0);
  const acc = d.accounts.find((a) => a.id === accountId)!;
  return (
    <Modal
      title={`Reconcile ${acc.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              const rec: Rec = { id: uid(), accountId, statementDate: date, statementBalance: bal, clearedIds: [], completed: false };
              upsert('reconciliations', rec);
              nav(`/accounting/reconciliation/${rec.id}`);
            }}
          >
            Start
          </button>
        </>
      }
    >
      <p className="muted">Enter the ending date and balance from your {acc.type === 'liability' ? 'credit card' : 'bank'} statement.</p>
      <div className="form-grid">
        <Field label="Statement ending date">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={acc.type === 'liability' ? 'Ending balance owed' : 'Ending balance'}>
          <input type="number" step="0.01" value={bal} onChange={(e) => setBal(Number(e.target.value))} />
        </Field>
      </div>
    </Modal>
  );
}

export function ReconciliationDetail() {
  const { id } = useParams();
  const d = useBiz();
  const nav = useNavigate();
  const { upsert, remove } = useStore();
  const rec = d.reconciliations.find((r) => r.id === id);
  const items = useMemo(() => (rec ? accountItems(d, rec.accountId) : []), [d, rec]);
  if (!rec) return <Empty title="Not found" action={<Link to="/accounting/reconciliation">Back</Link>} />;
  const acc = d.accounts.find((a) => a.id === rec.accountId)!;
  const sign = acc.type === 'liability' ? -1 : 1;
  const previouslyCleared = new Set(d.reconciliations.filter((r) => r.accountId === rec.accountId && r.completed && r.id !== rec.id).flatMap((r) => r.clearedIds));
  const visible = items.filter((p) => p.date <= rec.statementDate && (!previouslyCleared.has(p.key) || rec.clearedIds.includes(p.key)));
  const prevBalance = round2(items.filter((p) => previouslyCleared.has(p.key) && !rec.clearedIds.includes(p.key)).reduce((s, p) => s + p.amount, 0));
  const cleared = new Set(rec.clearedIds);
  const clearedSum = round2(visible.filter((p) => cleared.has(p.key)).reduce((s, p) => s + p.amount, 0));
  const clearedBalance = round2(sign * (prevBalance + clearedSum));
  const diff = round2(rec.statementBalance - clearedBalance);
  const toggle = (k: string) => {
    if (rec.completed) return;
    const s = new Set(rec.clearedIds);
    if (s.has(k)) s.delete(k);
    else s.add(k);
    upsert('reconciliations', { ...rec, clearedIds: [...s] });
  };
  return (
    <div>
      <PageHeader
        title={`Reconcile ${acc.name}`}
        sub={
          <>
            <Link to="/accounting/reconciliation">← Reconciliation</Link> · Statement ending {fmtDate(rec.statementDate)} {rec.completed && <Badge tone="ok">Completed</Badge>}
          </>
        }
        actions={
          <>
            {rec.completed ? (
              <button className="btn" onClick={() => confirmAction('Re-open this reconciliation?') && upsert('reconciliations', { ...rec, completed: false })}>
                Re-open
              </button>
            ) : (
              <>
                <button
                  className="btn danger"
                  onClick={() => {
                    if (confirmAction('Discard this reconciliation?')) {
                      remove('reconciliations', rec.id);
                      nav('/accounting/reconciliation');
                    }
                  }}
                >
                  Discard
                </button>
                <button
                  className="btn primary"
                  disabled={Math.abs(diff) > 0.004}
                  onClick={() => {
                    upsert('reconciliations', { ...rec, completed: true, completedAt: today() });
                    toast('Reconciliation complete 🎉');
                    nav('/accounting/reconciliation');
                  }}
                >
                  Finish
                </button>
              </>
            )}
          </>
        }
      />
      <div className="grid cols-3 mb">
        <div className="card stat">
          <div className="label">Statement balance</div>
          <input type="number" step="0.01" disabled={rec.completed} value={rec.statementBalance} onChange={(e) => upsert('reconciliations', { ...rec, statementBalance: Number(e.target.value) })} style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }} />
        </div>
        <div className="card stat">
          <div className="label">Cleared balance</div>
          <div className="value">{money(clearedBalance)}</div>
        </div>
        <div className="card stat">
          <div className="label">Difference</div>
          <div className={`value ${Math.abs(diff) > 0.004 ? 'neg' : 'pos'}`}>{money(diff)}</div>
          <div className="hint">{Math.abs(diff) > 0.004 ? 'Check off items that appear on your statement' : 'Balanced — you can finish'}</div>
        </div>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th style={{ width: 40 }}>✓</th>
                <th>Date</th>
                <th>Description</th>
                <th className="r">Deposit</th>
                <th className="r">Withdrawal</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.key} className="click" onClick={() => toggle(p.key)}>
                  <td>
                    <input type="checkbox" readOnly checked={cleared.has(p.key)} aria-label="Cleared" />
                  </td>
                  <td className="nowrap">{fmtDate(p.date)}</td>
                  <td>{p.description}</td>
                  <td className="r">{p.amount > 0 ? money(p.amount) : ''}</td>
                  <td className="r">{p.amount < 0 ? money(-p.amount) : ''}</td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">
                    No unreconciled transactions up to this date.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
