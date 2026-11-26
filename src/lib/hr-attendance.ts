import 'server-only';
import { todayISO } from '@/lib/format';
import { closedDates, getAttendanceRange, getHrSettings, listEmployees, type AttendanceRow, type Employee } from '@/lib/hr';
import { clinicTime, monthDates, scheduledDays, summariseAttendance, weekdayOf } from '@/lib/hr-shared';

export type CellCode = 'P' | 'L' | 'S' | 'V' | 'H' | 'A' | 'O' | '-' | '';

export interface MonthGrid {
  period: string;
  dates: string[];
  rows: { employee: Employee; cells: { date: string; code: CellCode; record?: AttendanceRow }[]; totals: ReturnType<typeof summariseAttendance> }[];
}

/**
 * P present, L late, O checked in but never checked out, S sick, V leave (vacation), H holiday,
 * A absent (a past work day with no check-in), - not a work day, blank still to come.
 */
export async function monthGrid(period: string, employeeId?: number): Promise<MonthGrid> {
  const dates = monthDates(period);
  const [employees, records, closed] = await Promise.all([listEmployees('current'), getAttendanceRange(dates[0], dates.at(-1)!), closedDates(dates[0], dates.at(-1)!)]);
  const today = todayISO();
  const list = employeeId ? employees.filter((e) => e.id === employeeId) : employees;
  return {
    period,
    dates,
    rows: list.map((e) => {
      const mine = records.filter((r) => r.employee_id === e.id);
      const byDate = new Map(mine.map((r) => [r.work_date, r]));
      const scheduled = scheduledDays(period, e.work_days, { start: e.start_date, end: e.end_date, closed });
      const cells = dates.map((d) => {
        const r = byDate.get(d);
        let code: CellCode = '';
        if (r?.status === 'present' && r.check_in_at) code = !r.check_out_at && d < today ? 'O' : r.late_minutes > 0 ? 'L' : 'P';
        else if (r?.status === 'sick') code = 'S';
        else if (r?.status === 'leave') code = 'V';
        else if (r?.status === 'holiday') code = 'H';
        // A past work day with no check-in (or one HR marked absent); today stays blank until the day is over.
        else if (scheduled.includes(d)) code = d < today || r?.status === 'absent' ? 'A' : '';
        else code = '-';
        return { date: d, code, record: r };
      });
      return { employee: e, cells, totals: summariseAttendance(scheduled, mine, today) };
    }),
  };
}

/** Today's board: who is in, late, away from the clinic, or not checked in yet. */
export async function todayBoard() {
  const today = todayISO();
  const [employees, records, settings] = await Promise.all([listEmployees('current'), getAttendanceRange(today, today), getHrSettings()]);
  const dow = weekdayOf(today);
  return employees
    .filter((e) => e.status === 'active' && e.work_days.includes(dow))
    .map((e) => {
      const r = records.find((x) => x.employee_id === e.id);
      return {
        employee: e,
        record: r,
        checkedIn: r?.check_in_at ? clinicTime(r.check_in_at) : null,
        checkedOut: r?.check_out_at ? clinicTime(r.check_out_at) : null,
        away: r?.check_in_distance_m != null && r.check_in_distance_m > settings.attendance_radius_m,
      };
    });
}
