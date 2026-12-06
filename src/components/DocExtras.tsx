import { useState, type ReactNode } from 'react';
import type { Attachment, DocColumns } from '../lib/types';
import { readFileAsDataURL, safeUrl, today, uid } from '../lib/utils';
import { Field, Modal, toast } from './ui';

/** Attachments are kept inside the app's on-device storage, so each file is capped. */
export const MAX_ATTACHMENT_MB = 10;

const fmtSize = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function AttachmentList({ files, onRemove }: { files?: Attachment[]; onRemove?: (id: string) => void }) {
  if (!files?.length) return null;
  return (
    <div className="row wrap" style={{ gap: 8 }}>
      {files.map((f) => (
        <div key={f.id} className="attach">
          {f.type.startsWith('image/') && safeUrl(f.dataUrl) ? <img src={safeUrl(f.dataUrl)} alt="" /> : <span className="attach-ico">📄</span>}
          <div style={{ minWidth: 0 }}>
            <a href={safeUrl(f.dataUrl)} download={f.name} className="small strong attach-name" title={f.name}>
              {f.name}
            </a>
            <div className="muted small">{fmtSize(f.size)}</div>
          </div>
          {onRemove && (
            <button type="button" className="btn ghost icon sm" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.id)}>
              ✕
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function AttachmentsField({ value, onChange }: { value?: Attachment[]; onChange: (a: Attachment[]) => void }) {
  const [drag, setDrag] = useState(false);
  const files = value || [];
  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    const added: Attachment[] = [];
    for (const f of Array.from(list)) {
      if (f.size > MAX_ATTACHMENT_MB * 1024 * 1024) {
        toast(`${f.name} is larger than ${MAX_ATTACHMENT_MB} MB`);
        continue;
      }
      added.push({ id: uid(), name: f.name, type: f.type || 'application/octet-stream', size: f.size, dataUrl: await readFileAsDataURL(f), addedAt: today() });
    }
    if (added.length) onChange([...files, ...added]);
  };
  return (
    <div className="stack">
      <AttachmentList files={files} onRemove={(id) => onChange(files.filter((f) => f.id !== id))} />
      <label
        className={`dropzone small-drop ${drag ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          add(e.dataTransfer.files);
        }}
      >
        <span style={{ fontSize: 20 }}>⊕</span>
        <strong className="small">Drag files here or click to upload</strong>
        <span className="muted small">Max {MAX_ATTACHMENT_MB} MB each</span>
        <input type="file" multiple hidden onChange={(e) => add(e.target.files)} />
      </label>
    </div>
  );
}

export const colLabel = (c: DocColumns | undefined, k: 'items' | 'quantity' | 'price' | 'amount') =>
  c?.[k]?.trim() || { items: 'Items', quantity: 'Quantity', price: 'Price', amount: 'Amount' }[k];

export function EditColumnsModal({ value, onSave, onClose }: { value?: DocColumns; onSave: (c: DocColumns) => void; onClose: () => void }) {
  const [c, setC] = useState<DocColumns>(value || {});
  const opts: Record<'items' | 'quantity' | 'price' | 'amount', string[]> = {
    items: ['Items', 'Services', 'Products'],
    quantity: ['Quantity', 'Hours'],
    price: ['Price', 'Rate'],
    amount: ['Amount'],
  };
  const hideKey = { quantity: 'hideQuantity', price: 'hidePrice', amount: 'hideAmount' } as const;
  return (
    <Modal
      title="Edit columns"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              onSave(c);
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <p className="muted">Rename or hide columns on this document. Hiding a column only changes what your customer sees — totals stay the same.</p>
      <div className="stack">
        {(Object.keys(opts) as (keyof typeof opts)[]).map((k) => {
          const cur = colLabel(c, k);
          const custom = !opts[k].includes(cur);
          return (
            <div key={k} className="form-grid">
              <Field label={`${k[0].toUpperCase()}${k.slice(1)} column`}>
                <select value={custom ? '__custom' : cur} onChange={(e) => setC({ ...c, [k]: e.target.value === '__custom' ? `Custom ${k}` : e.target.value })}>
                  {opts[k].map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                  <option value="__custom">Other…</option>
                </select>
              </Field>
              {custom ? (
                <Field label="Custom name">
                  <input value={c[k] || ''} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
                </Field>
              ) : (
                <div />
              )}
              {k !== 'items' && (
                <label className="check">
                  <input type="checkbox" checked={!!c[hideKey[k]]} onChange={(e) => setC({ ...c, [hideKey[k]]: e.target.checked })} /> Hide {cur.toLowerCase()} on the document
                </label>
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

export function Collapsible({ title, children, defaultOpen = false }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="card collapsible">
      <button type="button" className="collapsible-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="strong">{title}</span>
        <span aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {open && <div className="card-pad" style={{ paddingTop: 0 }}>{children}</div>}
    </div>
  );
}

/** A primary button with a small ▾ menu attached ("Save and continue ▾"). */
export function SplitButton({ label, onClick, items }: { label: string; onClick: () => void; items: { label: string; onClick: () => void }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="split" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
      <button className="btn primary" onClick={onClick}>
        {label}
      </button>
      <button className="btn primary split-caret" aria-label="More save options" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        ▾
      </button>
      {open && (
        <div className="menu-list" role="menu">
          {items.map((i) => (
            <button
              key={i.label}
              role="menuitem"
              onClick={() => {
                setOpen(false);
                i.onClick();
              }}
            >
              {i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
