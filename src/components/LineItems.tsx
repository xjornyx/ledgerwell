import type { BizData, LineItem } from '../lib/types';
import { calcTotals, lineAmount, money, sumPayments, uid } from '../lib/utils';
import { AccountSelect } from './ui';

export function newLine(d: BizData, mode: 'sell' | 'buy'): LineItem {
  const def = mode === 'sell' ? d.accounts.find((a) => a.type === 'income' && !a.system) : d.accounts.find((a) => a.type === 'expense' && !a.system);
  return { id: uid(), description: '', qty: 1, price: 0, accountId: def?.id || '', taxIds: [] };
}

export function LineItemsEditor({
  d,
  items,
  onChange,
  mode,
  discount,
  onDiscount,
  paid,
}: {
  d: BizData;
  items: LineItem[];
  onChange: (items: LineItem[]) => void;
  mode: 'sell' | 'buy';
  discount?: number;
  onDiscount?: (n: number) => void;
  /** Amount already paid; shows "Total paid" and "Amount due" lines. */
  paid?: number;
}) {
  const products = d.products.filter((p) => !p.archived && (mode === 'sell' ? p.sell : p.buy));
  const taxes = d.taxes.filter((t) => !t.archived);
  const set = (i: number, patch: Partial<LineItem>) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const totals = calcTotals(items, d.taxes, discount);

  return (
    <div>
      <div className="table-wrap">
        <table className="t items-table">
          <thead>
            <tr>
              <th style={{ minWidth: 220 }}>Item</th>
              <th style={{ width: 80 }}>Qty</th>
              <th style={{ width: 110 }}>Price</th>
              <th style={{ minWidth: 150 }}>{mode === 'sell' ? 'Income account' : 'Expense category'}</th>
              <th style={{ minWidth: 120 }}>Tax</th>
              <th className="r" style={{ width: 110 }}>
                Amount
              </th>
              <th style={{ width: 40 }} />
            </tr>
          </thead>
          <tbody>
            {items.map((li, i) => (
              <tr key={li.id}>
                <td>
                  <select
                    value={li.productId || ''}
                    aria-label="Product"
                    onChange={(e) => {
                      const p = d.products.find((x) => x.id === e.target.value);
                      if (!p) return set(i, { productId: undefined });
                      set(i, {
                        productId: p.id,
                        description: p.description || p.name,
                        price: p.price,
                        accountId: (mode === 'sell' ? p.incomeAccountId : p.expenseAccountId) || li.accountId,
                        taxIds: [...p.taxIds],
                      });
                    }}
                  >
                    <option value="">— Custom item —</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input className="mt-s" placeholder="Description" value={li.description} onChange={(e) => set(i, { description: e.target.value })} />
                </td>
                <td>
                  <input type="number" inputMode="decimal" step="any" aria-label="Quantity" value={li.qty} onChange={(e) => set(i, { qty: Number(e.target.value) })} />
                </td>
                <td>
                  <input type="number" inputMode="decimal" step="0.01" aria-label="Price" value={li.price} onChange={(e) => set(i, { price: Number(e.target.value) })} />
                </td>
                <td>
                  <AccountSelect d={d} value={li.accountId} onChange={(v) => set(i, { accountId: v })} types={mode === 'sell' ? ['income'] : ['expense', 'asset', 'liability']} />
                </td>
                <td>
                  {taxes.length === 0 ? (
                    <span className="muted small">No taxes set up</span>
                  ) : (
                    taxes.map((t) => (
                      <label key={t.id} className="check small">
                        <input
                          type="checkbox"
                          checked={li.taxIds.includes(t.id)}
                          onChange={(e) => set(i, { taxIds: e.target.checked ? [...li.taxIds, t.id] : li.taxIds.filter((x) => x !== t.id) })}
                        />
                        {t.abbreviation} {t.rate}%
                      </label>
                    ))
                  )}
                </td>
                <td className="r strong nowrap">{money(lineAmount(li))}</td>
                <td>
                  <button className="btn ghost icon" aria-label="Remove line" onClick={() => onChange(items.filter((_, j) => j !== i))}>
                    🗑
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn sm mt-s" onClick={() => onChange([...items, newLine(d, mode)])}>
        + Add an item
      </button>
      <div className="totals mt">
        <div className="row">
          <span>Subtotal</span>
          <span>{money(totals.subtotal)}</span>
        </div>
        {onDiscount && (
          <div className="row">
            <span>Discount</span>
            <input type="number" step="0.01" min="0" style={{ width: 120 }} value={discount || 0} onChange={(e) => onDiscount(Number(e.target.value))} aria-label="Discount amount" />
          </div>
        )}
        {totals.taxes.map((t) => (
          <div className="row" key={t.tax.id}>
            <span>
              {t.tax.abbreviation} {t.tax.rate}%
            </span>
            <span>{money(t.amount)}</span>
          </div>
        ))}
        <div className="row grand">
          <span>Total</span>
          <span>{money(totals.total)}</span>
        </div>
        {paid !== undefined && (
          <>
            <div className="row">
              <span>Total paid</span>
              <span>{money(paid)}</span>
            </div>
            <div className="row strong">
              <span>Amount due</span>
              <span>{money(totals.total - paid)}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function TotalsBlock({ d, items, discount, payments }: { d: BizData; items: LineItem[]; discount?: number; payments?: { amount: number; date: string }[] }) {
  const t = calcTotals(items, d.taxes, discount);
  const paid = payments ? sumPayments(payments) : 0;
  return (
    <div className="totals">
      <div className="row">
        <span>Subtotal:</span>
        <span>{money(t.subtotal)}</span>
      </div>
      {t.discount > 0 && (
        <div className="row">
          <span>Discount:</span>
          <span>−{money(t.discount)}</span>
        </div>
      )}
      {t.taxes.map((x) => (
        <div className="row" key={x.tax.id}>
          <span>
            {x.tax.abbreviation} {x.tax.rate}%{x.tax.taxNumber ? ` (${x.tax.taxNumber})` : ''}:
          </span>
          <span>{money(x.amount)}</span>
        </div>
      ))}
      <div className="row" style={{ borderTop: '1px solid #ddd', fontWeight: 700 }}>
        <span>Total:</span>
        <span>{money(t.total)}</span>
      </div>
      {payments && payments.length > 0 && (
        <div className="row">
          <span>Payments:</span>
          <span>−{money(paid)}</span>
        </div>
      )}
      {payments && (
        <div className="row grand">
          <span>Amount due ({d.settings.currency}):</span>
          <span>{money(t.total - paid)}</span>
        </div>
      )}
    </div>
  );
}
