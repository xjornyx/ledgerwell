import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { LogoMark } from '../components/Logo';
import type { Session } from '@supabase/supabase-js';
import { cloudEnabled, deviceBusinesses, importLocal, loadFromCloud, signOut, supabase, useCloud } from '../lib/cloud';
import { useStore } from '../lib/store';
import { ToastHost } from '../components/ui';
import { passwordProblems } from '../lib/passwords';
import { Landing } from './Landing';

type Mode = 'signin' | 'signup' | 'forgot' | 'reset' | 'mfa' | 'check-email';

const redirectTo = () => window.location.origin + window.location.pathname;

function Shell({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="auth-wrap">
      <div className="auth-card card card-pad">
        <a className="auth-brand" href="#/" aria-label="Ledgerwell home">
          <LogoMark />
          <strong>Ledgerwell</strong>
        </a>
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
        {children}
      </div>
      <a className="auth-home" href="#/">
        ← Back to home
      </a>
      <ToastHost />
    </div>
  );
}

function PasswordInput({ value, onChange, autoComplete, label = 'Password' }: { value: string; onChange: (v: string) => void; autoComplete: string; label?: string }) {
  const [show, setShow] = useState(false);
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="row" style={{ gap: 6 }}>
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required maxLength={72} />
        <button type="button" className="btn sm" onClick={() => setShow((s) => !s)} aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}>
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  );
}

function Rules({ password }: { password: string }) {
  const missing = passwordProblems(password);
  if (!password) return <p className="muted small">Use at least 10 characters, with upper- and lower-case letters and a number.</p>;
  return missing.length ? <p className="small warn-text">Still needs {missing.join(', ')}.</p> : <p className="small ok-text">✓ Strong enough</p>;
}

function AuthForms({ initial = 'signin' as Mode, onSignedIn }: { initial?: Mode; onSignedIn?: () => void }) {
  const [mode, setMode] = useState<Mode>(initial);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const sb = supabase!;

  useEffect(() => {
    setError('');
    setNote('');
  }, [mode]);

  const submit = (fn: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'check-email')
    return (
      <Shell title="Check your email" sub={<>We sent a confirmation link to <strong>{email}</strong>. Open it on this device to finish creating your account.</>}>
        <button className="btn" onClick={() => setMode('signin')}>
          Back to sign in
        </button>
      </Shell>
    );

  if (mode === 'mfa')
    return (
      <Shell title="Two-step verification" sub="Enter the 6-digit code from your authenticator app.">
        <form className="stack" onSubmit={submit(async () => {
          const { data: f } = await sb.auth.mfa.listFactors();
          const factor = f?.totp.find((x) => x.status === 'verified');
          if (!factor) throw new Error('No authenticator is set up for this account.');
          const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
          if (error) throw new Error('That code is not right, or it has expired. Try the newest one.');
          onSignedIn?.();
        })}>
          <label className="field">
            Code
            <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required autoFocus />
          </label>
          {error && <p className="danger-text small" role="alert">{error}</p>}
          <button className="btn primary" disabled={busy}>Verify</button>
          <button type="button" className="btn ghost" onClick={() => void signOut()}>Sign out</button>
        </form>
      </Shell>
    );

  if (mode === 'reset')
    return (
      <Shell title="Choose a new password">
        <form className="stack" onSubmit={submit(async () => {
          if (passwordProblems(password).length) throw new Error('Please choose a stronger password.');
          if (password !== password2) throw new Error('The two passwords do not match.');
          const { error } = await sb.auth.updateUser({ password });
          if (error) throw error;
          window.location.replace(redirectTo());
        })}>
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" label="New password" />
          <Rules password={password} />
          <PasswordInput value={password2} onChange={setPassword2} autoComplete="new-password" label="Repeat new password" />
          {error && <p className="danger-text small" role="alert">{error}</p>}
          <button className="btn primary" disabled={busy}>Save new password</button>
        </form>
      </Shell>
    );

  if (mode === 'forgot')
    return (
      <Shell title="Reset your password" sub="We'll email you a link to choose a new password.">
        <form className="stack" onSubmit={submit(async () => {
          await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectTo() });
          // Same message whether or not the account exists, so nobody can probe for accounts.
          setNote('If an account uses that email, a reset link is on its way. Check your inbox and spam folder.');
        })}>
          <label className="field">
            Email
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          {note && <p className="ok-text small" role="status">{note}</p>}
          {error && <p className="danger-text small" role="alert">{error}</p>}
          <button className="btn primary" disabled={busy}>Send reset link</button>
          <button type="button" className="btn ghost" onClick={() => setMode('signin')}>Back to sign in</button>
        </form>
      </Shell>
    );

  if (mode === 'signup')
    return (
      <Shell title="Create your account" sub="Your books are private to you and the people you invite.">
        <form className="stack" onSubmit={submit(async () => {
          if (passwordProblems(password).length) throw new Error('Please choose a stronger password.');
          if (password !== password2) throw new Error('The two passwords do not match.');
          const { error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirectTo() } });
          if (error) throw error;
          setMode('check-email');
        })}>
          <label className="field">
            Work email
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
          </label>
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
          <Rules password={password} />
          <PasswordInput value={password2} onChange={setPassword2} autoComplete="new-password" label="Repeat password" />
          {error && <p className="danger-text small" role="alert">{error}</p>}
          <button className="btn primary" disabled={busy}>Create account</button>
          <p className="small muted center">
            Already have an account?{' '}
            <a className="link" href="#/login">Sign in</a>
          </p>
        </form>
      </Shell>
    );

  return (
    <Shell title="Sign in">
      <form className="stack" onSubmit={submit(async () => {
        const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
        if (error) {
          if (/confirm/i.test(error.message)) throw new Error('Please confirm your email first. Check your inbox for the link.');
          throw new Error('Email or password is incorrect.');
        }
        const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') setMode('mfa');
        else onSignedIn?.();
      })}>
        <label className="field">
          Email
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
        {error && <p className="danger-text small" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="link small" onClick={() => setMode('forgot')}>Forgot password?</button>
          <a className="link small" href="#/signup">Create an account</a>
        </div>
      </form>
    </Shell>
  );
}

