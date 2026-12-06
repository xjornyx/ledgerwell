import { useState } from 'react';
import { useBiz, useStore } from '../lib/store';
import type { Receipt } from '../lib/types';
import { fmtDate, money, readFileAsDataURL, round2, safeUrl, today, uid } from '../lib/utils';
import { AccountSelect, Badge, Empty, Field, Menu, Modal, PageHeader, PaymentAccountSelect, Tabs, confirmAction, toast } from '../components/ui';

/** Downscale camera photos so they fit comfortably in local storage. */
async function compress(file: File): Promise<string> {
  const src = await readFileAsDataURL(file);
  if (!file.type.startsWith('image/')) return src;
  const img = new Image();
  img.src = src;
  await img.decode().catch(() => undefined);
  const max = 1400;
  const scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
  const c = document.createElement('canvas');
  c.width = Math.round((img.width || 1) * scale);
  c.height = Math.round((img.height || 1) * scale);
  c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}

export function Receipts() {
  const d = useBiz();
  const { mutate, remove } = useStore();
  const [tab, setTab] = useState<'pending' | 'posted'>('pending');
  const [edit, setEdit] = useState<Receipt | null>(null);
  const pending = d.receipts.filter((r) => !r.transactionId);
  const posted = d.receipts.filter((r) => r.transactionId);
  const list = (tab === 'pending' ? pending : posted).slice().sort((a, b) => (a.date < b.date ? 1 : -1));

  const [drag, setDrag] = useState(false);
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    const created: Receipt[] = [];
    for (const f of Array.from(files)) {
      const imageDataUrl = await compress(f);
      created.push({
        id: uid(),
        date: today(),
        merchant: f.name.replace(/\.[^.]+$/, ''),
        amount: 0,
        accountId: d.accounts.find((a) => a.isPayment)?.id || '',
        imageDataUrl,
        createdAt: today(),
      });
    }
    mutate((dd) => dd.receipts.push(...created));
    toast(`${created.length} receipt(s) uploaded — add details to post them`);
    if (created.length === 1) setEdit(created[0]);
  };

  return (
    <div>
      <PageHeader
        title="Receipts"
        sub="Snap or upload receipts, then post them to your books as expense transactions."
        actions={
          <>
            <label className="btn">
              📷 Take photo
              <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => upload(e.target.files)} />
            </label>
            <label className="btn primary">
              Upload receipts
              <input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => upload(e.target.files)} />
            </label>
            <button className="btn" onClick={() => setEdit({ id: uid(), date: today(), merchant: '', amount: 0, accountId: d.accounts.find((a) => a.isPayment)?.id || '', createdAt: today() })}>
              Enter manually
            </button>
          </>
        }
      />
      <div
        className={`dropzone mb ${drag ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          upload(e.dataTransfer.files);
        }}
      >
        <div className="grid cols-3">
          <label className="drop-opt">
            <span className="big">📱</span>
            <strong>Scan with your phone</strong>
            <span className="muted small">Open Ledgerwell on your phone and tap here to use the camera.</span>
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => upload(e.target.files)} />
          </label>
          <label className="drop-opt">
            <span className="big">⬆</span>
            <strong>Upload from your computer</strong>
            <span className="muted small">Drag and drop receipt images or PDFs here, or click to choose files.</span>
            <input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => upload(e.target.files)} />
          </label>
          <div className="drop-opt">
            <span className="big">✉</span>
            <strong>Forward by email</strong>
            <span className="muted small">Not available: Ledgerwell runs on your device without a mail server. Save the attachment and upload it here instead.</span>
          </div>
        </div>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'pending', label: 'Ready to post', count: pending.length },
          { value: 'posted', label: 'Posted', count: posted.length },
        ]}
      />
      {list.length === 0 ? (
        <div className="card">
          <Empty icon="🧾" title={tab === 'pending' ? 'No receipts waiting' : 'No posted receipts'}>
            On your phone, use “Take photo” to capture a receipt with the camera.
          </Empty>
        </div>
      ) : (
        <div className="grid cols-4">
          {list.map((r) => (
            <div key={r.id} className="card" style={{ overflow: 'hidden', cursor: 'pointer' }} onClick={() => setEdit(r)}>
              <div style={{ height: 150, background: '#f0f3f6', display: 'grid', placeItems: 'center' }}>
                {r.imageDataUrl?.startsWith('data:image') ? <img src={r.imageDataUrl} alt={r.merchant} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 40 }}>🧾</span>}
              </div>
              <div className="card-pad" style={{ padding: 12 }}>
                <div className="row between">
                  <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.merchant || 'Untitled'}</strong>
                  <Menu
                    items={[
                      { label: 'Edit', onClick: () => setEdit(r) },
                      {
                        label: 'Delete',
                        danger: true,
                        onClick: () => {
                          if (!confirmAction('Delete receipt? Its posted transaction will be removed too.')) return;
                          mutate((dd) => {
                            dd.receipts = dd.receipts.filter((x) => x.id !== r.id);
                            if (r.transactionId) dd.transactions = dd.transactions.filter((t) => t.id !== r.transactionId);
                          });
                        },
                      },
                    ]}
                  />
                </div>
                <div className="row between small mt-s">
                  <span className="muted">{fmtDate(r.date)}</span>
                  <span className="strong">{money(r.amount)}</span>
                </div>
                <div className="mt-s">{r.transactionId ? <Badge tone="ok">Posted</Badge> : <Badge tone="warn">Needs review</Badge>}</div>
              </div>
            </div>
          ))}
        </div>
      )}
      {edit && (
        <ReceiptForm
          initial={edit}
          onClose={() => setEdit(null)}
          onDelete={() => {
            remove('receipts', edit.id);
            setEdit(null);
          }}
        />
      )}
    </div>
  );
}

function ReceiptForm({ initial, onClose, onDelete }: { initial: Receipt; onClose: () => void; onDelete: () => void }) {
  const d = useBiz();
  const mutate = useStore((s) => s.mutate);
  const [r, setR] = useState<Receipt>(structuredClone(initial));
  const set = (p: Partial<Receipt>) => setR((x) => ({ ...x, ...p }));
  const exists = d.receipts.some((x) => x.id === r.id);
  const save = (post: boolean) => {
    if (post) {
      if (!(r.amount > 0)) return toast('Enter the receipt total');
      if (!r.accountId) return toast('Choose the account it was paid from');
    }
    mutate((dd) => {
      const final = { ...r, amount: round2(r.amount) };
      if (post || final.transactionId) {
        const txId = final.transactionId || uid();
        const tx = {
          id: txId,
          date: final.date,
          description: final.merchant || 'Receipt',
          accountId: final.accountId,
          amount: -final.amount,
          categoryId: final.categoryId,
          taxIds: final.taxIds,
          notes: final.notes,
          reviewed: true,
          receiptId: final.id,
        };
        const ti = dd.transactions.findIndex((t) => t.id === txId);
        if (ti >= 0) dd.transactions[ti] = { ...dd.transactions[ti], ...tx };
        else dd.transactions.push(tx);
        final.transactionId = txId;
      }
      const i = dd.receipts.findIndex((x) => x.id === final.id);
      if (i >= 0) dd.receipts[i] = final;
      else dd.receipts.push(final);
    });
    toast(post ? 'Receipt posted to transactions' : 'Receipt saved');
    onClose();
  };
  return (
    <Modal
      title="Receipt details"
      onClose={onClose}
      wide
      footer={
        <>
          {exists && !r.transactionId && (
            <button className="btn danger" onClick={() => confirmAction('Delete this receipt?') && onDelete()}>
              Delete
            </button>
          )}
          <button className="btn" onClick={() => save(false)}>
            Save
          </button>
          <button className="btn primary" onClick={() => save(true)}>
            {r.transactionId ? 'Update transaction' : 'Post to transactions'}
          </button>
        </>
      }
    >
      <div className="grid cols-2">
        <div>
          {r.imageDataUrl ? (
            r.imageDataUrl.startsWith('data:image') ? (
              <img src={r.imageDataUrl} alt="Receipt" style={{ width: '100%', borderRadius: 8, border: '1px solid var(--line)' }} />
            ) : (
              <a href={safeUrl(r.imageDataUrl)} download="receipt.pdf">
                Download attached file
              </a>
            )
          ) : (
            <label className="btn">
              Attach image
              <input type="file" accept="image/*" hidden onChange={async (e) => e.target.files?.[0] && set({ imageDataUrl: await compress(e.target.files[0]) })} />
            </label>
          )}
        </div>
        <div className="stack">
          <Field label="Merchant">
            <input value={r.merchant} onChange={(e) => set({ merchant: e.target.value })} />
          </Field>
          <Field label="Date">
            <input type="date" value={r.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label="Total (incl. tax)">
            <input type="number" step="0.01" inputMode="decimal" value={r.amount} onChange={(e) => set({ amount: Number(e.target.value) })} />
          </Field>
          <Field label="Paid from">
            <PaymentAccountSelect d={d} value={r.accountId} onChange={(accountId) => set({ accountId })} />
          </Field>
          <Field label="Category">
            <AccountSelect d={d} value={r.categoryId} onChange={(categoryId) => set({ categoryId: categoryId || undefined })} types={['expense', 'asset']} allowEmpty placeholder="Uncategorized expense" />
          </Field>
          {d.taxes.length > 0 && (
            <Field label="Sales tax included">
              <div className="row wrap">
                {d.taxes.map((t) => (
                  <label key={t.id} className="check">
                    <input
                      type="checkbox"
                      checked={!!r.taxIds?.includes(t.id)}
                      onChange={(e) => set({ taxIds: e.target.checked ? [...(r.taxIds || []), t.id] : (r.taxIds || []).filter((x) => x !== t.id) })}
                    />
                    {t.abbreviation} {t.rate}%
                  </label>
                ))}
              </div>
            </Field>
          )}
          <Field label="Notes">
            <textarea value={r.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
