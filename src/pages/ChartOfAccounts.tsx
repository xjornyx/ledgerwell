import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { Account, AccountType } from '../lib/types';
import { PAYMENT_SUBTYPES, SUBTYPES, TYPE_LABEL } from '../lib/seed';
import { balances, displayBalance, lastActivity, postings } from '../lib/ledger';
import { fmtDate, money, uid } from '../lib/utils';
import { Badge, Field, Menu, Modal, PageHeader, Tabs, confirmAction, toast } from '../components/ui';

const TYPES: AccountType[] = ['asset', 'liability', 'income', 'expense', 'equity'];

export function ChartOfAccounts() {
  const d = useBiz();
  const nav = useNavigate();
  const { upsert, remove } = useStore();
  const [tab, setTab] = useState<AccountType>('asset');
  const [edit, setEdit] = useState<Account | null | undefined>(undefined);
  const [newSubtype, setNewSubtype] = useState<string | undefined>(undefined);
  const last = lastActivity(d);
  const [showArchived, setShowArchived] = useState(false);
  const bal = balances(d);
  const used = new Set(postings(d).map((p) => p.accountId));
  const list = d.accounts.filter((a) => a.type === tab && (showArchived || !a.archived));
  const subtypes = SUBTYPES[tab].concat([...new Set(list.map((a) => a.subtype))].filter((s) => !SUBTYPES[tab].includes(s)));
  return (
    <div>
      <PageHeader
        title="Chart of Accounts"
        actions={
          <button
            className="btn primary"
            onClick={() => {
              setNewSubtype(undefined);
              setEdit(null);
            }}
          >
            Add a new account
          </button>
        }
      />
      <Tabs value={tab} onChange={setTab} tabs={TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t], count: d.accounts.filter((a) => a.type === t && !a.archived).length }))} />
      <label className="check mb">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived accounts
      </label>
      <div className="stack">
        {subtypes.map((st) => (
          <div className="card" key={st}>
            <div className="card-head">
              <h3>{st}</h3>
            </div>
            <table className="t responsive">
              <tbody>
                {list
                  .filter((a) => a.subtype === st)
                  .map((a) => (
                    <tr key={a.id} className="click" onClick={() => nav(`/reports/account-transactions?account=${a.id}`)}>
                      <td style={{ width: 90 }} className="muted hide-sm">
                        {a.code}
                      </td>
                      <td>
                        <div className="strong">
                          {a.name} {a.archived && <Badge>Archived</Badge>} {a.system && <Badge>System</Badge>}
                        </div>
                        <div className="muted small">{last.get(a.id) ? `Last transaction on ${fmtDate(last.get(a.id))}` : 'No transactions for this account'}</div>
                        {a.description && <div className="muted small">{a.description}</div>}
                      </td>
                      <td className="r strong nowrap">{money(displayBalance(a, bal.get(a.id) || 0))}</td>
                      <td className="r" style={{ width: 60 }}>
                        <Menu
                          items={[
                            { label: 'Edit', onClick: () => setEdit(a) },
                            { label: 'View transactions', onClick: () => nav(`/reports/account-transactions?account=${a.id}`) },
                            !a.system && { label: a.archived ? 'Restore' : 'Archive', onClick: () => upsert('accounts', { ...a, archived: !a.archived }) },
                            !a.system && {
                              label: 'Delete',
                              danger: true,
                              onClick: () => {
                                if (used.has(a.id) || d.taxes.some((t) => t.accountId === a.id)) return toast('This account has transactions. Archive it instead.');
                                if (confirmAction(`Delete ${a.name}?`)) remove('accounts', a.id);
                              },
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                {!list.some((a) => a.subtype === st) && (
                  <tr>
                    <td colSpan={4} className="muted small" style={{ fontStyle: 'italic' }}>
                      You haven't added any {st} accounts yet.
                    </td>
                  </tr>
                )}
                <tr>
                  <td colSpan={4}>
                    <button
                      className="linkbtn"
                      onClick={() => {
                        setNewSubtype(st);
                        setEdit(null);
                      }}
                    >
                      ⊕ Add a new account
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ))}
      </div>
      {edit !== undefined && (
        <AccountForm
          initial={edit ?? undefined}
          type={tab}
          subtype={newSubtype}
          onClose={() => {
            setEdit(undefined);
            setNewSubtype(undefined);
          }}
        />
      )}
    </div>
  );
}

export function AccountForm({ initial, type, subtype, onClose }: { initial?: Account; type: AccountType; subtype?: string; onClose: () => void }) {
  const d = useBiz();
  const upsert = useStore((s) => s.upsert);
  const st0 = subtype || SUBTYPES[type][0];
  const [a, setA] = useState<Account>(initial ?? { id: uid(), name: '', type, subtype: st0, isPayment: PAYMENT_SUBTYPES.includes(st0) });
  const set = (p: Partial<Account>) => setA((x) => ({ ...x, ...p }));
  return (
    <Modal
      title={initial ? 'Edit account' : 'Add an account'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (!a.name.trim()) return toast('Account name is required');
              if (d.accounts.some((x) => x.id !== a.id && x.name.toLowerCase() === a.name.trim().toLowerCase())) return toast('An account with that name exists');
              upsert('accounts', { ...a, name: a.name.trim() });
              toast('Account saved');
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Account type">
          <select
            value={a.type}
            disabled={!!a.system}
            onChange={(e) => {
              const t = e.target.value as AccountType;
              set({ type: t, subtype: SUBTYPES[t][0], isPayment: PAYMENT_SUBTYPES.includes(SUBTYPES[t][0]) });
            }}
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Account subtype">
          <select value={a.subtype} disabled={!!a.system} onChange={(e) => set({ subtype: e.target.value, isPayment: PAYMENT_SUBTYPES.includes(e.target.value) })}>
            {SUBTYPES[a.type].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Account name *" className="full">
          <input autoFocus value={a.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Account ID / code">
          <input value={a.code || ''} onChange={(e) => set({ code: e.target.value })} />
        </Field>
        <label className="check">
          <input type="checkbox" checked={!!a.isPayment} onChange={(e) => set({ isPayment: e.target.checked })} /> Payment account (holds bank/card transactions)
        </label>
        {a.isPayment && (
          <>
            <Field label="Bank / institution">
              <input value={a.institution || ''} onChange={(e) => set({ institution: e.target.value })} placeholder="e.g. Wells Fargo" />
            </Field>
            <Field label="Last 4 digits">
              <input value={(a.mask || '').replace(/[^0-9]/g, '')} maxLength={4} inputMode="numeric" onChange={(e) => set({ mask: e.target.value ? `•••• ${e.target.value.replace(/[^0-9]/g, '')}` : undefined })} />
            </Field>
          </>
        )}
        <Field label="Description" className="full">
          <textarea value={a.description || ''} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        {(a.type === 'asset' || a.type === 'liability' || a.type === 'equity') && (
          <>
            <Field label="Opening balance" hint="Balance on the date you started tracking in Ledgerwell">
              <input type="number" step="0.01" value={a.openingBalance || 0} onChange={(e) => set({ openingBalance: Number(e.target.value) })} />
            </Field>
            <Field label="Opening balance date">
              <input type="date" value={a.openingDate || ''} onChange={(e) => set({ openingDate: e.target.value })} />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}
