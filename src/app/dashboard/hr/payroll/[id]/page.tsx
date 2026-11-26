import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  addEmployeeToRun,
  addPayslipLine,
  deletePayrollRun,
  emailAllPayslips,
  emailPayslip,
  rebuildPayslip,
  removePayslip,
  removePayslipLine,
  setPayslipTax,
  setRunStatus,
} from '@/app/actions/payroll';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { ActionForm } from '@/components/ui/ActionForm';
import { Pill } from '@/components/ui/Badges';
import { formatClinicTime, formatDate, formatIDR } from '@/lib/format';
import { getPayslipLines, getRun, getRunPayslips, listEmployees } from '@/lib/hr';
import { terCategory } from '@/lib/hr-shared';
import { employedDuring } from '@/lib/payroll';
import { requirePermission } from '@/lib/session';

const monthName = (period: string) => new Date(`${period}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const KIND_LABEL = { earning: 'Earning', deduction: 'Deduction', bpjs_employee: 'BPJS (staff)', bpjs_employer: 'BPJS (clinic pays)', tax: 'Tax' } as const;

export default async function PayrollRunPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission('payroll');
  const run = await getRun(Number((await params).id));
  if (!run) notFound();
  const payslips = await getRunPayslips(run.id);
  const [lines, employees] = await Promise.all([getPayslipLines(payslips.map((p) => p.id)), listEmployees('all')]);
  const draft = run.status === 'draft';
  const missing = employees.filter((e) => employedDuring(e, run.period) && !payslips.some((p) => p.employee_id === e.id));

  return (
    <div className="max-w-6xl">
      <PageHeader
        eyebrow={`Payroll · ${run.payslip_count} staff${run.pay_date ? ` · pay date ${formatDate(run.pay_date)}` : ''}`}
        title={monthName(run.period)}
        back={{ href: '/dashboard/hr/payroll', label: 'Payroll' }}
        actions={
          <>
            <Pill tone={run.status === 'paid' ? 'teal' : run.status === 'finalised' ? 'clay' : 'amber'}>{run.status === 'draft' ? 'Draft' : run.status === 'finalised' ? 'Finalised' : 'Paid'}</Pill>
            <a href={`/api/hr/payroll/${run.id}/bank`} className="btn-ghost btn-sm">Bank transfer CSV</a>
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <div className="card"><p className="text-xs text-ink-soft">Gross pay</p><p className="text-lg font-bold">{formatIDR(run.total_gross)}</p></div>
        <div className="card"><p className="text-xs text-ink-soft">Take-home to transfer</p><p className="text-lg font-bold text-teal">{formatIDR(run.total_net)}</p></div>
        <div className="card"><p className="text-xs text-ink-soft">PPh 21 to pay to the tax office</p><p className="text-lg font-bold">{formatIDR(run.total_pph21)}</p></div>
        <div className="card"><p className="text-xs text-ink-soft">Employer BPJS</p><p className="text-lg font-bold">{formatIDR(run.total_employer_bpjs)}</p></div>
      </div>

      <section className="card mb-6 flex flex-wrap items-center gap-3">
        {draft ? (
          <>
            <ActionForm action={setRunStatus} submitLabel="Finalise payroll" submitClassName="btn-clay" inline confirm="Finalise? Payslips are locked and staff can see them in My HR.">
              <input type="hidden" name="run_id" value={run.id} />
              <input type="hidden" name="to" value="finalised" />
              <label className="text-sm">Pay date <input type="date" name="pay_date" defaultValue={run.pay_date ?? ''} className="input ml-1 w-auto py-1.5" /></label>
            </ActionForm>
            <ActionForm action={deletePayrollRun} submitLabel="Delete draft" submitClassName="text-xs text-ink-soft underline" inline confirm="Delete this draft payroll and its payslips?">
              <input type="hidden" name="run_id" value={run.id} />
            </ActionForm>
          </>
        ) : (
          <>
            <ActionForm action={emailAllPayslips} submitLabel="Email payslips to staff" submitClassName="btn-primary" inline>
              <input type="hidden" name="run_id" value={run.id} />
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="only_new" defaultChecked className="accent-teal" /> Only those not sent yet</label>
            </ActionForm>
            {run.status === 'finalised' ? (
              <>
                <ActionForm action={setRunStatus} submitLabel="Mark as paid" submitClassName="btn-ghost" inline>
                  <input type="hidden" name="run_id" value={run.id} />
                  <input type="hidden" name="to" value="paid" />
                </ActionForm>
                <ActionForm action={setRunStatus} submitLabel="Reopen for changes" submitClassName="text-xs text-ink-soft underline" inline confirm="Reopen? Staff won’t see these payslips until you finalise again.">
                  <input type="hidden" name="run_id" value={run.id} />
                  <input type="hidden" name="to" value="draft" />
                </ActionForm>
              </>
            ) : <span className="text-sm text-ink-soft">Paid {run.paid_at ? formatClinicTime(run.paid_at) : ''}</span>}
          </>
        )}
      </section>

      <div className="space-y-4">
        {payslips.map((p) => {
          const mine = lines.filter((l) => l.payslip_id === p.id);
          return (
            <details key={p.id} id={`payslip-${p.id}`} className="card scroll-mt-6">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-pulse">{p.employee_name}</strong> <span className="text-xs text-ink-soft">{p.employee_number}{p.job_title ? ` · ${p.job_title}` : ''}</span>
                  {!p.bank_account_number ? <span className="ml-2 text-xs text-amber-800">no bank account</span> : null}
                </span>
                <span className="flex items-center gap-3 text-sm">
                  <span className="text-ink-soft">gross {formatIDR(p.gross)}</span>
                  <strong>{formatIDR(p.net)}</strong>
                  {p.emailed_at ? <Pill tone="teal">Emailed</Pill> : null}
                </span>
              </summary>
              <div className="mt-4 grid gap-6 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  <table className="table text-sm">
                    <tbody>
                      {mine.map((l) => (
                        <tr key={l.id} className={l.kind === 'bpjs_employer' ? 'text-ink-soft' : ''}>
                          <td className="text-xs">{KIND_LABEL[l.kind]}</td>
                          <td>{l.label}{l.kind === 'earning' && !l.taxable ? <span className="text-xs text-ink-soft"> · not taxable</span> : null}</td>
                          <td className="text-right">{l.kind === 'earning' || l.kind === 'bpjs_employer' ? '' : '−'}{formatIDR(l.amount)}</td>
                          <td className="w-16 text-right">
                            {draft && !l.auto ? (
                              <ActionForm action={removePayslipLine} submitLabel="✕" submitClassName="text-xs text-ink-soft hover:text-red-700" inline>
                                <input type="hidden" name="payslip_id" value={p.id} />
                                <input type="hidden" name="line_id" value={l.id} />
                              </ActionForm>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                      <tr className="font-bold"><td></td><td>Take-home pay</td><td className="text-right">{formatIDR(p.net)}</td><td></td></tr>
                    </tbody>
                  </table>
                  {draft ? (
                    <ActionForm action={addPayslipLine} submitLabel="Add" submitClassName="btn-ghost btn-sm" inline resetOnSuccess>
                      <input type="hidden" name="payslip_id" value={p.id} />
                      <select name="kind" className="input w-auto py-1.5 text-sm" aria-label="Type"><option value="earning">Earning</option><option value="deduction">Deduction</option></select>
                      <input name="label" className="input w-48 py-1.5 text-sm" placeholder="e.g. Overtime, THR, Bonus" aria-label="Description" />
                      <input name="amount" className="input w-32 py-1.5 text-sm" inputMode="numeric" placeholder="Rp" aria-label="Amount" />
                      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="taxable" defaultChecked className="accent-teal" /> taxable</label>
                    </ActionForm>
                  ) : null}
                </div>
                <div className="space-y-3 text-sm">
                  <p className="text-xs text-ink-soft">
                    Attendance: {p.days_present}/{p.days_scheduled} days present · {p.days_leave} leave/sick · {p.days_absent} absent · {p.late_count} late
                  </p>
                  <p className="text-xs text-ink-soft">PTKP {p.ptkp_status ?? 'not set'} · TER category {terCategory(p.ptkp_status) ?? '?'} · taxable gross {formatIDR(p.taxable_gross)}</p>
                  {draft ? (
                    <ActionForm action={setPayslipTax} submitLabel="Update PPh 21" submitClassName="btn-ghost btn-sm" className="space-y-2">
                      <input type="hidden" name="payslip_id" value={p.id} />
                      <label className="block text-xs">TER rate (%) <input name="ter_rate" defaultValue={String(p.pph21_ter_rate)} inputMode="decimal" className="input mt-1 py-1.5" /></label>
                      <label className="block text-xs">Or a fixed PPh 21 amount (e.g. December) <input name="override" defaultValue={p.pph21_override ?? ''} inputMode="numeric" className="input mt-1 py-1.5" placeholder="leave blank to use the rate" /></label>
                    </ActionForm>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <a href={`/api/payslips/${p.id}/pdf`} target="_blank" rel="noreferrer" className="btn-primary btn-sm">{draft ? 'Preview PDF' : 'PDF'}</a>
                    {!draft ? (
                      <ActionForm action={emailPayslip} submitLabel={p.emailed_at ? 'Email again' : 'Email'} submitClassName="btn-ghost btn-sm" inline>
                        <input type="hidden" name="payslip_id" value={p.id} />
                      </ActionForm>
                    ) : null}
                  </div>
                  {p.emailed_at ? <p className="text-xs text-ink-soft">Emailed to {p.emailed_to} {formatClinicTime(p.emailed_at)}</p> : !p.personal_email ? <p className="text-xs text-amber-800">No personal email on the staff card.</p> : null}
                  {draft ? (
                    <div className="flex flex-wrap gap-3 border-t border-line pt-3">
                      <ActionForm action={rebuildPayslip} submitLabel="Rebuild from staff card" submitClassName="text-xs text-teal underline" inline confirm="Rebuild from the staff card? Lines added by hand are removed.">
                        <input type="hidden" name="payslip_id" value={p.id} />
                      </ActionForm>
                      <ActionForm action={removePayslip} submitLabel="Remove from this payroll" submitClassName="text-xs text-ink-soft underline" inline confirm={`Remove ${p.employee_name} from this payroll?`}>
                        <input type="hidden" name="payslip_id" value={p.id} />
                      </ActionForm>
                      <Link href={`/dashboard/hr/staff/${p.employee_id}`} className="text-xs text-teal underline">Staff card</Link>
                    </div>
                  ) : null}
                </div>
              </div>
            </details>
          );
        })}
      </div>
      {draft && missing.length ? (
        <section className="card mt-6">
          <ActionForm action={addEmployeeToRun} submitLabel="Add to this payroll" submitClassName="btn-ghost btn-sm" inline>
            <input type="hidden" name="run_id" value={run.id} />
            <select name="employee_id" className="input w-auto py-1.5 text-sm" aria-label="Staff member">
              {missing.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </select>
          </ActionForm>
        </section>
      ) : null}
    </div>
  );
}
