import Link from 'next/link';
import { notFound } from 'next/navigation';
import { addPayItem, deletePayItem, linkEmployeeLogin } from '@/app/actions/hr';
import { DocumentsPanel, RequirementsPanel, SectionCard, sectionsFor } from '@/components/hr/StaffCard';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { ActionForm } from '@/components/ui/ActionForm';
import { Pill } from '@/components/ui/Badges';
import { can } from '@/lib/auth';
import { sql } from '@/lib/db';
import { formatClinicTime, formatIDR, todayISO } from '@/lib/format';
import { closedDates, getAttendance, getChanges, getDocuments, getEmployee, getEmployeePayslips, getPayItems, requirementsFor } from '@/lib/hr';
import { EMPLOYEE_STATUS_LABELS, EMPLOYMENT_TYPE_LABELS, monthDates, scheduledDays, summariseAttendance, terCategory } from '@/lib/hr-shared';
import { audit, requirePermission } from '@/lib/session';

export default async function StaffCardPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('hr');
  const employee = await getEmployee(Number((await params).id));
  if (!employee) notFound();
  await audit(user.id, 'view', 'employee', employee.id);
  const payroll = can(user.role, 'payroll');
  const period = todayISO().slice(0, 7);
  const monthEnd = monthDates(period).at(-1)!;
  const [docs, items, changes, attendance, closed, payslips, logins] = await Promise.all([
    getDocuments(employee.id),
    payroll ? getPayItems(employee.id) : Promise.resolve([]),
    getChanges(employee.id),
    getAttendance(employee.id, `${period}-01`, monthEnd),
    closedDates(`${period}-01`, monthEnd),
    payroll ? getEmployeePayslips(employee.id, true) : Promise.resolve([]),
    employee.user_id ? Promise.resolve([]) : sql<{ id: number; name: string; email: string }>`
      SELECT id, name, email FROM users u WHERE role <> 'patient' AND is_active AND NOT EXISTS (SELECT 1 FROM employees e WHERE e.user_id = u.id) ORDER BY name`,
  ]);
  const reqs = requirementsFor(employee, docs);
  const month = summariseAttendance(
    scheduledDays(period, employee.work_days, { start: employee.start_date, end: employee.end_date, closed }),
    attendance,
    todayISO()
  );

  return (
    <div className="max-w-6xl">
      <PageHeader
        eyebrow={`Staff card · ${employee.employee_number}`}
        title={employee.full_name}
        back={{ href: '/dashboard/hr/staff', label: 'Staff cards' }}
        actions={<Pill tone={employee.status === 'active' ? 'teal' : employee.status === 'on_leave' ? 'amber' : 'stone'}>{EMPLOYEE_STATUS_LABELS[employee.status]}</Pill>}
      />
      <p className="-mt-2 mb-6 text-sm text-ink-soft">
        {employee.job_title ?? 'No job title'}{employee.department ? ` · ${employee.department}` : ''} · {EMPLOYMENT_TYPE_LABELS[employee.employment_type]}
        {employee.self_updated_at ? ` · last updated by them ${formatClinicTime(employee.self_updated_at)}` : ''}
      </p>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {sectionsFor(employee, { self: false, payroll }).map((s) => <SectionCard key={s.key} employee={employee} section={s} editable />)}
          {payroll ? (
            <section className="card">
              <h2 className="card-title mb-2">Recurring allowances and deductions</h2>
              <p className="mb-3 text-xs text-ink-soft">Added to every payslip. “Fixed” allowances count towards the BPJS wage; taxable ones towards PPh 21. TER category: {terCategory(employee.ptkp_status) ?? 'set the PTKP status'}.</p>
              {items.length ? (
                <ul className="mb-3 divide-y divide-line text-sm">
                  {items.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                      <span>{i.kind === 'deduction' ? '−' : '+'} {i.label}<span className="text-xs text-ink-soft">{i.kind === 'earning' ? ` · ${i.taxable ? 'taxable' : 'not taxable'}${i.fixed ? ' · fixed (BPJS)' : ''}` : ''}</span></span>
                      <span className="flex items-center gap-3">
                        {formatIDR(i.amount)}
                        <ActionForm action={deletePayItem} submitLabel="Remove" submitClassName="text-xs text-ink-soft underline" inline>
                          <input type="hidden" name="item_id" value={i.id} />
                        </ActionForm>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <ActionForm action={addPayItem} submitLabel="Add" submitClassName="btn-ghost btn-sm" resetOnSuccess className="space-y-2">
                <input type="hidden" name="employee_id" value={employee.id} />
                <div className="grid gap-2 sm:grid-cols-3">
                  <select name="kind" className="input py-1.5 text-sm" aria-label="Type"><option value="earning">Allowance</option><option value="deduction">Deduction</option></select>
                  <input name="label" className="input py-1.5 text-sm" placeholder="e.g. Transport allowance" aria-label="Description" />
                  <input name="amount" className="input py-1.5 text-sm" inputMode="numeric" placeholder="Monthly amount (Rp)" aria-label="Amount" />
                </div>
                <div className="flex gap-4 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" name="taxable" defaultChecked className="accent-teal" /> Taxable</label>
                  <label className="flex items-center gap-2"><input type="checkbox" name="fixed" className="accent-teal" /> Fixed allowance (counts for BPJS)</label>
                </div>
              </ActionForm>
            </section>
          ) : null}
        </div>

        <aside className="space-y-6">
          <RequirementsPanel items={reqs} />
          <section className="card">
            <h2 className="card-title mb-2">Login</h2>
            {employee.user_id ? (
              <p className="text-sm">
                Signs in as <strong>{employee.login_email}</strong>{employee.login_active ? '' : ' (inactive)'}. They can see their own card, payslips and attendance under My HR.
              </p>
            ) : (
              <div className="space-y-3 text-sm">
                <p className="text-ink-soft">No login yet, so they can’t check in or see their payslips.</p>
                {logins.length ? (
                  <ActionForm action={linkEmployeeLogin} submitLabel="Link" submitClassName="btn-ghost btn-sm" inline>
                    <input type="hidden" name="employee_id" value={employee.id} />
                    <select name="user_id" className="input w-auto py-1.5 text-sm" aria-label="Existing login">
                      {logins.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.email})</option>)}
                    </select>
                  </ActionForm>
                ) : null}
                {can(user.role, 'manageStaffAccounts') ? (
                  <ActionForm action={linkEmployeeLogin} submitLabel="Create login" submitClassName="btn-primary btn-sm" className="space-y-2">
                    <input type="hidden" name="employee_id" value={employee.id} />
                    <input name="email" type="email" className="input py-1.5 text-sm" placeholder="Work email to sign in with" aria-label="Login email" />
                  </ActionForm>
                ) : null}
              </div>
            )}
          </section>
          <section className="card">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="card-title">This month</h2>
              <Link href={`/dashboard/hr/attendance?employee=${employee.id}`} className="text-xs text-teal underline">Attendance</Link>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <div><dt className="text-xs text-ink-soft">Work days so far</dt><dd className="font-semibold">{month.present + month.leave + month.absent} of {month.scheduled}</dd></div>
              <div><dt className="text-xs text-ink-soft">Present</dt><dd className="font-semibold">{month.present}</dd></div>
              <div><dt className="text-xs text-ink-soft">Late</dt><dd className={`font-semibold ${month.late ? 'text-amber-800' : ''}`}>{month.late}</dd></div>
              <div><dt className="text-xs text-ink-soft">Absent (no check-in)</dt><dd className={`font-semibold ${month.absent ? 'text-red-700' : ''}`}>{month.absent}</dd></div>
            </dl>
          </section>
          <DocumentsPanel employeeId={employee.id} docs={docs} canDelete />
          {payroll ? (
            <section className="card">
              <h2 className="card-title mb-2">Payslips</h2>
              {payslips.length ? (
                <ul className="divide-y divide-line text-sm">
                  {payslips.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                      <Link href={`/dashboard/hr/payroll/${p.run_id}#payslip-${p.id}`} className="text-teal hover:underline">{p.period}</Link>
                      <span>{formatIDR(p.net)} <span className="text-xs text-ink-soft">{p.run_status}</span></span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-ink-soft">None yet.</p>}
            </section>
          ) : null}
          <section className="card">
            <h2 className="card-title mb-2">Change log</h2>
            {changes.length ? (
              <ul className="space-y-1 text-xs text-ink-soft">
                {changes.map((c) => (
                  <li key={c.id}>{formatClinicTime(c.created_at)} · <strong className="text-ink">{c.by_self ? 'They' : c.user_name ?? 'HR'}</strong> updated {c.fields.join(', ').replace(/_/g, ' ')}</li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-soft">No changes yet.</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
