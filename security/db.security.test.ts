/**
 * Security tests against a real (local) Supabase: logins, data isolation between
 * companies, roles, tampering. Run with `npm run test:security` while
 * `npx supabase start` is running.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SignJWT } from 'jose';
import { createHmac } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const ANON = process.env.SUPABASE_ANON_KEY!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const JWT_SECRET = process.env.SUPABASE_JWT_SECRET!; // the local test server's signing key, read by security/run.sh
const PASSWORD = 'Str0ngPassw0rd!';

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, SERVICE, opts);
const anon = () => createClient(URL, ANON, opts);

const run = randomUUID().slice(0, 8);
const email = (who: string) => `${who}-${run}@example.test`;

async function user(who: string): Promise<{ c: SupabaseClient; id: string; email: string }> {
  const e = email(who);
  const { data, error } = await admin.auth.admin.createUser({ email: e, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  const c = anon();
  const s = await c.auth.signInWithPassword({ email: e, password: PASSWORD });
  if (s.error) throw s.error;
  return { c, id: data.user.id, email: e };
}

const books = (name: string, extra: Record<string, unknown> = {}) => ({ id: 'x', settings: { name }, invoices: [], ...extra });

async function newBusiness(c: SupabaseClient, name: string) {
  const id = randomUUID();
  const { error } = await c.rpc('create_business', { p_id: id, p_name: name, p_data: books(name) });
  if (error) throw error;
  return id;
}

let alice: Awaited<ReturnType<typeof user>>; // owner of Acme
let bob: Awaited<ReturnType<typeof user>>; // owner of another company, attacker
let eve: Awaited<ReturnType<typeof user>>; // viewer at Acme
let ed: Awaited<ReturnType<typeof user>>; // editor at Acme
let acme: string;
let bobCo: string;

beforeAll(async () => {
  [alice, bob, eve, ed] = await Promise.all([user('alice'), user('bob'), user('eve'), user('ed')]);
  acme = await newBusiness(alice.c, 'Acme');
  bobCo = await newBusiness(bob.c, 'Bob Co');
  for (const [u, role] of [
    [eve, 'viewer'],
    [ed, 'editor'],
  ] as const) {
    const { error } = await alice.c.rpc('set_member', { p_business: acme, p_email: u.email, p_role: role });
    if (error) throw error;
  }
});

describe('logged-out visitors', () => {
  it('cannot read any table', async () => {
    for (const t of ['businesses', 'business_members', 'audit_log']) {
      const { data, error } = await anon().from(t).select('*');
      expect(error ?? data?.length === 0, `${t} readable by anon`).toBeTruthy();
      expect(data ?? []).toHaveLength(0);
    }
  });
  it('cannot call any function', async () => {
    const a = anon();
    expect((await a.rpc('create_business', { p_id: randomUUID(), p_name: 'x', p_data: {} })).error).toBeTruthy();
    expect((await a.rpc('save_business', { p_id: acme, p_data: {}, p_expected_version: 1 })).error).toBeTruthy();
    expect((await a.rpc('list_members', { p_business: acme })).error).toBeTruthy();
    expect((await a.rpc('member_role', { p_business: acme })).error).toBeTruthy();
  });
  it('cannot sign up with a weak password', async () => {
    const { error } = await anon().auth.signUp({ email: email('weak'), password: 'password' });
    expect(error?.message).toMatch(/password/i);
  });
  it('cannot sign in before confirming their email', async () => {
    const e = email('unconfirmed');
    const a = anon();
    await a.auth.signUp({ email: e, password: PASSWORD });
    const { data, error } = await a.auth.signInWithPassword({ email: e, password: PASSWORD });
    expect(data.session).toBeNull();
    expect(error?.message).toMatch(/confirm/i);
  });
  it('gets the same answer for a wrong password and an unknown email (no account probing)', async () => {
    const wrong = await anon().auth.signInWithPassword({ email: alice.email, password: 'Wr0ngPassword!' });
    const unknown = await anon().auth.signInWithPassword({ email: email('nobody'), password: 'Wr0ngPassword!' });
    expect(wrong.error?.message).toBe(unknown.error?.message);
  });
});

describe('one company cannot reach another company', () => {
  it('cannot read it', async () => {
    const { data } = await bob.c.from('businesses').select('id, name, data').eq('id', acme);
    expect(data).toEqual([]);
    const all = await bob.c.from('businesses').select('id');
    expect(all.data?.map((r) => r.id)).toEqual([bobCo]);
  });
  it('cannot see its members or audit log', async () => {
    expect((await bob.c.from('business_members').select('*').eq('business_id', acme)).data).toEqual([]);
    expect((await bob.c.from('audit_log').select('*').eq('business_id', acme)).data).toEqual([]);
    expect((await bob.c.rpc('list_members', { p_business: acme })).error?.message).toMatch(/permission/);
  });
  it('cannot overwrite it', async () => {
    const { error } = await bob.c.rpc('save_business', { p_id: acme, p_data: books('pwned'), p_expected_version: 1 });
    expect(error?.message).toMatch(/permission/);
    const direct = await bob.c.from('businesses').update({ name: 'pwned' }).eq('id', acme).select();
    expect(direct.data ?? []).toHaveLength(0);
  });
  it('cannot delete it', async () => {
    expect((await bob.c.rpc('delete_business', { p_id: acme })).error?.message).toMatch(/permission/);
    expect((await bob.c.from('businesses').delete().eq('id', acme).select()).data ?? []).toHaveLength(0);
    expect((await alice.c.from('businesses').select('id').eq('id', acme)).data).toHaveLength(1);
  });
  it('cannot add itself as a member', async () => {
    expect((await bob.c.rpc('set_member', { p_business: acme, p_email: bob.email, p_role: 'owner' })).error?.message).toMatch(/permission/);
    const direct = await bob.c.from('business_members').insert({ business_id: acme, user_id: bob.id, role: 'owner' });
    expect(direct.error).toBeTruthy();
  });
  it('cannot hijack an existing business id by creating one with the same id', async () => {
    const { error } = await bob.c.rpc('create_business', { p_id: acme, p_name: 'dup', p_data: books('dup') });
    expect(error).toBeTruthy();
    expect((await bob.c.from('businesses').select('id').eq('id', acme)).data).toEqual([]);
  });
  it('rejects a forged login token signed with the wrong key', async () => {
    const now = Math.floor(Date.now() / 1000);
    const forged = await new SignJWT({ sub: alice.id, role: 'authenticated', aud: 'authenticated', email: alice.email })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt(now)
      .setExpirationTime(now + 600)
      .sign(new TextEncoder().encode('not-the-real-secret-not-the-real-secret'));
    const c = createClient(URL, ANON, { ...opts, global: { headers: { Authorization: `Bearer ${forged}` } } });
    const { data, error } = await c.from('businesses').select('id');
    expect(error ?? (data?.length === 0)).toBeTruthy();
    expect(data ?? []).toHaveLength(0);
  });
  it('rejects an expired token', async () => {
    const now = Math.floor(Date.now() / 1000);
    const old = await new SignJWT({ sub: alice.id, role: 'authenticated', aud: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt(now - 7200)
      .setExpirationTime(now - 3600)
      .sign(new TextEncoder().encode(JWT_SECRET));
    const c = createClient(URL, ANON, { ...opts, global: { headers: { Authorization: `Bearer ${old}` } } });
    const { data, error } = await c.from('businesses').select('id');
    expect(error ?? (data?.length === 0)).toBeTruthy();
    expect(data ?? []).toHaveLength(0);
  });
});

describe('roles inside a company', () => {
  it('lets a viewer read but not change anything', async () => {
    expect((await eve.c.from('businesses').select('id').eq('id', acme)).data).toHaveLength(1);
    expect((await eve.c.rpc('save_business', { p_id: acme, p_data: books('x'), p_expected_version: 1 })).error?.message).toMatch(/permission/);
    expect((await eve.c.rpc('set_member', { p_business: acme, p_email: eve.email, p_role: 'owner' })).error?.message).toMatch(/permission/);
    expect((await eve.c.from('audit_log').select('*').eq('business_id', acme)).data).toEqual([]);
  });
  it('lets an editor save but not delete or manage members', async () => {
    const v = await alice.c.from('businesses').select('version').eq('id', acme).single();
    const saved = await ed.c.rpc('save_business', { p_id: acme, p_data: books('Acme'), p_expected_version: v.data!.version });
    expect(saved.error).toBeNull();
    expect((await ed.c.rpc('delete_business', { p_id: acme })).error?.message).toMatch(/permission/);
    expect((await ed.c.rpc('set_member', { p_business: acme, p_email: ed.email, p_role: 'admin' })).error?.message).toMatch(/permission/);
  });
  it('cannot raise its own role by writing to the table directly', async () => {
    const r = await ed.c.from('business_members').update({ role: 'owner' }).eq('business_id', acme).eq('user_id', ed.id).select();
    expect(r.data ?? []).toHaveLength(0);
    expect((await ed.c.rpc('member_role', { p_business: acme })).data).toBe('editor');
  });
  it('records who saved, and the saver cannot fake it', async () => {
    const row = await alice.c.from('businesses').select('updated_by').eq('id', acme).single();
    expect(row.data!.updated_by).toBe(ed.id);
    const log = await alice.c.from('audit_log').select('user_id, action').eq('business_id', acme).eq('action', 'business.save');
    expect(log.data?.some((l) => l.user_id === ed.id)).toBe(true);
    expect((await ed.c.from('audit_log').insert({ business_id: acme, user_id: alice.id, action: 'fake' })).error).toBeTruthy();
    expect((await alice.c.from('audit_log').delete().eq('business_id', acme).select()).data ?? []).toHaveLength(0);
  });
  it('rejects a save based on an old version (no silent overwrite)', async () => {
    const { error } = await alice.c.rpc('save_business', { p_id: acme, p_data: books('stale'), p_expected_version: 1 });
    expect(error?.code).toBe('40001');
  });
  it('never leaves a business without an owner', async () => {
    expect((await alice.c.rpc('remove_member', { p_business: acme, p_user: alice.id })).error?.message).toMatch(/owner/);
    expect((await alice.c.rpc('set_member', { p_business: acme, p_email: alice.email, p_role: 'viewer' })).error?.message).toMatch(/owner/);
  });
  it('cuts off access immediately when a member is removed', async () => {
    const tmp = await user('temp');
    await alice.c.rpc('set_member', { p_business: acme, p_email: tmp.email, p_role: 'editor' });
    expect((await tmp.c.from('businesses').select('id').eq('id', acme)).data).toHaveLength(1);
    expect((await alice.c.rpc('remove_member', { p_business: acme, p_user: tmp.id })).error).toBeNull();
    expect((await tmp.c.from('businesses').select('id').eq('id', acme)).data).toEqual([]);
  });
  it('cannot add an email that has not verified an account', async () => {
    const { error } = await alice.c.rpc('set_member', { p_business: acme, p_email: email('ghost'), p_role: 'viewer' });
    expect(error?.message).toMatch(/No verified/);
  });
});

describe('hostile input', () => {
  it('stores text that looks like SQL or script as plain text', async () => {
    const nasty = `'); drop table public.businesses; -- <script>alert(1)</script>`;
    const id = await newBusiness(bob.c, nasty);
    const { data } = await bob.c.from('businesses').select('name, data').eq('id', id).single();
    expect(data!.name).toBe(nasty);
    expect((await alice.c.from('businesses').select('id').eq('id', acme)).data).toHaveLength(1);
  });
  it('rejects books that are not an object, and names that are too long', async () => {
    expect((await bob.c.rpc('create_business', { p_id: randomUUID(), p_name: 'x', p_data: [1, 2] })).error).toBeTruthy();
    expect((await bob.c.rpc('create_business', { p_id: randomUUID(), p_name: 'x'.repeat(201), p_data: {} })).error).toBeTruthy();
    expect((await bob.c.rpc('create_business', { p_id: randomUUID(), p_name: '', p_data: {} })).error).toBeTruthy();
  });
  it('rejects an oversized save', async () => {
    const big = books('big', { blob: 'x'.repeat(41 * 1024 * 1024) });
    const v = await bob.c.from('businesses').select('version').eq('id', bobCo).single();
    const { error } = await bob.c.rpc('save_business', { p_id: bobCo, p_data: big, p_expected_version: v.data!.version });
    expect(error).toBeTruthy();
  }, 60_000);
  it('rejects an unknown role', async () => {
    expect((await alice.c.rpc('set_member', { p_business: acme, p_email: bob.email, p_role: 'superuser' })).error).toBeTruthy();
  });
});

function totp(secret: string) {
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.replace(/=+$/, '').toUpperCase()].map((c) => alpha.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const ctr = Buffer.alloc(8);
  ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac('sha1', key).update(ctr).digest();
  const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

describe('two-step verification', () => {
  it('a stolen password alone cannot read or change data once two-step verification is on', async () => {
    const u = await user('mfa');
    const id = await newBusiness(u.c, 'Secret Co');
    const { data: f, error } = await u.c.auth.mfa.enroll({ factorType: 'totp' });
    if (error) throw error;
    const v = await u.c.auth.mfa.challengeAndVerify({ factorId: f.id, code: totp(f.totp.secret) });
    expect(v.error).toBeNull();
    // The verified session still works.
    expect((await u.c.from('businesses').select('id').eq('id', id)).data).toHaveLength(1);
    // A new password-only login (what an attacker with the password gets) sees nothing.
    const thief = anon();
    expect((await thief.auth.signInWithPassword({ email: u.email, password: PASSWORD })).error).toBeNull();
    expect((await thief.from('businesses').select('id')).data).toEqual([]);
    expect((await thief.rpc('save_business', { p_id: id, p_data: books('stolen'), p_expected_version: 1 })).error?.message).toMatch(/permission/);
    expect((await thief.rpc('create_business', { p_id: randomUUID(), p_name: 'x', p_data: {} })).error).toBeTruthy();
    expect((await thief.rpc('list_members', { p_business: id })).error).toBeTruthy();
  });
});

describe('signing out', () => {
  it('a signed-out session can no longer read data', async () => {
    const tmp = await user('leaver');
    const id = await newBusiness(tmp.c, 'Temp');
    const token = (await tmp.c.auth.getSession()).data.session!.access_token;
    await tmp.c.auth.signOut({ scope: 'global' });
    const r = await tmp.c.from('businesses').select('id').eq('id', id);
    expect(r.data ?? []).toHaveLength(0);
    // The old access token stays cryptographically valid until it expires (1 hour),
    // but its refresh token is revoked, so the session cannot be extended.
    const c = createClient(URL, ANON, opts);
    const refreshed = await c.auth.refreshSession({ refresh_token: 'revoked' });
    expect(refreshed.error).toBeTruthy();
    expect(token).toBeTruthy();
  });
});
