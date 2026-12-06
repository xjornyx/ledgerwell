import { useEffect, useState, type FormEvent } from 'react';
import type { Factor } from '@supabase/supabase-js';
import { ROLE_LABEL, signOut, supabase, useCloud, type Role } from '../lib/cloud';
import { useBiz } from '../lib/store';
import { fmtDate } from '../lib/utils';
import { Badge, confirmAction, toast } from '../components/ui';
import { passwordProblems } from '../lib/passwords';

export function AccountSecurity() {
  const sb = supabase!;
  const [email, setEmail] = useState('');
  const [factors, setFactors] = useState<Factor[]>([]);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const [{ data: u }, { data: f }] = await Promise.all([sb.auth.getUser(), sb.auth.mfa.listFactors()]);
    setEmail(u.user?.email ?? '');
    setFactors(f?.all ?? []);
  };
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (passwordProblems(next).length) return toast(`New password needs ${passwordProblems(next).join(', ')}`);
    setBusy(true);
    // Re-check the current password first, so an unattended open session can't change it.
    const check = await sb.auth.signInWithPassword({ email, password: cur });
    if (check.error) {
      setBusy(false);
      return toast('Your current password is not correct');
    }
    const { error } = await sb.auth.updateUser({ password: next });
    setBusy(false);
    if (error) return toast(error.message);
    setCur('');
    setNext('');
    toast('Password changed');
  };

  const verified = factors.filter((f) => f.factor_type === 'totp' && f.status === 'verified');

  return (
    <div className="stack">
      <div className="card card-pad stack">
        <h3>Your login</h3>
        <p>
          Signed in as <strong>{email}</strong>
        </p>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn" onClick={() => void signOut()}>
            Sign out
          </button>
          <button
            className="btn"
            onClick={() => confirmAction('Sign out on every phone and computer where you are signed in?') && void signOut(true)}
          >
            Sign out everywhere
          </button>
        </div>
      </div>

      <form className="card card-pad stack" onSubmit={changePassword}>
        <h3>Change password</h3>
        <div className="form-grid">
          <label className="field">
            Current password
            <input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required />
          </label>
          <label className="field">
            New password
            <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required maxLength={72} />
          </label>
        </div>
        <p className="muted small">At least 10 characters, with upper- and lower-case letters and a number.</p>
        <div>
          <button className="btn primary" disabled={busy}>
            Change password
          </button>
        </div>
      </form>

      <div className="card card-pad stack">
        <h3>
          Two-step verification {verified.length ? <Badge tone="ok">On</Badge> : <Badge tone="warn">Off</Badge>}
        </h3>
        <p className="muted">
          After your password, Ledgerwell also asks for a 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password…).
          Strongly recommended for anyone who can see payroll or bank details.
        </p>
        {verified.map((f) => (
          <div key={f.id} className="row wrap" style={{ gap: 10 }}>
            <span>Authenticator app · added {fmtDate(f.created_at.slice(0, 10))}</span>
            <button
              className="btn sm"
              onClick={async () => {
                if (!confirmAction('Turn off two-step verification? Your account will only be protected by your password.')) return;
                const { error } = await sb.auth.mfa.unenroll({ factorId: f.id });
                if (error) return toast(error.message);
                toast('Two-step verification turned off');
                void refresh();
              }}
            >
              Turn off
            </button>
          </div>
        ))}
        {!verified.length && !enroll && (
          <div>
            <button
              className="btn primary"
              onClick={async () => {
                // Remove abandoned, unverified attempts first.
                for (const f of factors.filter((x) => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
                const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
                if (error) return toast(error.message);
                setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
              }}
            >
              Turn on two-step verification
            </button>
          </div>
        )}
        {enroll && (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.trim() });
              if (error) return toast('That code is not right. Try the newest one from the app.');
              setEnroll(null);
              setCode('');
              toast('Two-step verification is on');
              void refresh();
            }}
          >
            <p>1. Scan this code with your authenticator app:</p>
            <img className="qr" src={enroll.qr} alt="QR code for your authenticator app" />
            <p className="small muted">
              Can't scan? Enter this key instead: <code style={{ userSelect: 'all' }}>{enroll.secret}</code>
            </p>
            <label className="field" style={{ maxWidth: 220 }}>
              2. Enter the 6-digit code it shows
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required />
            </label>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn primary">Verify and turn on</button>
              <button type="button" className="btn" onClick={() => setEnroll(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

type Member = { user_id: string; email: string; role: Role; created_at: string };

export function Team() {
  const biz = useBiz();
  const sb = supabase!;
  const myRole = useCloud((c) => c.roles[biz.id]);
  const manage = myRole === 'owner' || myRole === 'admin';
  const [members, setMembers] = useState<Member[]>([]);
  const [me, setMe] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const [log, setLog] = useState<{ created_at: string; action: string; user_id: string | null }[]>([]);

  const load = async () => {
    const [{ data, error }, { data: u }] = await Promise.all([sb.rpc('list_members', { p_business: biz.id }), sb.auth.getUser()]);
    if (error) return toast(error.message);
    setMembers((data ?? []) as Member[]);
    setMe(u.user?.id ?? '');
    if (manage) {
      const { data: l } = await sb.from('audit_log').select('created_at, action, user_id').eq('business_id', biz.id).order('created_at', { ascending: false }).limit(30);
      setLog(l ?? []);
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz.id, manage]);

  const emailOf = (id: string | null) => members.find((m) => m.user_id === id)?.email ?? 'a former member';
  const roles: Role[] = myRole === 'owner' ? ['owner', 'admin', 'editor', 'viewer'] : ['admin', 'editor', 'viewer'];

  return (
    <div className="stack">
      <div className="card card-pad stack">
        <h3>People with access to {biz.settings.name}</h3>
        <p className="muted small">
          <strong>Owner</strong>: everything, including deleting the business. <strong>Admin</strong>: everything except owners.{' '}
          <strong>Editor</strong>: can change the books. <strong>View only</strong>: can look, not change.
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Role</th>
                <th>Since</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.user_id}>
                  <td>
                    {m.email} {m.user_id === me && <span className="muted">(you)</span>}
                  </td>
                  <td>
                    {manage && m.user_id !== me && (m.role !== 'owner' || myRole === 'owner') ? (
                      <select
                        value={m.role}
                        aria-label={`Role for ${m.email}`}
                        onChange={async (e) => {
                          const { error } = await sb.rpc('set_member', { p_business: biz.id, p_email: m.email, p_role: e.target.value });
                          if (error) return toast(error.message);
                          toast('Role updated');
                          void load();
                        }}
                      >
                        {roles.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      ROLE_LABEL[m.role]
                    )}
                  </td>
                  <td>{fmtDate(m.created_at.slice(0, 10))}</td>
                  <td className="right">
                    {((manage && (m.role !== 'owner' || myRole === 'owner')) || m.user_id === me) && (
                      <button
                        className="btn sm"
                        onClick={async () => {
                          const self = m.user_id === me;
                          if (!confirmAction(self ? `Leave ${biz.settings.name}? You will lose access.` : `Remove ${m.email}? They lose access immediately.`)) return;
                          const { error } = await sb.rpc('remove_member', { p_business: biz.id, p_user: m.user_id });
                          if (error) return toast(error.message);
                          if (self) window.location.reload();
                          else void load();
                        }}
                      >
                        {m.user_id === me ? 'Leave' : 'Remove'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {manage && (
        <form
          className="card card-pad stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const { error } = await sb.rpc('set_member', { p_business: biz.id, p_email: email.trim(), p_role: role });
            if (error) return toast(error.message);
            toast(`${email} now has access`);
            setEmail('');
            void load();
          }}
        >
          <h3>Add a person</h3>
          <p className="muted small">They need to create their own Ledgerwell account first (and confirm their email). Then add them here.</p>
          <div className="form-grid">
            <label className="field">
              Their email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="field">
              Role
              <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <button className="btn primary">Give access</button>
          </div>
        </form>
      )}

      {manage && log.length > 0 && (
        <div className="card card-pad stack">
          <h3>Recent activity</h3>
          <ul className="plain small">
            {log.map((l, i) => (
              <li key={i}>
                {new Date(l.created_at).toLocaleString()} — {emailOf(l.user_id)} —{' '}
                {{ 'business.create': 'created the business', 'business.save': 'saved changes', 'member.set': 'changed access', 'member.remove': 'removed a person' }[l.action] ?? l.action}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
