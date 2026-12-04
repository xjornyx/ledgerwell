import type { BizData, DocColumns, LineItem, Payment } from '../lib/types';
import { calcTotals, fmtDate, formatAddress, lineAmount, money, sumPayments } from '../lib/utils';
import { invoicePayLink } from '../lib/payments';
import { TotalsBlock } from './LineItems';
import { colLabel } from './DocExtras';

export function DocPreview({
  d,
  kind,
  number,
  customerId,
  date,
  dueLabel,
  dueDate,
  poNumber,
  title,
  summary,
  items,
  discount,
  notes,
  footer,
  payments,
  paid,
  columns,
  deposit,
  onlinePayments,
  refLabel,
}: {
  d: BizData;
  kind: 'invoice' | 'estimate';
  number: string;
  customerId: string;
  date: string;
  dueLabel: string;
  dueDate: string;
  poNumber?: string;
  title?: string;
  summary?: string;
  items: LineItem[];
  discount?: number;
  notes?: string;
  footer?: string;
  payments?: Payment[];
  paid?: boolean;
  columns?: DocColumns;
  /** Deposit requested on an estimate. */
  deposit?: { kind: 'percent' | 'amount'; value: number };
  /** Per-invoice override for the online "Pay now" link. */
  onlinePayments?: boolean;
  /** Label for the reference number row (P.O./S.O. on invoices, Customer ref on estimates). */
  refLabel?: string;
}) {
  const s = d.settings;
  const c = d.customers.find((x) => x.id === customerId);
  const accent = s.accentColor || '#0e7c6b';
  return (
    <div className={`doc ${s.template}`}>
      {s.template !== 'classic' && <div className="doc-band" style={{ background: accent }} />}
      <div className="doc-top">
        <div>
          {s.logoDataUrl && s.displayLogo !== false ? <img className="doc-logo" src={s.logoDataUrl} alt={`${s.name} logo`} /> : <div style={{ fontSize: 22, fontWeight: 800, color: accent }}>{s.name}</div>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="doc-title">{(title || (kind === 'invoice' ? s.invoiceTitle : s.estimateTitle)).toUpperCase()}</div>
          {summary && <div className="muted">{summary}</div>}
          <div className="strong mt-s">{s.name}</div>
          {formatAddress(s.address).map((l) => (
            <div key={l}>{l}</div>
          ))}
          {s.phone && <div>{s.phone}</div>}
          {s.email && <div>{s.email}</div>}
          {s.website && <div>{s.website}</div>}
          {d.taxes
            .filter((t) => t.showTaxNumber && t.taxNumber && items.some((li) => li.taxIds?.includes(t.id)))
            .map((t) => (
              <div key={t.id} className="small">
                {t.abbreviation} {t.taxNumber}
              </div>
            ))}
        </div>
      </div>
      <div className="doc-meta">
        <div>
          <div className="muted small strong">BILL TO</div>
          <div className="strong">{c?.name ?? '—'}</div>
          {c?.contactName && <div>{c.contactName}</div>}
          {formatAddress(c?.address).map((l) => (
            <div key={l}>{l}</div>
          ))}
          {c?.phone && <div>{c.phone}</div>}
          {c?.email && <div>{c.email}</div>}
        </div>
        <div>
          <table>
            <tbody>
              <tr>
                <td>{kind === 'invoice' ? 'Invoice' : 'Estimate'} Number:</td>
                <td>{number}</td>
              </tr>
              {poNumber && (
                <tr>
                  <td>{refLabel || 'P.O./S.O. Number'}:</td>
                  <td>{poNumber}</td>
                </tr>
              )}
              <tr>
                <td>{kind === 'invoice' ? 'Invoice' : 'Estimate'} Date:</td>
                <td>{fmtDate(date)}</td>
              </tr>
              <tr>
                <td>{dueLabel}:</td>
                <td>{fmtDate(dueDate)}</td>
              </tr>
            </tbody>
          </table>
          {paid && (
            <div className="mt" style={{ textAlign: 'right' }}>
              <span className="paid-stamp">PAID</span>
            </div>
          )}
        </div>
      </div>
      <table className="items">
        <thead>
          <tr style={{ background: accent }}>
            <th>{colLabel(columns, 'items')}</th>
            {!columns?.hideQuantity && <th style={{ textAlign: 'right' }}>{colLabel(columns, 'quantity')}</th>}
            {!columns?.hidePrice && <th style={{ textAlign: 'right' }}>{colLabel(columns, 'price')}</th>}
            {!columns?.hideAmount && <th style={{ textAlign: 'right' }}>{colLabel(columns, 'amount')}</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((li) => {
            const p = d.products.find((x) => x.id === li.productId);
            return (
              <tr key={li.id}>
                <td>
                  <div className="strong">{p?.name || li.description || 'Item'}</div>
                  {p && s.showItemDescription && li.description && <div className="muted small">{li.description}</div>}
                </td>
                {!columns?.hideQuantity && <td style={{ textAlign: 'right' }}>{li.qty}</td>}
                {!columns?.hidePrice && <td style={{ textAlign: 'right' }}>{money(li.price)}</td>}
                {!columns?.hideAmount && <td style={{ textAlign: 'right' }}>{money(lineAmount(li))}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mt" style={{ display: 'flex' }}>
        <TotalsBlock d={d} items={items} discount={discount} payments={kind === 'invoice' ? payments || [] : undefined} />
      </div>
      {kind === 'estimate' && deposit && deposit.value > 0 && (
        <div className="mt" style={{ textAlign: 'right' }}>
          <span className="strong">Deposit requested: {money(depositAmount(calcTotals(items, d.taxes, discount).total, deposit))}</span>
          {deposit.kind === 'percent' && <span className="muted"> ({deposit.value}%)</span>}
        </div>
      )}
      {kind === 'invoice' && !paid && (() => {
        const due = calcTotals(items, d.taxes, discount).total - sumPayments(payments || []);
        const link = onlinePayments === false ? undefined : invoicePayLink(s, due, number);
        if (!link && !s.paymentInstructions) return null;
        return (
          <div className="mt" style={{ border: '1px solid #e5e5e5', borderRadius: 8, padding: 14 }}>
            <div className="row between wrap">
              <div>
                <div className="strong small">How to pay</div>
                {s.acceptedMethods?.length ? <div className="muted small">We accept: {s.acceptedMethods.join(', ')}</div> : null}
              </div>
              {link && due > 0 && (
                <a className="btn primary" href={link} target="_blank" rel="noreferrer" style={{ background: accent, borderColor: accent }}>
                  Pay {money(due)} now
                </a>
              )}
            </div>
            {s.paymentInstructions && <div className="small mt-s" style={{ whiteSpace: 'pre-wrap' }}>{s.paymentInstructions}</div>}
          </div>
        );
      })()}
      {notes && (
        <div className="mt">
          <div className="strong small">Notes / Terms</div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{notes}</div>
        </div>
      )}
      {footer && <div className="doc-foot">{footer}</div>}
    </div>
  );
}

export function depositAmount(total: number, dep: { kind: 'percent' | 'amount'; value: number }) {
  return Math.round((dep.kind === 'percent' ? (total * dep.value) / 100 : Math.min(dep.value, total)) * 100) / 100;
}
