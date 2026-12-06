import type { BizData, DocColumns, DocTemplate, LineItem, Payment } from '../lib/types';
import { FONTS, resolveTemplate, safeColor, shows } from '../lib/docTemplates';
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
  templateId,
  template,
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
  /** The document's chosen template (empty = business default). */
  templateId?: string;
  /** Render with this template instead (used by the template designer's live preview). */
  template?: DocTemplate;
}) {
  const s = d.settings;
  const c = d.customers.find((x) => x.id === customerId);
  const t = template ?? resolveTemplate(d, kind, templateId);
  const accent = safeColor(t.accentColor);
  const show = (k: Parameters<typeof shows>[1]) => shows(t, k);
  const cols = columns ?? t.columns;
  const heading = title || t.title || (kind === 'invoice' ? s.invoiceTitle : s.estimateTitle);
  const sub = summary ?? t.subheading;
  const logo = s.logoDataUrl && s.displayLogo !== false ? <img className={`doc-logo ${t.logoSize}`} src={s.logoDataUrl} alt={`${s.name} logo`} /> : <div className="doc-name" style={{ color: t.layout === 'bold' ? '#fff' : accent }}>{s.name}</div>;
  return (
    <div className={`doc ${t.layout} logo-${t.logoPosition}`} style={{ fontFamily: FONTS[t.font]?.stack, ['--accent' as string]: accent }}>
      {t.layout === 'contemporary' && <div className="doc-band" style={{ background: accent }} />}
      <div className="doc-top" style={t.layout === 'bold' ? { background: accent } : undefined}>
        <div className="doc-logo-box">{logo}</div>
        <div className="doc-head-text">
          <div className="doc-title">{heading.toUpperCase()}</div>
          {sub && <div className="muted doc-sub">{sub}</div>}
          <div className="strong mt-s">{s.name}</div>
          {show('businessAddress') && formatAddress(s.address).map((l) => (
            <div key={l}>{l}</div>
          ))}
          {show('businessContact') && (
            <>
              {s.phone && <div>{s.phone}</div>}
              {s.email && <div>{s.email}</div>}
              {s.website && <div>{s.website}</div>}
            </>
          )}
          {show('taxNumbers') && d.taxes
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
          {show('customerContact') && c?.contactName && <div>{c.contactName}</div>}
          {show('customerAddress') && formatAddress(c?.address).map((l) => (
            <div key={l}>{l}</div>
          ))}
          {show('customerContact') && c?.phone && <div>{c.phone}</div>}
          {show('customerContact') && c?.email && <div>{c.email}</div>}
        </div>
        <div>
          <table>
            <tbody>
              <tr>
                <td>{kind === 'invoice' ? 'Invoice' : t.title ? `${t.title[0].toUpperCase()}${t.title.slice(1).toLowerCase()}` : 'Estimate'} Number:</td>
                <td>{number}</td>
              </tr>
              {poNumber && show('reference') && (
                <tr>
                  <td>{refLabel || 'P.O./S.O. Number'}:</td>
                  <td>{poNumber}</td>
                </tr>
              )}
              <tr>
                <td>Date:</td>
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
          <tr style={t.layout === 'contemporary' || t.layout === 'bold' ? { background: accent } : undefined}>
            <th>{colLabel(cols, 'items')}</th>
            {!cols?.hideQuantity && <th style={{ textAlign: 'right' }}>{colLabel(cols, 'quantity')}</th>}
            {!cols?.hidePrice && <th style={{ textAlign: 'right' }}>{colLabel(cols, 'price')}</th>}
            {!cols?.hideAmount && <th style={{ textAlign: 'right' }}>{colLabel(cols, 'amount')}</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((li) => {
            const p = d.products.find((x) => x.id === li.productId);
            return (
              <tr key={li.id}>
                <td>
                  <div className="strong">{p?.name || li.description || 'Item'}</div>
                  {p && show('itemDescriptions') && s.showItemDescription !== false && li.description && <div className="muted small">{li.description}</div>}
                </td>
                {!cols?.hideQuantity && <td style={{ textAlign: 'right' }}>{li.qty}</td>}
                {!cols?.hidePrice && <td style={{ textAlign: 'right' }}>{money(li.price)}</td>}
                {!cols?.hideAmount && <td style={{ textAlign: 'right' }}>{money(lineAmount(li))}</td>}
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
      {kind === 'invoice' && !paid && show('paymentBox') && (() => {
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
      {notes && show('notes') && (
        <div className="mt">
          <div className="strong small">Notes / Terms</div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{notes}</div>
        </div>
      )}
      {show('signature') && (
        <div className="doc-sign">
          <div className="doc-sign-line" />
          <div className="small muted">{t.signatureLabel || (kind === 'estimate' ? 'Accepted by (signature and date)' : 'Signature')}</div>
        </div>
      )}
      {footer && show('footer') && <div className="doc-foot">{footer}</div>}
    </div>
  );
}

export function depositAmount(total: number, dep: { kind: 'percent' | 'amount'; value: number }) {
  return Math.round((dep.kind === 'percent' ? (total * dep.value) / 100 : Math.min(dep.value, total)) * 100) / 100;
}
