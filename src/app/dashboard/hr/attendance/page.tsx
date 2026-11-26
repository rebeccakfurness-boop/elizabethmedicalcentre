import Link from 'next/link';
import { saveAttendance } from '@/app/actions/attendance';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { ActionForm } from '@/components/ui/ActionForm';
import { Pill } from '@/components/ui/Badges';
import { formatDate, todayISO } from '@/lib/format';
import { monthGrid, todayBoard, type CellCode } from '@/lib/hr-attendance';
import { ATTENDANCE_LABELS, clinicTime, weekdayOf } from '@/lib/hr-shared';
import { requirePermission } from '@/lib/session';

const CELL: Record<CellCode, string> = {
  P: 'bg-teal-soft text-teal-deep',
  L: 'bg-amber-100 text-amber-900',
  O: 'bg-orange-100 text-orange-900',
  S: 'bg-sky-100 text-sky-900',
  V: 'bg-violet-100 text-violet-900',
  H: 'bg-stone-200 text-stone-700',
  A: 'bg-red-100 text-red-800 font-bold',
  '-': 'text-stone-300',
  '': '',
};

function shiftMonth(period: string, delta: number) {
  const [y, m] = period.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ period?: string; employee?: string; date?: string }> }) {
  await requirePermission('hr');
  const sp = await searchParams;
  const period = sp.period && /^\d{4}-\d{2}$/.test(sp.period) ? sp.period : todayISO().slice(0, 7);
  const employeeId = sp.employee ? Number(sp.employee) : undefined;
  const [grid, board] = await Promise.all([monthGrid(period, employeeId), todayBoard()]);
  const editRow = sp.date && employeeId ? grid.rows.find((r) => r.employee.id === employeeId) : undefined;
  const editCell = editRow?.cells.find((c) => c.date === sp.date);
  const link = (q: Record<string, string | number | undefined>) =>
    `/dashboard/hr/attendance?${new URLSearchParams(Object.entries({ period, ...q }).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)])).toString()}`;

  return (
    <div className="max-w-7xl">
      <PageHeader eyebrow="HR" title="Attendance" back={{ href: '/dashboard/hr', label: 'HR' }} actions={<a href={`/api/hr/attendance?period=${period}`} className="btn-ghost btn-sm">Download CSV</a>} />

      <section className="card mb-6">
        <h2 className="card-title mb-3">Today, {formatDate(todayISO())}</h2>
        {board.length ? (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {board.map((b) => (
              <li key={b.employee.id} className={`rounded-xl border px-3 py-2 text-sm ${b.checkedIn ? 'border-teal/40 bg-teal-soft/50' : 'border-line'}`}>
                <Link href={`/dashboard/hr/staff/${b.employee.id}`} className="font-semibold text-teal hover:underline">{b.employee.preferred_name ?? b.employee.full_name}</Link>
                <span className="block text-xs text-ink-soft">
                  {b.checkedIn ? `In ${b.checkedIn}${b.checkedOut ? ` · out ${b.checkedOut}` : ''}` : `Not checked in (starts ${b.employee.shift_start})`}
                  {b.record && b.record.late_minutes ? <strong className="text-amber-800"> · {b.record.late_minutes} min late</strong> : null}
                  {b.away ? <strong className="text-red-700"> · {b.record!.check_in_distance_m} m from clinic</strong> : null}
                  {b.record && b.record.status !== 'present' ? ` · ${ATTENDANCE_LABELS[b.record.status]}` : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-soft">Nobody is scheduled today.</p>}
      </section>

      {editRow && editCell ? (
        <section className="card mb-6 border-teal/40">
          <h2 className="card-title mb-3">{editRow.employee.full_name} · {formatDate(editCell.date)}</h2>
          {editCell.record?.note ? <p className="mb-2 text-sm">Note: “{editCell.record.note}”</p> : null}
          <ActionForm action={saveAttendance} submitLabel="Save" submitClassName="btn-primary btn-sm" className="space-y-3">
            <input type="hidden" name="employee_id" value={editRow.employee.id} />
            <input type="hidden" name="work_date" value={editCell.date} />
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="label" htmlFor="status">Status</label>
                <select className="input" id="status" name="status" defaultValue={editCell.record?.status ?? 'present'}>
                  {Object.entries(ATTENDANCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div><label className="label" htmlFor="check_in">Check-in</label><input className="input" id="check_in" name="check_in" type="time" defaultValue={editCell.record?.check_in_at ? clinicTime(editCell.record.check_in_at) : editRow.employee.shift_start} /></div>
              <div><label className="label" htmlFor="check_out">Check-out</label><input className="input" id="check_out" name="check_out" type="time" defaultValue={editCell.record?.check_out_at ? clinicTime(editCell.record.check_out_at) : ''} /></div>
              <div><label className="label" htmlFor="note">Note</label><input className="input" id="note" name="note" defaultValue={editCell.record?.note ?? ''} /></div>
            </div>
            <label className="flex items-center gap-2 text-xs text-ink-soft"><input type="checkbox" name="clear" className="accent-teal" /> Clear this day completely</label>
            {editCell.record?.edited_by_name ? <p className="text-xs text-ink-soft">Last corrected by {editCell.record.edited_by_name}</p> : null}
          </ActionForm>
        </section>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href={link({ period: shiftMonth(period, -1), employee: employeeId })} className="btn-ghost btn-sm">←</Link>
        <span className="font-semibold">{new Date(`${period}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</span>
        <Link href={link({ period: shiftMonth(period, 1), employee: employeeId })} className="btn-ghost btn-sm">→</Link>
        {employeeId ? <Link href={link({})} className="btn-ghost btn-sm">Everyone</Link> : null}
        <span className="ml-auto flex flex-wrap gap-1 text-xs">
          {(['P', 'L', 'O', 'S', 'V', 'H', 'A'] as CellCode[]).map((c) => (
            <span key={c} className={`rounded px-1.5 py-0.5 ${CELL[c]}`}>{c} {({ P: 'present', L: 'late', O: 'no check-out', S: 'sick', V: 'leave', H: 'holiday', A: 'absent' } as Record<string, string>)[c]}</span>
          ))}
        </span>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 bg-white px-2 py-2 text-left">Staff</th>
              {grid.dates.map((d) => (
                <th key={d} className={`px-0.5 py-1 text-center font-normal ${[0].includes(weekdayOf(d)) ? 'text-ink-soft' : ''}`}>
                  {Number(d.slice(8))}<span className="block text-[9px] text-ink-soft">{'SMTWTFS'[weekdayOf(d)]}</span>
                </th>
              ))}
              <th className="px-2">Present</th><th className="px-2">Late</th><th className="px-2">Absent</th>
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((r) => (
              <tr key={r.employee.id} className="border-t border-line">
                <td className="sticky left-0 whitespace-nowrap bg-white px-2 py-1">
                  <Link href={link({ employee: r.employee.id })} className="text-teal hover:underline">{r.employee.preferred_name ?? r.employee.full_name}</Link>
                </td>
                {r.cells.map((c) => (
                  <td key={c.date} className="px-0.5 py-1 text-center">
                    <Link href={link({ employee: r.employee.id, date: c.date })} className={`block rounded px-0.5 ${CELL[c.code]}`} title={c.record?.note ?? undefined}>
                      {c.code || '·'}
                    </Link>
                  </td>
                ))}
                <td className="px-2 text-center">{r.totals.present}</td>
                <td className={`px-2 text-center ${r.totals.late ? 'text-amber-800' : ''}`}>{r.totals.late}</td>
                <td className={`px-2 text-center ${r.totals.absent ? 'font-bold text-red-700' : ''}`}>{r.totals.absent}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-ink-soft">Click any day to correct it, or mark leave, sick days and public holidays. Clinic closed days (Appointments → Settings) aren’t counted as work days.</p>
      {grid.rows.some((r) => r.cells.some((c) => c.record?.note && !c.record.edited_by_name)) ? <Pill tone="amber">Some days have notes from staff: hover or click to read</Pill> : null}
    </div>
  );
}
