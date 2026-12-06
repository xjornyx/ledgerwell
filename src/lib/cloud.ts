import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import { normalizeBusiness } from './seed';
import { setLocalPersistence, useStore } from './store';
import type { BizData } from './types';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

/** True when this build is connected to a Supabase project (accounts + cloud sync). */
export const cloudEnabled = !!(url && key);

export const supabase: SupabaseClient | null = cloudEnabled
  ? createClient(url!, key!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
    })
  : null;

export type Role = 'owner' | 'admin' | 'editor' | 'viewer';
export const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', admin: 'Admin', editor: 'Editor', viewer: 'View only' };
export const canEdit = (r?: Role) => r === 'owner' || r === 'admin' || r === 'editor';

type SyncStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'conflict' | 'error';

interface CloudState {
  status: SyncStatus;
  message?: string;
  roles: Record<string, Role>;
  loaded: boolean;
}
export const useCloud = create<CloudState>(() => ({ status: 'idle', roles: {}, loaded: false }));

const versions = new Map<string, number>();
/** The exact object last saved or loaded for each business; a different object means unsaved changes. */
const synced = new Map<string, BizData>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const inFlight = new Set<string>();
let applying = false;
let unsubscribe: (() => void) | undefined;
/** Businesses that were on this device before signing in (offered for import). */
let localSnapshot: BizData[] | undefined;
export const deviceBusinesses = () => localSnapshot ?? [];

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

function setStatus(status: SyncStatus, message?: string) {
  useCloud.setState({ status, message });
}

function friendly(e: { message?: string; code?: string } | null | undefined) {
  if (!e) return 'Something went wrong';
  if (e.code === '40001') return 'These books were changed on another device. Reload to get the latest version.';
  if (e.code === '42501') return 'You have view-only access to this business.';
  if (/fetch|network|Failed to/i.test(e.message ?? '')) return 'You are offline. Changes will be saved when the connection is back.';
  return e.message ?? 'Something went wrong';
}

/** Loads every business the signed-in user belongs to and starts syncing changes. */
export async function loadFromCloud(): Promise<number> {
  const sb = supabase!;
  setLocalPersistence(false);
  const [{ data: rows, error }, { data: me }] = await Promise.all([
    sb.from('businesses').select('id, data, version').order('created_at'),
    sb.auth.getUser(),
  ]);
  if (error) throw error;
  const { data: members } = await sb.from('business_members').select('business_id, role').eq('user_id', me.user?.id ?? '');
  const roles: Record<string, Role> = {};
  for (const m of members ?? []) roles[m.business_id] = m.role as Role;

  versions.clear();
  synced.clear();
  const list = (rows ?? []).map((r) => {
    const b = normalizeBusiness({ ...(r.data as BizData), id: r.id });
    versions.set(r.id, r.version);
    return b;
  });
  if (!localSnapshot) localSnapshot = useStore.getState().businesses;
  applying = true;
  useStore.setState((s) => ({
    businesses: list,
    currentId: list.some((b) => b.id === s.currentId) ? s.currentId : list[0]?.id ?? '',
  }));
  applying = false;
  for (const b of useStore.getState().businesses) if (versions.has(b.id)) synced.set(b.id, b);
  useCloud.setState({ roles, loaded: true, status: 'idle', message: undefined });
  startSync();
  return list.length;
}

function startSync() {
  unsubscribe?.();
  unsubscribe = useStore.subscribe((s, prev) => {
    if (applying || s.businesses === prev.businesses) return;
    const ids = new Set(s.businesses.map((b) => b.id));
    for (const b of s.businesses) {
      if (!versions.has(b.id)) void createRemote(b);
      else if (synced.get(b.id) !== b) schedule(b.id);
    }
    for (const b of prev.businesses) if (!ids.has(b.id) && versions.has(b.id)) void deleteRemote(b.id);
  });
}

export function stopSync() {
  unsubscribe?.();
  unsubscribe = undefined;
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  versions.clear();
  synced.clear();
}

function schedule(id: string, delay = 900) {
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => void save(id), delay));
  setStatus('saving');
}

async function save(id: string, attempt = 0): Promise<void> {
  timers.delete(id);
  if (inFlight.has(id)) return schedule(id, 400);
  const b = useStore.getState().businesses.find((x) => x.id === id);
  const v = versions.get(id);
  if (!b || v === undefined || synced.get(id) === b) return void (pendingCount() === 0 && setStatus('saved'));
  if (!canEdit(useCloud.getState().roles[id])) return setStatus('error', friendly({ code: '42501' }));
  inFlight.add(id);
  const { data, error } = await supabase!.rpc('save_business', { p_id: id, p_data: b, p_expected_version: v });
  inFlight.delete(id);
  if (error) {
    const msg = friendly(error);
    if (error.code === '40001') return setStatus('conflict', msg);
    if (/offline|fetch/i.test(msg) && attempt < 6) {
      setStatus('offline', msg);
      setTimeout(() => void save(id, attempt + 1), Math.min(30_000, 2000 * 2 ** attempt));
      return;
    }
    return setStatus('error', msg);
  }
  versions.set(id, data as number);
  synced.set(id, b);
  // Saved an older snapshot while the user kept typing? Save again.
  if (useStore.getState().businesses.find((x) => x.id === id) !== b) return schedule(id, 300);
  if (pendingCount() === 0) setStatus('saved');
}

async function createRemote(b: BizData) {
  if (inFlight.has(b.id)) return;
  let biz = b;
  if (!isUuid(b.id)) {
    // Older on-device businesses used short ids; the cloud needs UUIDs.
    biz = { ...b, id: crypto.randomUUID() };
    applying = true;
    useStore.setState((s) => ({
      businesses: s.businesses.map((x) => (x.id === b.id ? biz : x)),
      currentId: s.currentId === b.id ? biz.id : s.currentId,
    }));
    applying = false;
  }
  inFlight.add(biz.id);
  setStatus('saving');
  const { error } = await supabase!.rpc('create_business', { p_id: biz.id, p_name: biz.settings.name.slice(0, 200) || 'My Business', p_data: biz });
  inFlight.delete(biz.id);
  if (error) return setStatus('error', friendly(error));
  versions.set(biz.id, 1);
  synced.set(biz.id, biz);
  useCloud.setState((s) => ({ roles: { ...s.roles, [biz.id]: 'owner' } }));
  if (useStore.getState().businesses.find((x) => x.id === biz.id) !== biz) schedule(biz.id, 200);
  else if (pendingCount() === 0) setStatus('saved');
}

async function deleteRemote(id: string) {
  const { error } = await supabase!.rpc('delete_business', { p_id: id });
  if (error) {
    setStatus('error', friendly(error));
    await loadFromCloud();
    return;
  }
  versions.delete(id);
  synced.delete(id);
}

export const pendingCount = () => timers.size + inFlight.size;

/** Uploads copies of businesses that exist only on this device into the signed-in account. */
export function importLocal(list: BizData[]) {
  if (!list.length) return;
  const copies = list.map((b) => normalizeBusiness({ ...structuredClone(b), id: crypto.randomUUID() }));
  useStore.setState((s) => ({ businesses: [...s.businesses, ...copies], currentId: copies[0].id }));
}

export async function signOut(everywhere = false) {
  stopSync();
  await supabase?.auth.signOut({ scope: everywhere ? 'global' : 'local' });
  // Reload so no company data stays in this tab's memory.
  window.location.replace(window.location.pathname);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (cloudEnabled && pendingCount() > 0) e.preventDefault();
  });
}
