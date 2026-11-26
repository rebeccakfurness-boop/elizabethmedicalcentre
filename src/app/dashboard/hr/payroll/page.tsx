import Link from 'next/link';
import { createPayrollRun } from '@/app/actions/payroll';
import { EmptyState, PageHeader } from '@/components/dashboard/PageHeader';
import { ActionForm } from '@/components/ui/ActionForm';
import { Pill } from '@/components/ui/Badges';
import { formatDate, formatIDR, todayISO } from '@/lib/format';
import { listRuns } from '@/lib/hr';
import { requirePermission } from '@/lib/session';

const monthName = (period: string) => new Date(`${period}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function PayrollPage() {
  await requirePermission('payroll');
  const runs = await listRuns();
  return (
    <div className="max-w-5xl">
      <PageHeader eyebrow="HR" title="Payroll" back={{ href: '/dashboard/hr', label: 'HR' }} actions={<Link href="/dashboard/hr/settings" className="btn-ghost btn-sm">BPJS and tax settings</Link>} />
      <section className="card mb-6">
        <h2 className="card-title mb-3">Run payroll for a month</h2>
        <ActionForm action={createPayrollRun} submitLabel="Create payslips" submitClassName="btn-clay" inline>
          <label className="text-sm">Month <input type="month" name="period" defaultValue={todayISO().slice(0, 7)} className="input ml-1 w-auto py-1.5" /></label>
          <label className="text-sm">Pay date <input type="date" name="pay_date" className="input ml-1 w-auto py-1.5" /></label>
        </ActionForm>
        <p className="mt-2 text-xs text-ink-soft">A draft payslip is made for everyone employed that month, from their salary, allowances and attendance. Check and adjust them (overtime, THR, bonuses, PPh 21), then finalise.</p>
      </section>
      {runs.length ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="table text-sm">
            <thead><tr><th>Month</th><th>Staff</th><th>Gross</th><th>Take-home</th><th>PPh 21</th><th>Employer BPJS</th><th>Status</th></tr></thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/dashboard/hr/payroll/${r.id}`} className="font-semibold text-teal hover:underline">{monthName(r.period)}</Link>{r.pay_date ? <span className="block text-xs text-ink-soft">pay date {formatDate(r.pay_date)}</span> : null}</td>
                  <td>{r.payslip_count}</td>
                  <td>{formatIDR(r.total_gross)}</td>
                  <td className="font-semibold">{formatIDR(r.total_net)}</td>
                  <td>{formatIDR(r.total_pph21)}</td>
                  <td>{formatIDR(r.total_employer_bpjs)}</td>
                  <td><Pill tone={r.status === 'paid' ? 'teal' : r.status === 'finalised' ? 'clay' : 'amber'}>{r.status === 'draft' ? 'Draft' : r.status === 'finalised' ? 'Finalised' : 'Paid'}</Pill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState>No payroll yet.</EmptyState>}
      <p className="mt-4 text-xs text-ink-soft">
        PPh 21 is worked out with the TER method from each person’s TER rate (set on their staff card, or per payslip). Check the rates against the DJP tables with your accountant,
        and remember the annual (December) PPh 21 reconciliation and the monthly SPT Masa / BPJS reports are done outside this system.
      </p>
    </div>
  );
}
