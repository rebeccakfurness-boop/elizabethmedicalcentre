import Link from 'next/link';
import { PageHeader, StatTile } from '@/components/dashboard/PageHeader';
import { can } from '@/lib/auth';
import { formatIDR } from '@/lib/format';
import { todayBoard } from '@/lib/hr-attendance';
import { getRequirementAlerts, listApplicants, listEmployees, listRuns } from '@/lib/hr';
import { STAGE_LABELS, STAGES } from '@/lib/hr-shared';
import { requirePermission } from '@/lib/session';

export default async function HrOverviewPage() {
  const user = await requirePermission('hr');
  const payroll = can(user.role, 'payroll');
  const [employees, alerts, board, applicants, runs] = await Promise.all([
    listEmployees('current'),
    getRequirementAlerts(),
    todayBoard(),
    listApplicants(),
    payroll ? listRuns() : Promise.resolve([]),
  ]);
  const urgent = alerts.flatMap((a) => a.issues.filter((i) => i.state === 'expired' || i.state === 'expiring').map((i) => ({ ...i, employee: a.employee })));
  const inNow = board.filter((b) => b.checkedIn && !b.checkedOut).length;
  const notIn = board.filter((b) => !b.checkedIn && (!b.record || b.record.status === 'present')).length;
  const pipeline = STAGES.filter((s) => s !== 'hired' && s !== 'rejected').map((s) => ({ stage: s, n: applicants.filter((a) => a.stage === s).length }));
  const lastRun = runs[0];

  return (
    <div className="max-w-6xl">
      <PageHeader eyebrow="HR" title="People" actions={<Link href="/dashboard/hr/staff" className="btn-clay btn-sm">Staff cards</Link>} />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Current staff" value={employees.length} href="/dashboard/hr/staff" />
        <StatTile label="In the clinic now" value={inNow} note={notIn ? `${notIn} not checked in yet` : undefined} href="/dashboard/hr/attendance" />
        <StatTile label="Documents expiring or expired" value={urgent.length} tone={urgent.length ? 'alert' : 'good'} href="#expiring" />
        <StatTile label="Applicants in progress" value={pipeline.reduce((s, p) => s + p.n, 0)} href="/dashboard/hr/recruitment" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section id="expiring" className="card">
          <h2 className="card-title mb-3">Expiring soon or expired</h2>
          {urgent.length ? (
            <ul className="space-y-1 text-sm">
              {urgent.map((i, n) => (
                <li key={n} className={i.state === 'expired' ? 'text-red-700' : 'text-orange-700'}>
                  <Link href={`/dashboard/hr/staff/${i.employee.id}`} className="font-semibold underline">{i.employee.full_name}</Link>: {i.label} {i.detail}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-soft">Nothing expires in the next 60 days.</p>}
          {alerts.length ? (
            <p className="mt-3 text-xs text-ink-soft">{alerts.length} staff card{alerts.length === 1 ? ' has' : 's have'} missing details or documents. <Link href="/dashboard/hr/staff" className="text-teal underline">See staff cards</Link></p>
          ) : null}
        </section>
        <section className="card">
          <div className="mb-3 flex items-center justify-between"><h2 className="card-title">Recruitment</h2><Link href="/dashboard/hr/recruitment" className="text-sm text-teal underline">Board</Link></div>
          <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {pipeline.map((p) => (
              <li key={p.stage} className="rounded-xl bg-paper p-3 text-center"><p className="text-2xl font-bold text-pulse">{p.n}</p><p className="text-xs text-ink-soft">{STAGE_LABELS[p.stage]}</p></li>
            ))}
          </ul>
        </section>
        {payroll ? (
          <section className="card">
            <div className="mb-3 flex items-center justify-between"><h2 className="card-title">Payroll</h2><Link href="/dashboard/hr/payroll" className="text-sm text-teal underline">All payroll</Link></div>
            {lastRun ? (
              <p className="text-sm">
                Latest: <Link href={`/dashboard/hr/payroll/${lastRun.id}`} className="font-semibold text-teal underline">{lastRun.period}</Link> · {lastRun.payslip_count} staff · take-home {formatIDR(lastRun.total_net)} · {lastRun.status}
              </p>
            ) : <p className="text-sm text-ink-soft">No payroll yet.</p>}
          </section>
        ) : null}
        <section className="card">
          <div className="mb-3 flex items-center justify-between"><h2 className="card-title">Today</h2><Link href="/dashboard/hr/attendance" className="text-sm text-teal underline">Attendance</Link></div>
          <ul className="space-y-1 text-sm">
            {board.map((b) => (
              <li key={b.employee.id} className="flex justify-between gap-2">
                <span>{b.employee.preferred_name ?? b.employee.full_name}</span>
                <span className={b.checkedIn ? (b.record?.late_minutes ? 'text-amber-800' : 'text-teal') : 'text-ink-soft'}>
                  {b.checkedIn ? `in ${b.checkedIn}${b.checkedOut ? `, out ${b.checkedOut}` : ''}` : b.record && b.record.status !== 'present' ? b.record.status : 'not in yet'}
                  {b.away ? ' · away from clinic' : ''}
                </span>
              </li>
            ))}
            {!board.length ? <li className="text-ink-soft">Nobody scheduled today.</li> : null}
          </ul>
        </section>
      </div>
    </div>
  );
}
