import { create } from 'zustand';
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware';
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import type { BizData, BusinessSettings, CollectionKey, ItemOf } from './types';
import { demoBusiness, emptyBusiness, normalizeBusiness } from './seed';
import { addDays, nextOccurrence, today, uid } from './utils';

let persistLocally = true;
/**
 * Turned off while signed in to the cloud: company data then lives on the server,
 * and is not written to this device's storage.
 */
export function setLocalPersistence(on: boolean) {
  persistLocally = on;
}

const idbStorage: StateStorage = {
  getItem: async (name) => (await idbGet(name)) ?? null,
  setItem: async (name, value) => {
    if (persistLocally) await idbSet(name, value);
  },
  removeItem: async (name) => idbDel(name),
};

interface State {
  businesses: BizData[];
  currentId: string;
  hydrated: boolean;
  // business management
  addBusiness: (name: string, demo?: boolean) => string;
  switchBusiness: (id: string) => void;
  deleteBusiness: (id: string) => void;
  replaceBusiness: (b: BizData) => void;
  // data ops on current business
  mutate: (fn: (d: BizData) => void) => void;
  upsert: <K extends CollectionKey>(key: K, item: ItemOf<K>) => void;
  remove: <K extends CollectionKey>(key: K, id: string) => void;
  updateSettings: (patch: Partial<BusinessSettings>) => void;
  runRecurring: () => number;
}

function initial() {
  const b = demoBusiness();
  return { businesses: [b], currentId: b.id };
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...initial(),
      hydrated: false,
      addBusiness: (name, demo) => {
        const b = demo ? demoBusiness() : emptyBusiness(name);
        if (!demo) b.settings.name = name;
        set((s) => ({ businesses: [...s.businesses, b], currentId: b.id }));
        return b.id;
      },
      switchBusiness: (id) => set({ currentId: id }),
      deleteBusiness: (id) =>
        set((s) => {
          let list = s.businesses.filter((b) => b.id !== id);
          if (!list.length) list = [emptyBusiness()];
          return { businesses: list, currentId: s.currentId === id ? list[0].id : s.currentId };
        }),
      replaceBusiness: (raw) =>
        set((s) => {
          const b = normalizeBusiness(raw);
          const exists = s.businesses.some((x) => x.id === b.id);
          return {
            businesses: exists ? s.businesses.map((x) => (x.id === b.id ? b : x)) : [...s.businesses, b],
            currentId: b.id,
          };
        }),
      mutate: (fn) =>
        set((s) => ({
          businesses: s.businesses.map((b) => {
            if (b.id !== s.currentId) return b;
            const copy = structuredClone(b);
            fn(copy);
            return copy;
          }),
        })),
      upsert: (key, item) =>
        get().mutate((d) => {
          const list = d[key] as { id: string }[];
          const i = list.findIndex((x) => x.id === item.id);
          if (i >= 0) list[i] = item;
          else list.push(item);
        }),
      remove: (key, id) =>
        get().mutate((d) => {
          (d[key] as { id: string }[]) = (d[key] as { id: string }[]).filter((x) => x.id !== id);
        }),
      updateSettings: (patch) => get().mutate((d) => Object.assign(d.settings, patch)),
      runRecurring: () => {
        let created = 0;
        get().mutate((d) => {
          const t = today();
          for (const r of d.recurring) {
            let guard = 0;
            while (r.active && r.nextDate <= t && (!r.endDate || r.nextDate <= r.endDate) && guard++ < 60) {
              d.invoices.push({
                id: uid(),
                number: d.settings.invoicePrefix + d.settings.nextInvoiceNumber++,
                customerId: r.customerId,
                date: r.nextDate,
                dueDate: addDays(r.nextDate, r.termsDays),
                title: r.title,
                items: structuredClone(r.items).map((li) => ({ ...li, id: uid() })),
                notes: r.notes,
                footer: r.footer,
                status: r.autoSend ? 'sent' : 'unsent',
                sentAt: r.autoSend ? r.nextDate : undefined,
                payments: [],
                recurringId: r.id,
                createdAt: t,
              });
              created++;
              r.nextDate = nextOccurrence(r.nextDate, r.frequency);
            }
            if (r.endDate && r.nextDate > r.endDate) r.active = false;
          }
        });
        return created;
      },
    }),
    {
      name: 'ledgerwell-v1',
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ businesses: s.businesses, currentId: s.currentId }),
      merge: (persisted, current) => {
        const p = persisted as Partial<State> | undefined;
        if (!p?.businesses?.length) return current;
        return { ...current, ...p, businesses: p.businesses.map(normalizeBusiness) };
      },
      onRehydrateStorage: () => () => {
        useStore.setState({ hydrated: true });
      },
    },
  ),
);

export function useBiz(): BizData {
  return useStore((s) => s.businesses.find((b) => b.id === s.currentId) ?? s.businesses[0]);
}
