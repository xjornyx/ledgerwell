import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Account, AccountType, Address, BizData } from '../lib/types';
import { TYPE_LABEL } from '../lib/seed';
import { money, today, toISO, parseISO, fiscalYearRange, addMonths, startOfMonth, endOfMonth } from '../lib/utils';
import { create } from 'zustand';

export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function Money({ v, colored, className }: { v: number; colored?: boolean; className?: string }) {
  const c = colored ? (v < 0 ? 'neg' : v > 0 ? 'pos' : '') : '';
  return <span className={[c, className].filter(Boolean).join(' ')}>{money(v)}</span>;
}

export function Badge({ children, tone }: { children: ReactNode; tone?: 'ok' | 'warn' | 'danger' | 'info' | 'brand' }) {
  return <span className={`badge ${tone || ''}`}>{children}</span>;
}

export function statusTone(s: string): 'ok' | 'warn' | 'danger' | 'info' | 'brand' | undefined {
  switch (s) {
    case 'Paid':
    case 'accepted':
    case 'Accepted':
    case 'Active':
    case 'Reviewed':
      return 'ok';
    case 'Overdue':
    case 'declined':
    case 'Declined':
    case 'Expired':
      return 'danger';
    case 'Partial':
    case 'Unsent':
    case 'Draft':
    case 'draft':
      return 'warn';
    case 'Sent':
    case 'Viewed':
    case 'sent':
    case 'Unpaid':
      return 'info';
    case 'converted':
    case 'Converted':
      return 'brand';
  }
}

