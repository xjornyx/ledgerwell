import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { Tag } from '../lib/types';
import { uid } from '../lib/utils';
import { Empty, Field, Menu, Modal, PageHeader, SearchInput, Tabs, confirmAction, toast } from '../components/ui';

export function Tags() {
  const d = useBiz();
  const nav = useNavigate();
  const { upsert, mutate } = useStore();
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Tag | null | undefined>(undefined);
  const usage = (id: string) =>
    d.transactions.filter((t) => t.tagIds?.includes(id)).length + d.invoices.filter((t) => t.tagIds?.includes(id)).length + d.bills.filter((t) => t.tagIds?.includes(id)).length + d.journals.filter((t) => t.tagIds?.includes(id)).length;
  const list = d.tags.filter((t) => (tab === 'archived' ? t.archived : !t.archived) && (t.name + ' ' + (t.group || '') + ' ' + (t.description || '')).toLowerCase().includes(q.toLowerCase()));
  const groups = [...new Set(list.map((t) => t.group || ''))].sort();
  return (
    <div>
      <PageHeader
        title="Tags"
        sub="Label transactions, invoices and bills by project, client, location or anything else, then see profit for each tag."
        actions={
          <>
            <button className="btn" onClick={() => nav('/reports/profit-by-tag')}>
              View report
            </button>
            <button className="btn primary" onClick={() => setEdit(null)}>
              Create tag
            </button>
          </>
        }
      />
      <div className="row between wrap mb">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'active', label: 'Tags', count: d.tags.filter((t) => !t.archived).length },
            { value: 'archived', label: 'Archived', count: d.tags.filter((t) => t.archived).length },
          ]}
        />
        <SearchInput value={q} onChange={setQ} placeholder="Search tags" />
      </div>
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="🏷️" title={tab === 'archived' ? 'No archived tags' : 'Tag your books to run more detailed reports'} action={tab === 'active' && <button className="btn primary" onClick={() => setEdit(null)}>Create your first tag</button>}>
            For example: a tag per project, per client, or per location.
          </Empty>
        ) : (
          <table className="t responsive">
            <thead>
              <tr>
                <th>Tag name</th>
                <th className="hide-sm">Group</th>
                <th className="hide-sm">Description</th>
                <th className="r">Used on</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {groups.flatMap((g) =>
                list
                  .filter((t) => (t.group || '') === g)
                  .map((t) => (
                    <tr key={t.id} className="click" onClick={() => setEdit(t)}>
                      <td className="strong">🏷️ {t.name}</td>
                      <td className="hide-sm">{t.group || <span className="muted">—</span>}</td>
                      <td className="hide-sm muted">{t.description}</td>
                      <td className="r">{usage(t.id)} items</td>
                      <td className="r">
                        <Menu
                          items={[
                            { label: 'Edit', onClick: () => setEdit(t) },
                            { label: 'View transactions', onClick: () => nav(`/accounting/transactions?tag=${t.id}`) },
                            { label: t.archived ? 'Restore' : 'Archive', onClick: () => upsert('tags', { ...t, archived: !t.archived }) },
                            {
                              label: 'Delete',
                              danger: true,
                              onClick: () => {
                                if (!confirmAction(`Delete tag "${t.name}"? It will be removed from everything it is on.`)) return;
                                mutate((dd) => {
                                  dd.tags = dd.tags.filter((x) => x.id !== t.id);
                                  for (const coll of [dd.transactions, dd.invoices, dd.bills, dd.journals] as { tagIds?: string[] }[][])
                                    for (const x of coll) if (x.tagIds) x.tagIds = x.tagIds.filter((y) => y !== t.id);
                                });
                              },
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  )),
              )}
            </tbody>
          </table>
        )}
      </div>
      {edit !== undefined && <TagForm initial={edit ?? undefined} onClose={() => setEdit(undefined)} />}
    </div>
  );
}

function TagForm({ initial, onClose }: { initial?: Tag; onClose: () => void }) {
  const d = useBiz();
  const upsert = useStore((s) => s.upsert);
  const [t, setT] = useState<Tag>(initial ?? { id: uid(), name: '' });
  const groups = [...new Set(d.tags.map((x) => x.group).filter(Boolean))] as string[];
  return (
    <Modal
      title={initial ? 'Edit tag' : 'Create tag'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (!t.name.trim()) return toast('Tag name is required');
              upsert('tags', { ...t, name: t.name.trim(), group: t.group?.trim() || undefined });
              toast('Tag saved');
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Tag name *" className="full">
          <input autoFocus value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} placeholder="e.g. Kitchen remodel – Smith" />
        </Field>
        <Field label="Tag group (optional)" hint="Group related tags, e.g. Project, Client, Location">
          <input list="tag-groups" value={t.group || ''} onChange={(e) => setT({ ...t, group: e.target.value })} />
          <datalist id="tag-groups">
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </Field>
        <Field label="Description" className="full">
          <textarea value={t.description || ''} onChange={(e) => setT({ ...t, description: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
