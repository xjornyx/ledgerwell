import { useState } from 'react';
import { useBiz, useStore } from '../lib/store';
import type { Product } from '../lib/types';
import { money, uid } from '../lib/utils';
import { AccountSelect, Badge, Empty, Field, Menu, Modal, PageHeader, SearchInput, confirmAction, toast } from '../components/ui';

export function ProductsPage({ mode }: { mode: 'sell' | 'buy' }) {
  const d = useBiz();
  const { upsert, remove } = useStore();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Product | null | undefined>(undefined);
  const list = d.products.filter((p) => (mode === 'sell' ? p.sell : p.buy) && (p.name + ' ' + (p.description || '')).toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <PageHeader
        title={`Products & Services (${mode === 'sell' ? 'Sales' : 'Purchases'})`}
        sub={mode === 'sell' ? 'Items you sell, used on invoices and estimates.' : 'Items you buy, used on bills.'}
        actions={
          <button className="btn primary" onClick={() => setEdit(null)}>
            Add a product or service
          </button>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Search products" />
      </div>
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="📦" title="No products or services" action={<button className="btn primary" onClick={() => setEdit(null)}>Add one</button>} />
        ) : (
          <div className="table-wrap">
            <table className="t responsive">
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="hide-sm">{mode === 'sell' ? 'Income account' : 'Expense account'}</th>
                  <th className="hide-sm">Taxes</th>
                  <th className="r">Price</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className="click" onClick={() => setEdit(p)}>
                    <td>
                      <div className="strong">{p.name}</div>
                      <div className="muted small">{p.description}</div>
                      {p.archived && <Badge>Archived</Badge>}
                    </td>
                    <td className="hide-sm">{d.accounts.find((a) => a.id === (mode === 'sell' ? p.incomeAccountId : p.expenseAccountId))?.name}</td>
                    <td className="hide-sm">{p.taxIds.map((t) => d.taxes.find((x) => x.id === t)?.abbreviation).join(', ')}</td>
                    <td className="r strong">{money(p.price)}</td>
                    <td className="r">
                      <Menu
                        items={[
                          { label: 'Edit', onClick: () => setEdit(p) },
                          { label: p.archived ? 'Restore' : 'Archive', onClick: () => upsert('products', { ...p, archived: !p.archived }) },
                          { label: 'Delete', danger: true, onClick: () => confirmAction(`Delete ${p.name}?`) && remove('products', p.id) },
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
      {edit !== undefined && <ProductForm mode={mode} initial={edit ?? undefined} onClose={() => setEdit(undefined)} />}
    </div>
  );
}

function ProductForm({ mode, initial, onClose }: { mode: 'sell' | 'buy'; initial?: Product; onClose: () => void }) {
  const d = useBiz();
  const upsert = useStore((s) => s.upsert);
  const [p, setP] = useState<Product>(
    initial ?? {
      id: uid(),
      name: '',
      description: '',
      price: 0,
      sell: mode === 'sell',
      buy: mode === 'buy',
      incomeAccountId: d.accounts.find((a) => a.type === 'income' && !a.system)?.id,
      expenseAccountId: d.accounts.find((a) => a.type === 'expense' && !a.system)?.id,
      taxIds: [],
    },
  );
  const set = (x: Partial<Product>) => setP((o) => ({ ...o, ...x }));
  return (
    <Modal
      title={initial ? 'Edit product or service' : 'Add a product or service'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (!p.name.trim()) return toast('Name is required');
              if (!p.sell && !p.buy) return toast('Choose sell, buy, or both');
              upsert('products', p);
              toast('Saved');
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Name *" className="full">
          <input autoFocus value={p.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Description" className="full">
          <textarea value={p.description || ''} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label="Price">
          <input type="number" step="0.01" value={p.price} onChange={(e) => set({ price: Number(e.target.value) })} />
        </Field>
        <div />
        <label className="check">
          <input type="checkbox" checked={p.sell} onChange={(e) => set({ sell: e.target.checked })} /> Sell this
        </label>
        <label className="check">
          <input type="checkbox" checked={p.buy} onChange={(e) => set({ buy: e.target.checked })} /> Buy this
        </label>
        {p.sell && (
          <Field label="Income account">
            <AccountSelect d={d} value={p.incomeAccountId} onChange={(v) => set({ incomeAccountId: v })} types={['income']} />
          </Field>
        )}
        {p.buy && (
          <Field label="Expense account">
            <AccountSelect d={d} value={p.expenseAccountId} onChange={(v) => set({ expenseAccountId: v })} types={['expense', 'asset']} />
          </Field>
        )}
        <Field label="Sales taxes" className="full">
          {d.taxes.length === 0 ? (
            <span className="muted">No taxes yet — add them in Settings → Sales taxes.</span>
          ) : (
            <div className="row wrap">
              {d.taxes
                .filter((t) => !t.archived)
                .map((t) => (
                  <label key={t.id} className="check">
                    <input type="checkbox" checked={p.taxIds.includes(t.id)} onChange={(e) => set({ taxIds: e.target.checked ? [...p.taxIds, t.id] : p.taxIds.filter((x) => x !== t.id) })} />
                    {t.name} ({t.rate}%)
                  </label>
                ))}
            </div>
          )}
        </Field>
      </div>
    </Modal>
  );
}
