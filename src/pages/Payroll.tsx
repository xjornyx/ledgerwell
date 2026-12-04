import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useBiz, useStore } from '../lib/store';
import type { Employee, PayrollLine, PayrollRun, PayrollSetup } from '../lib/types';
import { addDays, fmtDate, formatAddress, money, round2, today, uid } from '../lib/utils';
import { AddressFields, Badge, Empty, Field, Menu, Modal, PageHeader, PaymentAccountSelect, confirmAction, toast } from '../components/ui';

const PERIODS: Record<Employee['payFrequency'], number> = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 };
const PERIOD_DAYS: Record<Employee['payFrequency'], number> = { weekly: 7, biweekly: 14, semimonthly: 15, monthly: 30 };

export function calcLine(e: Employee, hours: number): PayrollLine {
  const gross = round2(e.payType === 'salary' ? e.rate / PERIODS[e.payFrequency] : hours * e.rate);
  const withholding = round2((gross * e.withholdingRate) / 100);
  const employerTax = round2((gross * e.employerTaxRate) / 100);
  const deductions = round2(Math.min(e.deductions || 0, gross - withholding));
  return { employeeId: e.id, hours, gross, withholding, deductions, employerTax, net: round2(gross - withholding - deductions) };
}

const fullName = (e?: Employee) => (e ? `${e.firstName} ${e.lastName}` : '(removed)');