export function Field({ label, children, className, hint }: { label: ReactNode; children: ReactNode; className?: string; hint?: ReactNode }) {
  return (
    <label className={`field ${className || ''}`}>
      {label}
      {children}
      {hint && <span className="muted small" style={{ fontWeight: 400 }}>{hint}</span>}
    </label>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn ghost icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="big">{icon}</div>}
      <h3>{title}</h3>
      {children && <div>{children}</div>}
      {action && <div className="mt">{action}</div>}
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: string; count?: number }[];
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" className={t.value === value ? 'active' : ''} onClick={() => onChange(t.value)}>
          {t.label}
          {t.count !== undefined && <span className="count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Menu({ label = '⋯', items }: { label?: ReactNode; items: ({ label: string; onClick: () => void; danger?: boolean } | false | null | undefined)[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  return (
    <div className="menu" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button className="btn sm" onClick={() => setOpen((o) => !o)} aria-haspopup="menu">
        {label}
      </button>
      {open && (
        <div className="menu-list" role="menu">
          {items.filter(Boolean).map((it) => {
            const i = it as { label: string; onClick: () => void; danger?: boolean };
            return (
              <button
                key={i.label}
                role="menuitem"
                className={i.danger ? 'danger' : ''}
                onClick={() => {
                  setOpen(false);
                  i.onClick();
                }}
              >
                {i.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AccountSelect({
  d,
  value,
  onChange,
  filter,
  placeholder = 'Select account',
  allowEmpty,
  types,
  id,
}: {
  d: BizData;
  value?: string;
  onChange: (id: string) => void;
  filter?: (a: Account) => boolean;
  placeholder?: string;
  allowEmpty?: boolean;
  types?: AccountType[];
  id?: string;
}) {
  const accs = d.accounts.filter((a) => (!a.archived || a.id === value) && (!filter || filter(a)) && (!types || types.includes(a.type)));
  const groups = (['asset', 'liability', 'equity', 'income', 'expense'] as AccountType[])
    .map((t) => ({ t, list: accs.filter((a) => a.type === t) }))
    .filter((g) => g.list.length);
  return (
    <select id={id} value={value || ''} onChange={(e) => onChange(e.target.value)}>
      {(allowEmpty || !value) && <option value="">{placeholder}</option>}
      {groups.map((g) => (
        <optgroup key={g.t} label={TYPE_LABEL[g.t]}>
          {g.list.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export function PaymentAccountSelect({ d, value, onChange }: { d: BizData; value?: string; onChange: (id: string) => void }) {
  return <AccountSelect d={d} value={value} onChange={onChange} filter={(a) => !!a.isPayment} placeholder="Select payment account" />;
}

export function AddressFields({ value, onChange }: { value?: Address; onChange: (a: Address) => void }) {
  const v = value || {};
  const set = (k: keyof Address) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...v, [k]: e.target.value });
  return (
    <>
      <Field label="Address line 1" className="full">
        <input value={v.line1 || ''} onChange={set('line1')} />
      </Field>
      <Field label="Address line 2" className="full">
        <input value={v.line2 || ''} onChange={set('line2')} />
      </Field>
      <Field label="City">
        <input value={v.city || ''} onChange={set('city')} />
      </Field>
      <Field label="State / Province">
        <input value={v.region || ''} onChange={set('region')} />
      </Field>
      <Field label="Postal / ZIP code">
        <input value={v.postal || ''} onChange={set('postal')} />
      </Field>
      <Field label="Country">
        <input value={v.country || ''} onChange={set('country')} />
      </Field>
    </>
  );
}

// ---------- Date range ----------
export type RangePreset = 'thisMonth' | 'lastMonth' | 'thisQuarter' | 'thisFY' | 'lastFY' | 'last12' | 'all' | 'custom';

export function presetRange(p: RangePreset, fyStart: number): { from: string; to: string } {
  const t = today();
  switch (p) {
    case 'thisMonth':
      return { from: startOfMonth(t), to: endOfMonth(t) };
    case 'lastMonth': {
      const lm = addMonths(t, -1);
      return { from: startOfMonth(lm), to: endOfMonth(lm) };
    }
    case 'thisQuarter': {
      const d = parseISO(t);
      const q = Math.floor(d.getMonth() / 3) * 3;
      return { from: toISO(new Date(d.getFullYear(), q, 1)), to: toISO(new Date(d.getFullYear(), q + 3, 0)) };
    }
    case 'thisFY':
      return fiscalYearRange(t, fyStart);
    case 'lastFY':
      return fiscalYearRange(addMonths(t, -12), fyStart);
    case 'last12':
      return { from: startOfMonth(addMonths(t, -11)), to: endOfMonth(t) };
    case 'all':
      return { from: '1970-01-01', to: '2999-12-31' };
    default:
      return fiscalYearRange(t, fyStart);
  }
}

export function DateRange({
  from,
  to,
  onChange,
  fyStart,
  single,
}: {
  from?: string;
  to: string;
  onChange: (r: { from: string; to: string }) => void;
  fyStart: number;
  single?: boolean;
}) {
  const [preset, setPreset] = useState<RangePreset>('custom');
  if (single)
    return (
      <Field label="As of">
        <input type="date" value={to} onChange={(e) => onChange({ from: from || '1970-01-01', to: e.target.value })} />
      </Field>
    );
  return (
    <>
      <Field label="Date range">
        <select
          value={preset}
          onChange={(e) => {
            const p = e.target.value as RangePreset;
            setPreset(p);
            if (p !== 'custom') onChange(presetRange(p, fyStart));
          }}
        >
          <option value="custom">Custom</option>
          <option value="thisMonth">This month</option>
          <option value="lastMonth">Last month</option>
          <option value="thisQuarter">This quarter</option>
          <option value="thisFY">This fiscal year</option>
          <option value="lastFY">Last fiscal year</option>
          <option value="last12">Last 12 months</option>
          <option value="all">All dates</option>
        </select>
      </Field>
      <Field label="From">
        <input
          type="date"
          value={from === '1970-01-01' ? '' : from}
          onChange={(e) => {
            setPreset('custom');
            onChange({ from: e.target.value || '1970-01-01', to });
          }}
        />
      </Field>
      <Field label="To">
        <input
          type="date"
          value={to === '2999-12-31' ? '' : to}
          onChange={(e) => {
            setPreset('custom');
            onChange({ from: from || '1970-01-01', to: e.target.value || '2999-12-31' });
          }}
        />
      </Field>
    </>
  );
}

// ---------- Toasts ----------
const useToast = create<{ msg: string | null; show: (m: string) => void }>((set) => ({
  msg: null,
  show: (m) => {
    set({ msg: m });
    setTimeout(() => set((s) => (s.msg === m ? { msg: null } : s)), 2600);
  },
}));
export const toast = (m: string) => useToast.getState().show(m);
export function ToastHost() {
  const msg = useToast((s) => s.msg);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

export function confirmAction(msg: string) {
  return window.confirm(msg);
}

export function SearchInput({ value, onChange, placeholder = 'Search' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input type="search" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} style={{ maxWidth: 260 }} />;
}

export function TagPicker({ d, value, onChange }: { d: BizData; value?: string[]; onChange: (ids: string[]) => void }) {
  const v = value || [];
  const tags = d.tags.filter((t) => !t.archived || v.includes(t.id));
  if (!tags.length) return <span className="muted small">No tags yet — create them in Accounting → Tags.</span>;
  return (
    <div className="row wrap" style={{ gap: 6 }}>
      {tags.map((t) => {
        const on = v.includes(t.id);
        return (
          <button
            type="button"
            key={t.id}
            className={`chip ${on ? 'on' : ''}`}
            aria-pressed={on}
            onClick={() => onChange(on ? v.filter((x) => x !== t.id) : [...v, t.id])}
          >
            {on ? '✓ ' : '+ '}
            {t.group ? `${t.group}: ` : ''}
            {t.name}
          </button>
        );
      })}
    </div>
  );
}
