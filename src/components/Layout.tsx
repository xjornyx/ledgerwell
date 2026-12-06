import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import { setCurrency } from '../lib/utils';
import { Menu, ToastHost } from './ui';
import { canEdit, cloudEnabled, ROLE_LABEL, signOut, useCloud } from '../lib/cloud';

type NavItem = { to: string; label: string; icon?: string };
type NavGroup = { label: string; icon: string; base: string; items: NavItem[] };

const groups: (NavItem | NavGroup)[] = [
  { to: '/', label: 'Dashboard', icon: '◧' },
  {
    label: 'Sales & Payments',
    icon: '↗',
    base: '/sales',
    items: [
      { to: '/sales/estimates', label: 'Estimates' },
      { to: '/sales/invoices', label: 'Invoices' },
      { to: '/sales/payments-setup', label: 'Payments setup' },
      { to: '/sales/recurring', label: 'Recurring invoices' },
      { to: '/sales/checkouts', label: 'Checkouts' },
      { to: '/sales/statements', label: 'Customer statements' },
      { to: '/sales/customers', label: 'Customers' },
      { to: '/sales/products', label: 'Products & Services' },
    ],
  },
  {
    label: 'Purchases',
    icon: '↙',
    base: '/purchases',
    items: [
      { to: '/purchases/bills', label: 'Bills' },
      { to: '/purchases/receipts', label: 'Receipts' },
      { to: '/purchases/vendors', label: 'Vendors' },
      { to: '/purchases/products', label: 'Products & Services' },
    ],
  },
  {
    label: 'Accounting',
    icon: '≡',
    base: '/accounting',
    items: [
      { to: '/accounting/transactions', label: 'Transactions' },
      { to: '/accounting/reconciliation', label: 'Reconciliation' },
      { to: '/accounting/chart-of-accounts', label: 'Chart of Accounts' },
      { to: '/accounting/tags', label: 'Tags' },
    ],
  },
  {
    label: 'Banking',
    icon: '⌂',
    base: '/banking',
    items: [{ to: '/banking', label: 'Bank accounts' }],
  },
  {
    label: 'Payroll',
    icon: '☺',
    base: '/payroll',
    items: [
      { to: '/payroll/setup', label: 'Payroll setup' },
      { to: '/payroll/run', label: 'Run Payroll' },
      { to: '/payroll/employees', label: 'Employees' },
      { to: '/payroll/history', label: 'Payroll history' },
    ],
  },
  { to: '/reports', label: 'Reports', icon: '▤' },
  { to: '/settings', label: 'Settings', icon: '⚙' },
];

function isGroup(x: NavItem | NavGroup): x is NavGroup {
  return 'items' in x;
}

