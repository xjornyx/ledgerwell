import { ToastHost } from '../components/ui';

const FEATURES = [
  { icon: '🧾', title: 'Invoices & quotes, your design', text: 'Five layouts, your logo, colors and wording. Turn a quote into an invoice in one click, take deposits, and send reminders on schedule.' },
  { icon: '📒', title: 'Bookkeeping that balances', text: 'Every sale, bill and payment is posted with proper double-entry accounting. Import bank statements, split transactions, reconcile.' },
  { icon: '📊', title: 'Reports you can hand to your accountant', text: 'Profit & loss, balance sheet, cash flow, sales tax, aged receivables, trial balance and more, ready to print or export.' },
  { icon: '👥', title: 'Payroll and contractors', text: 'Pay employees with withholdings and pay stubs, track contractor payments for year-end forms.' },
  { icon: '🤝', title: 'Built for teams', text: 'Invite your bookkeeper or staff as owner, admin, editor or view-only. See who changed what in the activity log.' },
  { icon: '📱', title: 'Computer and phone', text: 'Use it in any browser, install it on your iPhone, Android, Windows or Mac, and pick up where you left off.' },
];

const SECURITY = [
  'Each company’s books are sealed off from every other company inside the database itself.',
  'Strong passwords, email confirmation and optional two-step codes from your phone.',
  'Card details never touch Ledgerwell: customers pay on your payment provider’s secure page.',
  'Every change is recorded with who made it and when.',
];

export function Landing({ onSignUp, onLogIn }: { onSignUp: () => void; onLogIn: () => void }) {
  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <a className="lp-brand" href="#/" aria-label="Ledgerwell home">
            <span className="brand-mark">L</span> Ledgerwell
          </a>
          <nav className="lp-links" aria-label="Page sections">
            <a href="#features" onClick={(e) => jump(e, 'features')}>Features</a>
            <a href="#security" onClick={(e) => jump(e, 'security')}>Security</a>
            <a href="#devices" onClick={(e) => jump(e, 'devices')}>Devices</a>
          </nav>
          <div className="lp-actions">
            <button className="btn ghost lp-login" onClick={onLogIn}>
              Log in
            </button>
            <button className="btn primary" onClick={onSignUp}>
              Create free account
            </button>
          </div>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-wrap lp-hero-in">
            <div className="lp-hero-text">
              <p className="lp-eyebrow">Small-business accounting</p>
              <h1>Get paid faster and keep your books straight, without the busywork.</h1>
              <p className="lp-lead">Ledgerwell brings invoices, quotes, bookkeeping, payroll and reports together in one place, on your computer and your phone.</p>
              <div className="lp-cta">
                <button className="btn primary lg" onClick={onSignUp}>
                  Create free account
                </button>
                <button className="btn lg" onClick={onLogIn}>
                  I already have an account
                </button>
              </div>
              <p className="lp-note">Free to start. No card needed.</p>
            </div>
            <div className="lp-hero-art" aria-hidden>
              <div className="lp-doc">
                <div className="lp-doc-band" />
                <div className="lp-doc-row">
                  <span className="lp-doc-logo">L</span>
                  <div className="lp-doc-title">INVOICE</div>
                </div>
                <div className="lp-doc-lines">
                  <i style={{ width: '58%' }} />
                  <i style={{ width: '40%' }} />
                </div>
                <div className="lp-doc-table">
                  <div className="lp-doc-th" />
                  {[72, 54, 64].map((w) => (
                    <div key={w} className="lp-doc-tr">
                      <i style={{ width: `${w}%` }} />
                      <b />
                    </div>
                  ))}
                </div>
                <div className="lp-doc-total">
                  <span>Amount due</span>
                  <strong>$2,480.00</strong>
                </div>
              </div>
              <div className="lp-chip lp-chip-a">
                <span className="lp-dot ok" /> Paid · $1,250.00
              </div>
              <div className="lp-chip lp-chip-b">
                <span className="lp-dot info" /> Quote accepted
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="lp-section">
          <div className="lp-wrap">
            <h2>Everything a small business runs on</h2>
            <p className="lp-sub">From the first quote to the year-end report.</p>
            <div className="lp-grid">
              {FEATURES.map((f) => (
                <article key={f.title} className="lp-card">
                  <div className="lp-icon" aria-hidden>
                    {f.icon}
                  </div>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-section lp-steps-sec">
          <div className="lp-wrap">
            <h2>Up and running in minutes</h2>
            <ol className="lp-steps">
              <li>
                <strong>Create your account</strong>
                <span>Confirm your email and add your business.</span>
              </li>
              <li>
                <strong>Design your invoice</strong>
                <span>Pick a layout, add your logo and colors.</span>
              </li>
              <li>
                <strong>Send and get paid</strong>
                <span>Payments land in your books automatically.</span>
              </li>
            </ol>
          </div>
        </section>

        <section id="security" className="lp-section lp-dark">
          <div className="lp-wrap lp-split">
            <div>
              <p className="lp-eyebrow light">Security</p>
              <h2>Your numbers stay yours</h2>
              <p className="lp-sub light">Financial records deserve more than a password. Ledgerwell is built and tested so that only the people you invite can see your books.</p>
            </div>
            <ul className="lp-checks">
              {SECURITY.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        </section>

        <section id="devices" className="lp-section">
          <div className="lp-wrap">
            <h2>Works where you work</h2>
            <div className="lp-devices">
              {[
                ['💻', 'Windows & Mac', 'In the browser, or installed as an app'],
                ['📱', 'iPhone & iPad', 'Add to Home Screen from Safari'],
                ['🤖', 'Android', 'Install from Chrome'],
              ].map(([i, t, s]) => (
                <div key={t} className="lp-device">
                  <span aria-hidden>{i}</span>
                  <strong>{t}</strong>
                  <span className="muted small">{s}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-final">
          <div className="lp-wrap lp-final-in">
            <h2>Ready to get your books in order?</h2>
            <div className="lp-cta">
              <button className="btn primary lg" onClick={onSignUp}>
                Create free account
              </button>
              <button className="btn lg lp-ghost-light" onClick={onLogIn}>
                Log in
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-in">
          <span>© {new Date().getFullYear()} Ledgerwell</span>
          <button className="link small" onClick={onLogIn}>
            Client login
          </button>
        </div>
      </footer>
      <ToastHost />
    </div>
  );
}

function jump(e: React.MouseEvent, id: string) {
  // The app uses #/ for screens, so scroll instead of changing the address.
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
}
