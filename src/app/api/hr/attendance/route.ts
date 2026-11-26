import { NextRequest, NextResponse } from 'next/server';
import { can } from '@/lib/auth';
import { todayISO } from '@/lib/format';
import { monthGrid } from '@/lib/hr-attendance';
import { clinicTime } from '@/lib/hr-shared';
import { audit, getCurrentUser } from '@/lib/session';

const csv = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per staff member per day, for the accountant or payroll. */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, 'hr')) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const period = req.nextUrl.searchParams.get('period') ?? todayISO().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(period)) return NextResponse.json({ error: 'Bad period.' }, { status: 400 });
  const grid = await monthGrid(period);
  const lines = [['Employee no.', 'Name', 'Date', 'Code', 'Status', 'Check-in', 'Check-out', 'Late (min)', 'Distance from clinic (m)', 'Note'].join(',')];
  for (const r of grid.rows) {
    for (const c of r.cells) {
      if (!c.record && (c.code === '-' || c.code === '')) continue;
      lines.push([
        r.employee.employee_number,
        r.employee.full_name,
        c.date,
        c.code,
        c.record?.status ?? 'absent',
        c.record?.check_in_at ? clinicTime(c.record.check_in_at) : '',
        c.record?.check_out_at ? clinicTime(c.record.check_out_at) : '',
        c.record?.late_minutes ?? '',
        c.record?.check_in_distance_m ?? '',
        c.record?.note ?? '',
      ].map(csv).join(','));
    }
  }
  await audit(user.id, 'export_attendance', 'attendance', null, period);
  return new NextResponse(lines.join('\n') + '\n', {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="attendance-${period}.csv"`, 'Cache-Control': 'private, no-store' },
  });
}
