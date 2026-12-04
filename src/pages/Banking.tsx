import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { Account } from '../lib/types';
import { displayBalance, postings, rawBalance } from '../lib/ledger';
import { fmtDate, money } from '../lib/utils';
import { Empty, Menu, PageHeader, confirmAction } from '../components/ui';
import { AccountForm } from './ChartOfAccounts';
import { ImportModal } from './Transactions';

export function Banking() {
  const d = useBiz();
  const nav = useNavigate();
  const upsert = useStore((s) => s.upsert);
  const [add, setAdd] = useState<Account | null | undefined>(undefined);
  const [importFor, setImportFor] = useState<string | null>(null);
  const ps = postings(d);
  const accounts = d.accounts.filter((a) => a.isPayment && !a.archived);
  const groups = [...new Set(accounts.map((a) => a.institution || 'Other accounts'))];
  const lastTx = (id: string) => d.transactions.filter((t) => t.accountId === id).reduce((m, t) => (t.date > m ? t.date : m), '');
  const unreviewed = (id: string) => d.transactions.filter((t) => t.accountId === id && !t.reviewed).length;
  return (
    <div>
      <PageHeader
        title="Bank accounts"
        sub="Your bank, credit card and cash accounts. Download a statement file from your bank's website (CSV, OFX or QFX) and import it here to keep your books up to date."
        actions={
          <button className="btn primary" onClick={() => setAdd(null)}>
            Add account
          </button>
        }
      />
      <div className="alert mb">
        <strong>Tip:</strong> most banks offer “Download transactions” in online banking. Choose <em>Quicken (QFX)</em>, <em>Money (OFX)</em> or <em>CSV</em>. Your auto-update rules categorize imported transactions automatically, and duplicates are skipped.
      </div>
      {accounts.length === 0 ? (
        <div className="card">
          <Empty icon="🏦" title="No bank accounts yet" action={<button className="btn primary" onClick={() => setAdd(null)}>Add account</button>} />
        </div>
      ) : (
        <div className="stack">
          {groups.map((g) => (
            <div className="card" key={g}>
              <div className="card-head">
                <h3>🏦 {g}</h3>
              </div>
              {accounts
                .filter((a) => (a.institution || 'Other accounts') === g)
                .map((a) => {
                  const n = unreviewed(a.id);
                  return (
                    <div key={a.id} className="card-pad row between wrap" style={{ borderTop: '1px solid var(--line-2)', gap: 12 }}>
                      <div>
                        <div className="strong">{a.name}</div>
                        <div className="muted small">
                          {a.subtype}
                          {a.mask ? ` · ${a.mask}` : ''} · {a.lastImportAt ? `Last import ${fmtDate(a.lastImportAt)}` : lastTx(a.id) ? `Last transaction ${fmtDate(lastTx(a.id))}` : 'No transactions yet'}
                        </div>
                        {n > 0 && (
                          <button className="linkbtn small" onClick={() => nav(`/accounting/transactions?account=${a.id}`)}>
                            {n} transactions to review →
                          </button>
                        )}
                      </div>
                      <div className="row wrap" style={{ gap: 8 }}>
                        <div className="r" style={{ marginRight: 8 }}>
                          <div className="strong">{money(displayBalance(a, rawBalance(ps, a.id)))}</div>
                          <div className="muted small">{a.type === 'liability' ? 'owed' : 'in books'}</div>
                        </div>
                        <button className="btn sm primary" onClick={() => setImportFor(a.id)}>
                          Import transactions
                        </button>
                        <Menu
                          items={[
                            { label: 'View transactions', onClick: () => nav(`/accounting/transactions?account=${a.id}`) },
                            { label: 'Reconcile', onClick: () => nav('/accounting/reconciliation') },
                            { label: 'Edit account', onClick: () => setAdd(a) },
                            { label: 'Archive', danger: true, onClick: () => confirmAction(`Archive ${a.name}? Its history stays in your books.`) && upsert('accounts', { ...a, archived: true }) },
                          ]}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      )}
      {add !== undefined && <AccountForm initial={add ?? undefined} type="asset" subtype="Cash and Bank" onClose={() => setAdd(undefined)} />}
      {importFor && <ImportModal defaultAccount={importFor} onClose={() => setImportFor(null)} />}
    </div>
  );
}
