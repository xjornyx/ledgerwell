import { useState } from 'react';
import type { BizData, Payment } from '../lib/types';
import { money, round2, today, uid } from '../lib/utils';
import { Field, Modal, PaymentAccountSelect, toast } from './ui';

export const METHODS = ['Bank transfer', 'Cash', 'Check', 'Credit card', 'PayPal', 'Other'];

export function PaymentModal({
  d,
  title,
  due,
  initial,
  onSave,
  onClose,
}: {
  d: BizData;
  title: string;
  due: number;
  initial?: Payment;
  onSave: (p: Payment) => void;
  onClose: () => void;
}) {
  const firstBank = d.accounts.find((a) => a.isPayment && a.type === 'asset')?.id || '';
  const [p, setP] = useState<Payment>(initial ?? { id: uid(), date: today(), amount: round2(Math.max(0, due)), accountId: firstBank, method: 'Bank transfer', memo: '' });
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (!(p.amount > 0)) return toast('Enter an amount greater than zero');
              if (!p.accountId) return toast('Choose a payment account');
              onSave({ ...p, amount: round2(p.amount) });
              onClose();
            }}
          >
            Save payment
          </button>
        </>
      }
    >
      <p className="muted">Amount due: {money(due)}</p>
      <div className="form-grid">
        <Field label="Payment date">
          <input type="date" value={p.date} onChange={(e) => setP({ ...p, date: e.target.value })} />
        </Field>
        <Field label="Amount">
          <input type="number" step="0.01" inputMode="decimal" value={p.amount} onChange={(e) => setP({ ...p, amount: Number(e.target.value) })} />
        </Field>
        <Field label="Payment method">
          <select value={p.method} onChange={(e) => setP({ ...p, method: e.target.value })}>
            {METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
        <Field label="Payment account">
          <PaymentAccountSelect d={d} value={p.accountId} onChange={(accountId) => setP({ ...p, accountId })} />
        </Field>
        <Field label="Memo / notes" className="full">
          <textarea value={p.memo || ''} onChange={(e) => setP({ ...p, memo: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