export default function Layout() {
  const loc = useLocation();
  const nav = useNavigate();
  const biz = useBiz();
  const businesses = useStore((s) => s.businesses);
  const switchBusiness = useStore((s) => s.switchBusiness);
  const runRecurring = useStore((s) => s.runRecurring);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const sync = useCloud((c) => c.status);
  const syncMsg = useCloud((c) => c.message);
  const role = useCloud((c) => c.roles[biz.id]);

  setCurrency(biz.settings.currency);

  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  // generate due recurring invoices on load / business switch
  useEffect(() => {
    runRecurring();
  }, [biz.id, runRecurring]);

  useEffect(() => {
    document.title = `${biz.settings.name} · Ledgerwell`;
  }, [biz.settings.name]);

  const sidebar = (
    <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Main navigation">
      <div className="brand">
        <div className="brand-mark">L</div>
        Ledgerwell
      </div>
      <div className="biz-switch">
        <select
          aria-label="Switch business"
          value={biz.id}
          onChange={(e) => {
            if (e.target.value === '__manage') nav('/settings?tab=businesses');
            else {
              switchBusiness(e.target.value);
              nav('/');
            }
          }}
        >
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.settings.name}
            </option>
          ))}
          <option value="__manage">+ Manage businesses…</option>
        </select>
      </div>
      {cloudEnabled && (
        <div className={`sync-pill ${['offline', 'conflict', 'error'].includes(sync) ? 'bad' : ''}`} role="status" title={syncMsg}>
          {{ idle: '☁ Synced', saved: '☁ All changes saved', saving: '☁ Saving…', offline: '⚠ Offline – will retry', conflict: '⚠ Changed elsewhere', error: '⚠ Not saved' }[sync]}
          {role && role !== 'owner' && <span>· {ROLE_LABEL[role]}</span>}
        </div>
      )}
      <div className="create-new">
        <Menu
          label="＋ Create new"
          items={[
            { label: 'Invoice', onClick: () => nav('/sales/invoices/new') },
            { label: 'Estimate', onClick: () => nav('/sales/estimates/new') },
            { label: 'Recurring invoice', onClick: () => nav('/sales/recurring/new') },
            { label: 'Customer', onClick: () => nav('/sales/customers?new=1') },
            { label: 'Bill', onClick: () => nav('/purchases/bills/new') },
            { label: 'Vendor', onClick: () => nav('/purchases/vendors?new=1') },
            { label: 'Receipt', onClick: () => nav('/purchases/receipts') },
            { label: 'Transaction', onClick: () => nav('/accounting/transactions?new=income') },
            { label: 'Journal entry', onClick: () => nav('/accounting/transactions?new=journal') },
            { label: 'Payroll run', onClick: () => nav('/payroll/run') },
          ]}
        />
      </div>
      <nav className="nav">
        {groups.map((g) => {
          if (!isGroup(g))
            return (
              <NavLink key={g.to} to={g.to} end={g.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
                <span className="ico">{g.icon}</span>
                {g.label}
              </NavLink>
            );
          const isOpen = expanded[g.base] ?? loc.pathname.startsWith(g.base);
          return (
            <div key={g.base}>
              <button className="nav-group-title" onClick={() => setExpanded((e) => ({ ...e, [g.base]: !isOpen }))} aria-expanded={isOpen}>
                <span className="row" style={{ gap: 10 }}>
                  <span className="ico">{g.icon}</span>
                  {g.label}
                </span>
                <span className="small">{isOpen ? '▾' : '▸'}</span>
              </button>
              {isOpen &&
                g.items.map((it) => (
                  <NavLink key={it.to} to={it.to} className={({ isActive }) => `sub ${isActive ? 'active' : ''}`}>
                    {it.label}
                  </NavLink>
                ))}
            </div>
          );
        })}
      </nav>
      {cloudEnabled && (
        <div style={{ padding: '10px 18px calc(16px + env(safe-area-inset-bottom))' }}>
          <button className="btn sm ghost" style={{ color: '#cfd8e0' }} onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      )}
    </aside>
  );

  return (
    <div className="app">
      {sidebar}
      <div className={`scrim ${open ? 'open' : ''}`} onClick={() => setOpen(false)} />
      <div className="main">
        <header className="topbar">
          <button className="btn ghost icon" style={{ color: '#fff' }} onClick={() => setOpen(true)} aria-label="Open menu">
            ☰
          </button>
          <div className="brand-mark">L</div>
          <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{biz.settings.name}</strong>
        </header>
        <main className="content">
          {cloudEnabled && (sync === 'conflict' || sync === 'error') && (
            <div className="banner warn" role="alert">
              <span>{syncMsg}</span>
              {sync === 'conflict' && (
                <button className="btn sm" onClick={() => window.location.reload()}>
                  Reload latest
                </button>
              )}
            </div>
          )}
          {cloudEnabled && role && !canEdit(role) && <div className="banner info">You have view-only access to this business. Changes you make here are not saved.</div>}
          <Outlet />
        </main>
      </div>
      <ToastHost />
    </div>
  );
}
