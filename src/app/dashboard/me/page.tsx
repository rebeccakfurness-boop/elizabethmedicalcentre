import { addAttendanceNote } from '@/app/actions/attendance';
import { CheckInCard } from '@/components/hr/CheckInCard';
import { DocumentsPanel, RequirementsPanel, SectionCard, sectionsFor } from '@/components/hr/StaffCard';
import { EmptyState, PageHeader } from '@/components/dashboard/PageHeader';
import { ActionForm } from '@/components/ui/ActionForm';
import { addDaysISO, formatDate, formatIDR, todayISO } from '@/lib/format';
import { getAttendance, getDocuments, getEmployeeByUser, getEmployeePayslips, getTodayAttendance, requirementsFor } from '@/lib/hr';
import { ATTENDANCE_LABELS, clinicTime, EMPLOYMENT_TYPE_LABELS } from '@/lib/hr-shared';
import { requireStaff } from '@/lib/session';

const monthName = (period: string) => new Date(`${period}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function MyHrPage() {
  const user = await requireStaff();
  const employee = await getEmployeeByUser(user.id);
  if (!employee) {
    return (
      <div className="max-w-3xl">
        <PageHeader eyebrow="My HR" title={`Hello, ${user.name.split(' ')[0]}`} />
        <EmptyState>Your staff card hasn’t been set up yet. Ask HR to create it and link it to your login; then you can check in, update your details and download payslips here.</EmptyState>
      </div>
    );
  }
  const today = todayISO();
  const [todayRec, docs, payslips, attendance] = await Promise.all([
    getTodayAttendance(employee.id),
    getDocuments(employee.id),
    getEmployeePayslips(employee.id),
    getAttendance(employee.id, addDaysISO(today, -45), today),
  ]);
  const reqs = requirementsFor(employee, docs);
  const forgot = attendance.find((a) => a.work_date < today && a.check_in_at && !a.check_out_at && !a.note);

  return (
    <div className="max-w-6xl">
      <PageHeader eyebrow={`My HR · ${employee.employee_number}`} title={employee.preferred_name ?? employee.full_name} />
      <p className="-mt-2 mb-6 text-sm text-ink-soft">
        {employee.job_title ?? ''}{employee.department ? ` · ${employee.department}` : ''} · {EMPLOYMENT_TYPE_LABELS[employee.employment_type]}
        {employee.start_date ? ` · since ${formatDate(employee.start_date)}` : ''}
      </p>
      <div className="mb-6">
        <CheckInCard
          checkedInAt={todayRec?.check_in_at ? clinicTime(todayRec.check_in_at) : null}
          checkedOutAt={todayRec?.check_out_at ? clinicTime(todayRec.check_out_at) : null}
          shift={`${employee.shift_start}–${employee.shift_end}`}
        />
      </div>
      {forgot ? (
        <section className="card mb-6 border-amber-300">
          <p className="mb-2 text-sm font-semibold text-amber-900">You didn’t check out on {formatDate(forgot.work_date)}. Tell HR what time you left:</p>
          <ActionForm action={addAttendanceNote} submitLabel="Send to HR" submitClassName="btn-ghost btn-sm" inline>
            <input type="hidden" name="work_date" value={forgot.work_date} />
            <input name="note" className="input w-72 py-1.5 text-sm" placeholder="e.g. Forgot to check out, left at 17:15" aria-label="Note for HR" />
          </ActionForm>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card">
            <h2 className="card-title mb-3">Payslips</h2>
            {payslips.length ? (
              <ul className="divide-y divide-line text-sm">
                {payslips.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="font-semibold">{monthName(p.period)}</span>
                    <span className="flex items-center gap-3">
                      <span>{formatIDR(p.net)}</span>
                      <a href={`/api/payslips/${p.id}/pdf`} target="_blank" rel="noreferrer" className="btn-ghost btn-sm">Download PDF</a>
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-soft">Your payslips will appear here once payroll is finalised.</p>}
          </section>
          <p className="text-sm text-ink-soft">Keep your details up to date. HR is told which fields you change. Your job, salary and contract details can only be changed by HR.</p>
          {sectionsFor(employee, { self: true, payroll: false }).map((s) => <SectionCard key={s.key} employee={employee} section={s} editable />)}
        </div>
        <aside className="space-y-6">
          <RequirementsPanel items={reqs} />
          <DocumentsPanel employeeId={employee.id} docs={docs} canDelete={false} />
          <section className="card">
            <h2 className="card-title mb-2">Recent attendance</h2>
            {attendance.length ? (
              <ul className="space-y-1 text-sm">
                {attendance.slice(0, 20).map((a) => (
                  <li key={a.id} className="flex justify-between gap-2">
                    <span>{formatDate(a.work_date)}</span>
                    <span className={a.late_minutes ? 'text-amber-800' : 'text-ink-soft'}>
                      {a.status === 'present' && a.check_in_at
                        ? `${clinicTime(a.check_in_at)}–${a.check_out_at ? clinicTime(a.check_out_at) : '?'}${a.late_minutes ? ` (${a.late_minutes} min late)` : ''}`
                        : ATTENDANCE_LABELS[a.status]}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-soft">No check-ins yet.</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
