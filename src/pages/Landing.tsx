import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import '@fontsource-variable/instrument-sans';
import '@fontsource/dm-mono/400.css';
import '@fontsource/dm-mono/500.css';
import './landing.css';
import { ToastHost } from '../components/ui';
import { LogoMark } from '../components/Logo';

/* Page plan (software, fintech palette dealt by the taste skill):
   palette charcoal-room-sage: a near-black ground lets the light product UI carry the page,
   and the muted green reads as money settled rather than a sales sticker.
   type instrument (Instrument Sans + DM Mono for figures only) · buttons pill · mark wordmark
   rhythm space · close-word · footer-columns.
   Hero entrance: headline words rise once; the invoice in the frame turns Paid and posts to the books.
   Moment: word-highlight on the security statement. */

type Feature = { icon: ReactNode; title: string; text: string };

const I = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

const FEATURES: Feature[] = [
  {
    icon: I(<><path d="M6 3h9l3 3v15H6z" /><path d="M9 9h6M9 13h6M9 17h3" /></>),
    title: 'Invoices and quotes in your own design',
    text: 'Five layouts, your logo, colours and wording. A quote turns into an invoice in one click, with deposits and scheduled reminders.',
  },
  {
    icon: I(<><path d="M4 5h16v14H4z" /><path d="M12 5v14M4 10h16" /></>),
    title: 'Double-entry books that balance',
    text: 'Every sale, bill and payment is posted to the right accounts. Import bank statements, split transactions and reconcile.',
  },
  {
    icon: I(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
    title: 'Reports for your accountant',
    text: 'Profit and loss, balance sheet, cash flow, sales tax, aged receivables and trial balance, ready to print or export.',
  },
  {
    icon: I(<><circle cx="9" cy="8" r="3.5" /><path d="M3 20c.8-3.4 3.2-5 6-5s5.2 1.6 6 5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 15c1.4.8 2.2 2.4 2.5 5" /></>),
    title: 'Payroll and contractors',
    text: 'Pay staff with withholdings and pay stubs, and keep contractor payments ready for year-end forms.',
  },
  {
    icon: I(<><path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6z" /><path d="M9 12l2 2 4-4" /></>),
    title: 'Roles for your team',
    text: 'Invite a bookkeeper or staff as owner, admin, editor or view-only, and see who changed what.',
  },
  {
    icon: I(<><rect x="2" y="4" width="14" height="10" rx="1.5" /><path d="M6 18h6" /><rect x="17" y="8" width="5" height="12" rx="1.2" /></>),
    title: 'On your computer and your phone',
    text: 'Use it in any browser, or install it on Windows, Mac, iPhone, iPad and Android.',
  },
];

const SECURITY = [
  ['Sealed per company', 'Each company’s books are walled off from every other company inside the database itself.'],
  ['Strong sign-in', 'Long passwords, email confirmation and optional two-step codes from an authenticator app.'],
  ['No card numbers here', 'Customers pay on your payment provider’s own page, so card details never reach Ledgerwell.'],
  ['A record of every change', 'Each save is logged with who made it and when.'],
];

const STATEMENT = 'Only the people you invite can see your books.';

export function Landing({ onSignUp, onLogIn }: { onSignUp: () => void; onLogIn: () => void }) {
  useEffect(() => {
    document.documentElement.classList.add('lp-doc');
    return () => document.documentElement.classList.remove('lp-doc');
  }, []);

  return (
    <div className="lp">
      <a className="lp-skip" href="#lp-main" onClick={(e) => jump(e, 'lp-main')}>
        Skip to content
      </a>
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <a className="lp-mark" href="#/" aria-label="Ledgerwell home">
            <LogoMark size={28} tone="sage" />
            Ledgerwell
          </a>
          <nav className="lp-links" aria-label="Page sections">
            <a href="#features" onClick={(e) => jump(e, 'features')}>
              Features
            </a>
            <a href="#security" onClick={(e) => jump(e, 'security')}>
              Security
            </a>
          </nav>
          <div className="lp-actions">
            <button className="lp-btn lp-btn-quiet" onClick={onLogIn}>
              Log in
            </button>
            <button className="lp-btn lp-btn-main" onClick={onSignUp}>
              Create free account
            </button>
          </div>
        </div>
      </header>

      <main id="lp-main" tabIndex={-1}>
        <section className="lp-hero">
          <div className="lp-wrap">
            <div className="lp-hero-top">
              <h1 className="lp-h1">
                <Words text="Small-business accounting, from the first quote to the year-end report." />
              </h1>
              <div className="lp-hero-side">
                <p className="lp-lead">
                  Invoices and quotes in your own design, double-entry books, payroll and reports, on your computer and your phone.
                </p>
                <div className="lp-cta">
                  <button className="lp-btn lp-btn-main lp-btn-lg" onClick={onSignUp}>
                    Create free account
                  </button>
                  <button className="lp-btn lp-btn-line lp-btn-lg" onClick={onLogIn}>
                    Log in
                  </button>
                </div>
                <p className="lp-fact">Free to start. No card needed.</p>
              </div>
            </div>
            <ProductFrame />
          </div>
        </section>

        <section className="lp-sec lp-flow" aria-labelledby="flow-h">
          <div className="lp-wrap">
            <h2 id="flow-h" className="lp-h2">
              A quote becomes an invoice becomes a line in your books.
            </h2>
            <p className="lp-sub">Nothing is typed twice. Accept, bill, get paid, and the entries post themselves.</p>
            <ol className="lp-steps">
              <li className="lp-step">
                <span className="lp-step-k">Quote Q-118</span>
                <div className="lp-mini">
                  <div className="lp-mini-row">
                    <span>Patio and planting</span>
                    <span className="lp-num">$4,960.00</span>
                  </div>
                  <span className="lp-pill lp-pill-ok">Accepted by client</span>
                </div>
                <p>Your customer accepts online. One click turns it into an invoice.</p>
              </li>
              <li className="lp-step">
                <span className="lp-step-k">Invoice INV-1043</span>
                <div className="lp-mini">
                  <div className="lp-mini-row">
                    <span>Deposit, 30%</span>
                    <span className="lp-num">$1,488.00</span>
                  </div>
                  <div className="lp-mini-row lp-muted">
                    <span>Reminder</span>
                    <span>3 days before due</span>
                  </div>
                </div>
                <p>Take a deposit up front and let reminders go out on schedule.</p>
              </li>
              <li className="lp-step">
                <span className="lp-step-k">Bank deposit</span>
                <div className="lp-mini">
                  <div className="lp-mini-row">
                    <span>Matched to INV-1043</span>
                    <span className="lp-num">$1,488.00</span>
                  </div>
                  <span className="lp-pill lp-pill-ok">Reconciled</span>
                </div>
                <p>The payment lands in your books and matches your bank statement.</p>
              </li>
            </ol>
          </div>
        </section>

        <section id="features" className="lp-sec lp-features" aria-labelledby="feat-h">
          <div className="lp-wrap lp-feat-grid">
            <div className="lp-feat-head">
              <h2 id="feat-h" className="lp-h2">
                Everything the books need, in one place.
              </h2>
              <p className="lp-sub">For owners who do their own books, and the bookkeepers who help them.</p>
            </div>
            <ul className="lp-feat-list">
              {FEATURES.map((f) => (
                <li key={f.title}>
                  <span className="lp-feat-icon">{f.icon}</span>
                  <div>
                    <h3>{f.title}</h3>
                    <p>{f.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="security" className="lp-sec lp-security" aria-labelledby="sec-h">
          <div className="lp-wrap">
            <h2 id="sec-h" className="lp-h2 lp-h2-small">
              Security
            </h2>
            <Highlight text={STATEMENT} strong="invite" />
            <dl className="lp-sec-grid">
              {SECURITY.map(([t, d]) => (
                <div key={t}>
                  <dt>{t}</dt>
                  <dd>{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="lp-close" aria-labelledby="close-h">
          <div className="lp-wrap">
            <h2 id="close-h" className="lp-close-line">
              Set up your business in a few minutes.
            </h2>
            <div className="lp-cta">
              <button className="lp-btn lp-btn-main lp-btn-lg" onClick={onSignUp}>
                Create free account
              </button>
              <button className="lp-btn lp-btn-line lp-btn-lg" onClick={onLogIn}>
                Log in
              </button>
            </div>
            <p className="lp-close-word" aria-hidden>
              Ledgerwell
            </p>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-in">
          <div>
            <span className="lp-mark">
              <LogoMark size={26} tone="sage" />
              Ledgerwell
            </span>
            <p>Accounting for small businesses.</p>
          </div>
          <nav aria-label="Product">
            <h3>Product</h3>
            <a href="#features" onClick={(e) => jump(e, 'features')}>
              Features
            </a>
            <a href="#security" onClick={(e) => jump(e, 'security')}>
              Security
            </a>
          </nav>
          <nav aria-label="Account">
            <h3>Account</h3>
            <button className="lp-link" onClick={onSignUp}>
              Create an account
            </button>
            <button className="lp-link" onClick={onLogIn}>
              Client login
            </button>
          </nav>
          <p className="lp-copy">© {new Date().getFullYear()} Ledgerwell</p>
        </div>
      </footer>
      <ToastHost />
    </div>
  );
}

/** Each word rises once out of its own mask; the text stays plain for screen readers. */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(' ').map((w, i) => (
        <Fragment key={i}>
          <span className="lp-w">
            <span style={{ animationDelay: `${120 + i * 38}ms` }}>{w}</span>
          </span>{' '}
        </Fragment>
      ))}
    </>
  );
}

/** The statement rests at half ink and turns to full ink word by word as it crosses the middle of the screen. */
function Highlight({ text, strong }: { text: string; strong: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el?.classList.add('lp-hl-done');
      return;
    }
    const words = [...el.querySelectorAll<HTMLElement>('.lp-hl-w')];
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      // 0 when the statement's top reaches 85% of the screen, 1 when its bottom passes 45%.
      const p = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (vh * 0.4 + r.height)));
      const lit = Math.round(p * words.length);
      words.forEach((w, i) => w.classList.toggle('on', i < lit));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <p ref={ref} className="lp-hl">
      {text.split(' ').map((w, i) => (
        <span key={i}>
          <span className={`lp-hl-w${w.replace(/\W/g, '') === strong ? ' lp-hl-strong' : ''}`}>{w}</span>{' '}
        </span>
      ))}
    </p>
  );
}

/** The product itself, as live HTML: an invoice that turns Paid and posts to the books once, on load. */
function ProductFrame() {
  return (
    <div className="lp-frame" aria-label="Ledgerwell showing an invoice being paid and posted to the books" role="img">
      <div className="lp-app">
        <aside className="lp-app-side">
          <span className="lp-app-brand">
            <LogoMark size={20} />
            Ledgerwell
          </span>
          {['Dashboard', 'Invoices', 'Quotes', 'Customers', 'Bookkeeping', 'Reports', 'Payroll'].map((n) => (
            <span key={n} className={n === 'Invoices' ? 'on' : undefined}>
              {n}
            </span>
          ))}
        </aside>
        <div className="lp-app-main">
          <div className="lp-app-bar">
            <div>
              <span className="lp-app-k">Invoice INV-1042</span>
              <strong>Harbor &amp; Pine Landscaping</strong>
            </div>
            <span className="lp-status">
              <span className="lp-status-sent">Sent</span>
              <span className="lp-status-paid">Paid</span>
            </span>
          </div>
          <div className="lp-inv">
            <div className="lp-inv-head">
              <span>Item</span>
              <span>Qty</span>
              <span>Rate</span>
              <span>Amount</span>
            </div>
            {[
              ['Spring cleanup, crew of 3', '18 h', '65.00', '1,170.00'],
              ['Mulch, delivered and spread', '4 yd³', '80.00', '320.00'],
              ['Hedge trimming', '1', '240.00', '240.00'],
            ].map(([a, b, c, d]) => (
              <div key={a} className="lp-inv-row">
                <span>{a}</span>
                <span className="lp-num">{b}</span>
                <span className="lp-num">{c}</span>
                <span className="lp-num">{d}</span>
              </div>
            ))}
            <div className="lp-inv-sum">
              <span>Subtotal</span>
              <span className="lp-num">1,730.00</span>
              <span>Sales tax 8%</span>
              <span className="lp-num">138.40</span>
              <strong>Total</strong>
              <strong className="lp-num">$1,868.40</strong>
            </div>
          </div>
        </div>
        <div className="lp-app-journal">
          <span className="lp-app-k">Posted to your books</span>
          <div className="lp-j">
            <div className="lp-j-row">
              <span>Cash at bank</span>
              <span className="lp-num">Dr 1,868.40</span>
            </div>
            <div className="lp-j-row">
              <span>Accounts receivable</span>
              <span className="lp-num">Cr 1,868.40</span>
            </div>
          </div>
          <span className="lp-j-ok">Balanced</span>
        </div>
      </div>
    </div>
  );
}

function jump(e: React.MouseEvent, id: string) {
  // The app uses #/ for screens, so scroll instead of changing the address.
  e.preventDefault();
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  if (id === 'lp-main') el.focus();
}