function Onboarding({ onDone }: { onDone: () => void }) {
  const addBusiness = useStore((s) => s.addBusiness);
  const [name, setName] = useState('');
  const local = deviceBusinesses().filter((b) => !/\(Demo\)$/.test(b.settings.name) || b.invoices.length > 0);
  return (
    <Shell title="Set up your business" sub="You can add more businesses later.">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          addBusiness(name.trim().slice(0, 200));
          onDone();
        }}
      >
        <label className="field">
          Business name
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} autoFocus />
        </label>
        <button className="btn primary">Create business</button>
      </form>
      {local.length > 0 && (
        <div className="stack" style={{ marginTop: 18 }}>
          <p className="muted small">Or copy the books already saved in this browser into your account:</p>
          {local.map((b) => (
            <button
              key={b.id}
              className="btn"
              onClick={() => {
                importLocal([b]);
                onDone();
              }}
            >
              Import “{b.settings.name}”
            </button>
          ))}
        </div>
      )}
      <button
        className="btn ghost"
        style={{ marginTop: 12 }}
        onClick={() => {
          addBusiness('', true);
          onDone();
        }}
      >
        Explore with demo data instead
      </button>
      <button className="btn ghost" onClick={() => void signOut()}>Sign out</button>
    </Shell>
  );
}

/** Shows the login screens until the user is signed in (with 2-step verification when enrolled) and their books are loaded. */
/** Which public screen the address asks for: #/signup, #/login, or the landing page. */
function usePublicScreen() {
  const read = () => (/^#\/(signup|register)/.test(window.location.hash) ? 'signup' : /^#\/(login|signin)/.test(window.location.hash) ? 'signin' : 'landing');
  const [screen, setScreen] = useState<'landing' | 'signup' | 'signin'>(read);
  useEffect(() => {
    const on = () => {
      setScreen(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return screen;
}

export function AuthGate({ children }: { children: ReactNode }) {
  const screen = usePublicScreen();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovery, setRecovery] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);
  const [phase, setPhase] = useState<'loading' | 'onboarding' | 'ready' | 'error'>('loading');
  const [err, setErr] = useState('');
  const hasBiz = useStore((s) => s.businesses.length > 0);
  const loaded = useCloud((s) => s.loaded);

  useEffect(() => {
    if (!cloudEnabled) return;
    const sb = supabase!;
    void sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') setPhase('loading');
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session || recovery) return;
    let cancelled = false;
    void (async () => {
      const { data: aal } = await supabase!.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        if (!cancelled) setNeedsMfa(true);
        return;
      }
      setNeedsMfa(false);
      if (useCloud.getState().loaded) return;
      try {
        const n = await loadFromCloud();
        if (!cancelled) setPhase(n ? 'ready' : 'onboarding');
      } catch (e) {
        if (!cancelled) {
          setErr(e instanceof Error ? e.message : String(e));
          setPhase('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session, recovery]);

  if (!cloudEnabled) return <>{children}</>;
  if (session === undefined) return <div className="empty">Loading…</div>;
  if (recovery) return <AuthForms initial="reset" />;
  if (!session) {
    if (screen === 'landing') return <Landing onSignUp={() => (window.location.hash = '#/signup')} onLogIn={() => (window.location.hash = '#/login')} />;
    return <AuthForms key={screen} initial={screen} onSignedIn={() => (window.location.hash = '#/')} />;
  }
  if (needsMfa) return <AuthForms initial="mfa" onSignedIn={() => setSession({ ...session })} />;
  if (phase === 'error')
    return (
      <Shell title="Could not load your books" sub={err}>
        <button className="btn primary" onClick={() => window.location.reload()}>Try again</button>
        <button className="btn ghost" onClick={() => void signOut()}>Sign out</button>
      </Shell>
    );
  if (phase === 'onboarding' && !hasBiz) return <Onboarding onDone={() => setPhase('ready')} />;
  if (!loaded || !hasBiz) return <div className="empty">Loading your books…</div>;
  return <>{children}</>;
}