export function RunPayroll() {
  const d = useBiz();
  const nav = useNavigate();
  const upsert = useStore((s) => s.upsert);
  const active = d.employees.filter((e) => e.active);
  const setup = d.settings.payroll || {};
  const freq = setup.frequency || active[0]?.payFrequency || 'monthly';
  const firstPay = setup.nextPayDate && setup.nextPayDate >= today() ? setup.nextPayDate : today();
  const [periodEnd, setPeriodEnd] = useState(firstPay);
  const [periodStart, setPeriodStart] = useState(addDays(firstPay, -PERIOD_DAYS[freq] + 1));
  const [payDate, setPayDate] = useState(firstPay);
  const [accountId, setAccountId] = useState(setup.fundingAccountId || d.accounts.find((a) => a.isPayment && a.type === 'asset')?.id || '');
  const [hours, setHours] = useState<Record<string, number>>(() => Object.fromEntries(active.map((e) => [e.id, e.payType === 'hourly' ? 80 : 0])));
  const [include, setInclude] = useState<Record<string, boolean>>(() => Object.fromEntries(active.map((e) => [e.id, true])));
  const lines = active.filter((e) => include[e.id]).map((e) => calcLine(e, hours[e.id] || 0));
  const sum = (k: keyof PayrollLine) => round2(lines.reduce((s, l) => s + (l[k] as number), 0));

  if (!active.length)
    return (
      <div>
        <PageHeader title="Run Payroll" />
        <div className="card">
          <Empty icon="🧑‍💼" title="Add employees to run payroll" action={<button className="btn primary" onClick={() => nav('/payroll/employees')}>Add an employee</button>} />
        </div>
      </div>
    );

  return (
    <div>
      <PageHeader
        title="Run Payroll"
        sub="Calculates gross pay, withholdings and employer taxes, and records the run in your books."
        actions={
          <button
            className="btn primary"
            disabled={!lines.length}
            onClick={() => {
              if (!accountId) return toast('Choose the account you pay from');
              const run: PayrollRun = { id: uid(), payDate, periodStart, periodEnd, accountId, lines, createdAt: today() };
              upsert('payrollRuns', run);
              toast('Payroll approved and recorded');
              nav(`/payroll/runs/${run.id}`);
            }}
          >
            Approve payroll
          </button>
        }
      />
      <div className="card card-pad mb">
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <Field label="Pay period start">
            <input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
          </Field>
          <Field label="Pay period end">
            <input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
          </Field>
          <Field label="Pay date">
            <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
          </Field>
          <Field label="Pay from account">
            <PaymentAccountSelect d={d} value={accountId} onChange={setAccountId} />
          </Field>
        </div>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th />
                <th>Employee</th>
                <th>Hours</th>
                <th className="r">Gross</th>
                <th className="r">Withholding</th>
                <th className="r">Deductions</th>
                <th className="r">Net pay</th>
                <th className="r">Employer taxes</th>
              </tr>
            </thead>
            <tbody>
              {active.map((e) => {
                const l = calcLine(e, hours[e.id] || 0);
                return (
                  <tr key={e.id} style={{ opacity: include[e.id] ? 1 : 0.5 }}>
                    <td>
                      <input type="checkbox" aria-label="Include" checked={!!include[e.id]} onChange={(ev) => setInclude({ ...include, [e.id]: ev.target.checked })} />
                    </td>
                    <td>
                      <div className="strong">{fullName(e)}</div>
                      <div className="muted small">
                        {e.payType === 'salary' ? `${money(e.rate)}/yr` : `${money(e.rate)}/hr`} · {e.payFrequency}
                      </div>
                    </td>
                    <td style={{ width: 100 }}>
                      {e.payType === 'hourly' ? <input type="number" step="0.25" value={hours[e.id] || 0} onChange={(ev) => setHours({ ...hours, [e.id]: Number(ev.target.value) })} /> : <span className="muted">Salary</span>}
                    </td>
                    <td className="r">{money(l.gross)}</td>
                    <td className="r">{money(l.withholding)}</td>
                    <td className="r">{money(l.deductions)}</td>
                    <td className="r strong">{money(l.net)}</td>
                    <td className="r">{money(l.employerTax)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td />
                <td>Totals</td>
                <td />
                <td className="r">{money(sum('gross'))}</td>
                <td className="r">{money(sum('withholding'))}</td>
                <td className="r">{money(sum('deductions'))}</td>
                <td className="r">{money(sum('net'))}</td>
                <td className="r">{money(sum('employerTax'))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <div className="alert mt">
        Total cost to business: <strong>{money(sum('gross') + sum('employerTax'))}</strong>. Net pay of {money(sum('net'))} is paid from your account; withholdings, deductions and employer taxes ({money(sum('withholding') + sum('deductions') + sum('employerTax'))}) are recorded as Payroll Liabilities until you remit them.
      </div>
    </div>
  );
}

export function Employees() {
  const d = useBiz();
  const { upsert, remove } = useStore();
  const [edit, setEdit] = useState<Employee | null | undefined>(undefined);
  return (
    <div>
      <PageHeader
        title="Employees"
        actions={
          <button className="btn primary" onClick={() => setEdit(null)}>
            Add an employee
          </button>
        }
      />
      <div className="card">
        {d.employees.length === 0 ? (
          <Empty icon="🧑‍💼" title="No employees yet" />
        ) : (
          <table className="t responsive">
            <thead>
              <tr>
                <th>Name</th>
                <th className="hide-sm">Title</th>
                <th className="hide-sm">Pay</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.employees.map((e) => (
                <tr key={e.id} className="click" onClick={() => setEdit(e)}>
                  <td>
                    <div className="strong">{fullName(e)}</div>
                    <div className="muted small">{e.email}</div>
                  </td>
                  <td className="hide-sm">{e.title}</td>
                  <td className="hide-sm">
                    {e.payType === 'salary' ? `${money(e.rate)} / year` : `${money(e.rate)} / hour`} · {e.payFrequency}
                  </td>
                  <td>
                    <Badge tone={e.active ? 'ok' : undefined}>{e.active ? 'Active' : 'Inactive'}</Badge>
                  </td>
                  <td className="r">
                    <Menu
                      items={[
                        { label: 'Edit', onClick: () => setEdit(e) },
                        { label: e.active ? 'Deactivate' : 'Activate', onClick: () => upsert('employees', { ...e, active: !e.active }) },
                        {
                          label: 'Delete',
                          danger: true,
                          onClick: () => {
                            if (d.payrollRuns.some((r) => r.lines.some((l) => l.employeeId === e.id))) return toast('This employee has payroll history. Deactivate instead.');
                            if (confirmAction('Delete employee?')) remove('employees', e.id);
                          },
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {edit !== undefined && <EmployeeForm initial={edit ?? undefined} onClose={() => setEdit(undefined)} />}
    </div>
  );
}

function EmployeeForm({ initial, onClose }: { initial?: Employee; onClose: () => void }) {
  const upsert = useStore((s) => s.upsert);
  const ps = useBiz().settings.payroll || {};
  const [e, setE] = useState<Employee>(
    initial ?? {
      id: uid(),
      firstName: '',
      lastName: '',
      payType: 'hourly',
      rate: 20,
      payFrequency: ps.frequency || 'biweekly',
      withholdingRate: ps.defaultWithholdingRate ?? 15,
      employerTaxRate: ps.defaultEmployerTaxRate ?? 7.65,
      deductions: 0,
      active: true,
      hireDate: today(),
    },
  );
  const set = (p: Partial<Employee>) => setE((x) => ({ ...x, ...p }));
  return (
    <Modal
      title={initial ? 'Edit employee' : 'Add an employee'}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (!e.firstName.trim() || !e.lastName.trim()) return toast('First and last name are required');
              upsert('employees', e);
              toast('Employee saved');
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="First name *">
          <input value={e.firstName} onChange={(x) => set({ firstName: x.target.value })} />
        </Field>
        <Field label="Last name *">
          <input value={e.lastName} onChange={(x) => set({ lastName: x.target.value })} />
        </Field>
        <Field label="Email">
          <input type="email" value={e.email || ''} onChange={(x) => set({ email: x.target.value })} />
        </Field>
        <Field label="Phone">
          <input value={e.phone || ''} onChange={(x) => set({ phone: x.target.value })} />
        </Field>
        <Field label="Job title">
          <input value={e.title || ''} onChange={(x) => set({ title: x.target.value })} />
        </Field>
        <Field label="Hire date">
          <input type="date" value={e.hireDate || ''} onChange={(x) => set({ hireDate: x.target.value })} />
        </Field>
        <Field label="Pay type">
          <select value={e.payType} onChange={(x) => set({ payType: x.target.value as Employee['payType'] })}>
            <option value="hourly">Hourly</option>
            <option value="salary">Salary</option>
          </select>
        </Field>
        <Field label={e.payType === 'salary' ? 'Annual salary' : 'Hourly rate'}>
          <input type="number" step="0.01" value={e.rate} onChange={(x) => set({ rate: Number(x.target.value) })} />
        </Field>
        <Field label="Pay frequency">
          <select value={e.payFrequency} onChange={(x) => set({ payFrequency: x.target.value as Employee['payFrequency'] })}>
            <option value="weekly">Weekly</option>
            <option value="biweekly">Every 2 weeks</option>
            <option value="semimonthly">Twice a month</option>
            <option value="monthly">Monthly</option>
          </select>
        </Field>
        <Field label="Tax withholding (% of gross)" hint="Simplified flat rate for income tax & employee contributions">
          <input type="number" step="0.01" value={e.withholdingRate} onChange={(x) => set({ withholdingRate: Number(x.target.value) })} />
        </Field>
        <Field label="Employer taxes (% of gross)">
          <input type="number" step="0.01" value={e.employerTaxRate} onChange={(x) => set({ employerTaxRate: Number(x.target.value) })} />
        </Field>
        <Field label="Other deductions per pay">
          <input type="number" step="0.01" value={e.deductions} onChange={(x) => set({ deductions: Number(x.target.value) })} />
        </Field>
        <AddressFields value={e.address} onChange={(address) => set({ address })} />
        <label className="check">
          <input type="checkbox" checked={e.active} onChange={(x) => set({ active: x.target.checked })} /> Active
        </label>
      </div>
    </Modal>
  );
}

export function PayrollHistory() {
  const d = useBiz();
  const nav = useNavigate();
  const runs = [...d.payrollRuns].sort((a, b) => (a.payDate < b.payDate ? 1 : -1));
  return (
    <div>
      <PageHeader
        title="Payroll history"
        actions={
          <button className="btn primary" onClick={() => nav('/payroll/run')}>
            Run payroll
          </button>
        }
      />
      <div className="card">
        {runs.length === 0 ? (
          <Empty title="No payroll runs yet" />
        ) : (
          <table className="t responsive">
            <thead>
              <tr>
                <th>Pay date</th>
                <th className="hide-sm">Period</th>
                <th className="hide-sm">Employees</th>
                <th className="r">Gross</th>
                <th className="r">Net</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="click" onClick={() => nav(`/payroll/runs/${r.id}`)}>
                  <td>{fmtDate(r.payDate)}</td>
                  <td className="hide-sm">
                    {fmtDate(r.periodStart)} – {fmtDate(r.periodEnd)}
                  </td>
                  <td className="hide-sm">{r.lines.length}</td>
                  <td className="r">{money(r.lines.reduce((s, l) => s + l.gross, 0))}</td>
                  <td className="r strong">{money(r.lines.reduce((s, l) => s + l.net, 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function PayrollRunView() {
  const { id } = useParams();
  const d = useBiz();
  const nav = useNavigate();
  const remove = useStore((s) => s.remove);
  const r = d.payrollRuns.find((x) => x.id === id);
  if (!r) return <Empty title="Payroll run not found" action={<Link to="/payroll/history">Back</Link>} />;
  return (
    <div>
      <PageHeader
        title={`Payroll · ${fmtDate(r.payDate)}`}
        sub={
          <>
            <Link to="/payroll/history">← History</Link> · Period {fmtDate(r.periodStart)} – {fmtDate(r.periodEnd)} · Paid from {d.accounts.find((a) => a.id === r.accountId)?.name}
          </>
        }
        actions={
          <>
            <button className="btn" onClick={() => window.print()}>
              Print pay stubs
            </button>
            <button
              className="btn danger"
              onClick={() => {
                if (confirmAction('Delete this payroll run? It will be removed from your books.')) {
                  remove('payrollRuns', r.id);
                  nav('/payroll/history');
                }
              }}
            >
              Delete run
            </button>
          </>
        }
      />
      <div className="stack">
        {r.lines.map((l) => {
          const e = d.employees.find((x) => x.id === l.employeeId);
          return (
            <div className="doc" key={l.employeeId} style={{ breakInside: 'avoid' }}>
              <div className="row between wrap">
                <div>
                  <h2>Pay stub</h2>
                  <div className="muted">{d.settings.name}</div>
                </div>
                <div className="r">
                  <div className="strong">{fullName(e)}</div>
                  {formatAddress(e?.address).map((x) => (
                    <div key={x}>{x}</div>
                  ))}
                </div>
              </div>
              <div className="hr" />
              <div className="grid cols-4">
                <div>
                  <div className="muted small">Pay date</div>
                  {fmtDate(r.payDate)}
                </div>
                <div>
                  <div className="muted small">Period</div>
                  {fmtDate(r.periodStart)} – {fmtDate(r.periodEnd)}
                </div>
                <div>
                  <div className="muted small">Hours</div>
                  {e?.payType === 'hourly' ? l.hours : '—'}
                </div>
                <div>
                  <div className="muted small">Net pay</div>
                  <strong>{money(l.net)}</strong>
                </div>
              </div>
              <table className="t mt">
                <tbody>
                  <tr>
                    <td>Gross pay</td>
                    <td className="r">{money(l.gross)}</td>
                  </tr>
                  <tr>
                    <td>Tax withholding</td>
                    <td className="r">−{money(l.withholding)}</td>
                  </tr>
                  <tr>
                    <td>Other deductions</td>
                    <td className="r">−{money(l.deductions)}</td>
                  </tr>
                  <tr>
                    <td className="strong">Net pay</td>
                    <td className="r strong">{money(l.net)}</td>
                  </tr>
                  <tr>
                    <td className="muted">Employer taxes (not deducted)</td>
                    <td className="r muted">{money(l.employerTax)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type SetupStep = 'signatory' | 'schedule' | 'funding' | 'tax';

export function PayrollSetupPage() {
  const d = useBiz();
  const nav = useNavigate();
  const updateSettings = useStore((s) => s.updateSettings);
  const ps: PayrollSetup = d.settings.payroll || {};
  const [open, setOpen] = useState<SetupStep | null>(null);
  const contractors = d.vendors.filter((v) => v.contractor && !v.archived).length;
  const employees = d.employees.filter((e) => e.active).length;
  const a = d.settings.address;
  const fund = d.accounts.find((x) => x.id === ps.fundingAccountId);
  const steps: { key: string; title: string; desc: string; done: boolean; action: () => void; label: string; doneText?: string }[] = [
    { key: 'signatory', title: 'Company signatory', desc: 'The person who can sign legally binding documents on behalf of your business.', done: !!ps.signatory?.name, action: () => setOpen('signatory'), label: 'Add signatory', doneText: ps.signatory && `${ps.signatory.name}${ps.signatory.title ? `, ${ps.signatory.title}` : ''}` },
    { key: 'employees', title: 'Employees', desc: 'Add part-time, full-time, salaried or hourly employees.', done: employees > 0, action: () => nav('/payroll/employees'), label: 'Add employees', doneText: `${employees} active employee${employees === 1 ? '' : 's'}` },
    { key: 'contractors', title: 'Contractors', desc: 'Independent contractors are vendors marked “1099 contractor”. Pay them with bills or expenses.', done: contractors > 0, action: () => nav('/purchases/vendors'), label: 'Add contractor', doneText: `${contractors} contractor${contractors === 1 ? '' : 's'}` },
    { key: 'business', title: 'Business', desc: 'Your legal business name and address.', done: !!(d.settings.name && a?.line1 && a?.city), action: () => nav('/settings?tab=business'), label: 'Add details', doneText: [d.settings.name, a?.city].filter(Boolean).join(' · ') },
    { key: 'schedule', title: 'Pay schedule', desc: 'How often you run payroll and when your next payday is.', done: !!(ps.frequency && ps.nextPayDate), action: () => setOpen('schedule'), label: 'Set schedule', doneText: ps.frequency && `${ps.frequency[0].toUpperCase()}${ps.frequency.slice(1)} · next payday ${ps.nextPayDate ? fmtDate(ps.nextPayDate) : '—'}` },
    { key: 'funding', title: 'Funding account', desc: 'The bank account you pay wages and payroll taxes from.', done: !!fund, action: () => setOpen('funding'), label: 'Add account', doneText: fund?.name },
    { key: 'tax', title: 'Tax profile', desc: 'Your employer tax IDs and default withholding and employer tax rates.', done: !!(ps.ein && ps.defaultWithholdingRate !== undefined), action: () => setOpen('tax'), label: 'Add details', doneText: ps.ein && `EIN ${ps.ein} · withholding ${ps.defaultWithholdingRate ?? '—'}% · employer ${ps.defaultEmployerTaxRate ?? '—'}%` },
  ];
  const done = steps.filter((x) => x.done).length;
  const pct = Math.round((done / steps.length) * 100);
  const save = (patch: Partial<PayrollSetup>) => {
    updateSettings({ payroll: { ...ps, ...patch } });
    toast('Payroll setup saved');
    setOpen(null);
  };
  return (
    <div>
      <PageHeader
        title="Payroll setup"
        sub={`${pct}% complete — finish these steps to run payroll with the right defaults.`}
        actions={
          <button className="btn primary" disabled={!employees} onClick={() => nav('/payroll/run')}>
            Run payroll
          </button>
        }
      />
      <div className="progress mb" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Payroll setup progress">
        <div style={{ width: `${pct}%`, background: 'var(--brand)' }} />
      </div>
      <div className="card card-pad">
        {steps.map((st) => (
          <div key={st.key} className="checklist-item">
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <span className="brand-mark" style={{ background: st.done ? 'var(--ok)' : 'var(--ink-3)', width: 28, height: 28, fontSize: 13, flex: 'none' }} aria-hidden>
                {st.done ? '✓' : ''}
              </span>
              <div>
                <div className="strong">{st.title}</div>
                <div className="muted small">{st.done && st.doneText ? st.doneText : st.desc}</div>
              </div>
            </div>
            <button className={`btn sm ${st.done ? '' : 'primary'}`} onClick={st.action}>
              {st.done ? 'Edit' : st.label}
            </button>
          </div>
        ))}
      </div>
      <div className="card card-pad mt">
        <h3>Not included</h3>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Ledgerwell calculates pay, withholdings and employer taxes and records them in your books. It does not move money or file taxes: direct deposit, automatic tax filings and workers' compensation insurance need a licensed payroll provider. Pay employees from your bank and file payroll taxes yourself or with your accountant — the payroll history and reports have the numbers you need.
        </p>
      </div>
      {open === 'signatory' && <SignatoryForm initial={ps.signatory} onClose={() => setOpen(null)} onSave={(signatory) => save({ signatory })} />}
      {open === 'schedule' && (
        <SimpleForm<{ frequency: string; nextPayDate: string }>
          title="Pay schedule"
          onClose={() => setOpen(null)}
          initial={{ frequency: ps.frequency || 'biweekly', nextPayDate: ps.nextPayDate || today() }}
          onSave={(v) => save({ frequency: v.frequency as PayrollSetup['frequency'], nextPayDate: v.nextPayDate })}
          render={(v, set) => (
            <>
              <Field label="How often do you pay employees?">
                <select value={v.frequency} onChange={(e) => set({ frequency: e.target.value })}>
                  <option value="weekly">Every week</option>
                  <option value="biweekly">Every other week</option>
                  <option value="semimonthly">Twice a month</option>
                  <option value="monthly">Every month</option>
                </select>
              </Field>
              <Field label="Next payday">
                <input type="date" value={v.nextPayDate} onChange={(e) => set({ nextPayDate: e.target.value })} />
              </Field>
            </>
          )}
        />
      )}
      {open === 'funding' && (
        <SimpleForm
          title="Funding account"
          onClose={() => setOpen(null)}
          initial={{ fundingAccountId: ps.fundingAccountId || '' }}
          onSave={(v) => (v.fundingAccountId ? save({ fundingAccountId: v.fundingAccountId }) : toast('Choose an account'))}
          render={(v, set) => (
            <Field label="Pay wages from" className="full">
              <PaymentAccountSelect d={d} value={v.fundingAccountId} onChange={(fundingAccountId) => set({ fundingAccountId })} />
            </Field>
          )}
        />
      )}
      {open === 'tax' && (
        <SimpleForm
          title="Tax profile"
          onClose={() => setOpen(null)}
          initial={{ ein: ps.ein || '', stateTaxId: ps.stateTaxId || '', w: String(ps.defaultWithholdingRate ?? 15), er: String(ps.defaultEmployerTaxRate ?? 7.65) }}
          onSave={(v) => (v.ein.trim() ? save({ ein: v.ein.trim(), stateTaxId: v.stateTaxId.trim() || undefined, defaultWithholdingRate: Number(v.w) || 0, defaultEmployerTaxRate: Number(v.er) || 0 }) : toast('Enter your employer ID number'))}
          render={(v, set) => (
            <>
              <Field label="Employer ID number (EIN)">
                <input value={v.ein} onChange={(e) => set({ ein: e.target.value })} placeholder="12-3456789" />
              </Field>
              <Field label="State tax account ID">
                <input value={v.stateTaxId} onChange={(e) => set({ stateTaxId: e.target.value })} />
              </Field>
              <Field label="Default employee withholding (%)" hint="Used for new employees; you can change it per employee">
                <input type="number" min="0" max="100" step="0.01" value={v.w} onChange={(e) => set({ w: e.target.value })} />
              </Field>
              <Field label="Default employer taxes (%)" hint="e.g. 7.65% for US Social Security + Medicare">
                <input type="number" min="0" max="100" step="0.01" value={v.er} onChange={(e) => set({ er: e.target.value })} />
              </Field>
            </>
          )}
        />
      )}
    </div>
  );
}

function SimpleForm<T extends Record<string, string>>({ title, initial, onSave, onClose, render }: { title: string; initial: T; onSave: (v: T) => void; onClose: () => void; render: (v: T, set: (p: Partial<T>) => void) => React.ReactNode }) {
  const [v, setV] = useState<T>(initial);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => onSave(v)}>
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">{render(v, (p) => setV((x) => ({ ...x, ...p })))}</div>
    </Modal>
  );
}

function SignatoryForm({ initial, onSave, onClose }: { initial?: PayrollSetup['signatory']; onSave: (s: NonNullable<PayrollSetup['signatory']>) => void; onClose: () => void }) {
  return (
    <SimpleForm
      title="Company signatory"
      onClose={onClose}
      initial={{ name: initial?.name || '', title: initial?.title || '', email: initial?.email || '', phone: initial?.phone || '' }}
      onSave={(v) => (v.name.trim() ? onSave({ name: v.name.trim(), title: v.title || undefined, email: v.email || undefined, phone: v.phone || undefined }) : toast('Name is required'))}
      render={(v, set) => (
        <>
          <Field label="Full name *">
            <input value={v.name} onChange={(e) => set({ name: e.target.value })} />
          </Field>
          <Field label="Title">
            <input value={v.title} onChange={(e) => set({ title: e.target.value })} placeholder="Owner" />
          </Field>
          <Field label="Email">
            <input type="email" value={v.email} onChange={(e) => set({ email: e.target.value })} />
          </Field>
          <Field label="Phone">
            <input value={v.phone} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
        </>
      )}
    />
  );
}
