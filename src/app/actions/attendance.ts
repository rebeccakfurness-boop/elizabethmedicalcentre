'use server';

import { revalidatePath } from 'next/cache';
import type { FormState } from '@/app/actions/auth';
import { getClinicSettings } from '@/lib/billing';
import { sql } from '@/lib/db';
import { dateStr, num, str } from '@/lib/form';
import { todayISO } from '@/lib/format';
import { getEmployee, getEmployeeByUser, getHrSettings } from '@/lib/hr';
import { distanceMeters, lateMinutes, type AttendanceStatus } from '@/lib/hr-shared';
import { parseMapLocation } from '@/lib/maps';
import { audit, requirePermission, requireStaff } from '@/lib/session';

const STATUSES: AttendanceStatus[] = ['present', 'leave', 'sick', 'holiday', 'absent'];

function revalidate() {
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/me');
  revalidatePath('/dashboard/hr');
  revalidatePath('/dashboard/hr/attendance');
}

/** Metres from the clinic's map pin, when the browser shared a location and the pin is coordinates. */
async function distanceFromClinic(lat: unknown, lng: unknown): Promise<number | null> {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const pin = parseMapLocation((await getClinicSettings()).map_location);
  if (!pin.isCoordinates) return null;
  const [plat, plng] = pin.query.split(',').map(Number);
  return distanceMeters(lat, lng, plat, plng);
}

/** Called from the check-in button. Location is optional: if the browser shares it, the distance to the clinic is saved. */
export async function checkIn(lat?: number | null, lng?: number | null): Promise<{ error?: string; ok?: string }> {
  const user = await requireStaff();
  const employee = await getEmployeeByUser(user.id);
  if (!employee) return { error: 'You don’t have a staff card yet. Ask HR to set one up.' };
  if (employee.status === 'terminated') return { error: 'Your staff card is closed.' };
  const today = todayISO();
  const [existing] = await sql<{ check_in_at: Date | null }>`SELECT check_in_at FROM attendance WHERE employee_id = ${employee.id} AND work_date = ${today}`;
  if (existing?.check_in_at) return { error: 'You’ve already checked in today.' };
  const settings = await getHrSettings();
  const now = new Date();
  const late = lateMinutes(now, employee.shift_start, settings.late_grace_minutes);
  const distance = await distanceFromClinic(lat, lng);
  await sql`INSERT INTO attendance (employee_id, work_date, status, check_in_at, late_minutes, check_in_distance_m)
    VALUES (${employee.id}, ${today}, 'present', ${now}, ${late}, ${distance})
    ON CONFLICT (employee_id, work_date) DO UPDATE SET status = 'present', check_in_at = EXCLUDED.check_in_at,
      late_minutes = EXCLUDED.late_minutes, check_in_distance_m = EXCLUDED.check_in_distance_m`;
  await audit(user.id, 'check_in', 'employee', employee.id, distance != null ? `${distance} m` : 'no location');
  revalidate();
  const away = distance != null && distance > settings.attendance_radius_m;
  return { ok: `Checked in${late ? `, ${late} minutes after your start time` : ''}.${away ? ` You look to be ${distance} m from the clinic; HR will see this.` : ''}` };
}

export async function checkOut(lat?: number | null, lng?: number | null): Promise<{ error?: string; ok?: string }> {
  const user = await requireStaff();
  const employee = await getEmployeeByUser(user.id);
  if (!employee) return { error: 'You don’t have a staff card yet.' };
  const today = todayISO();
  const [row] = await sql<{ check_in_at: Date | null; check_out_at: Date | null }>`
    SELECT check_in_at, check_out_at FROM attendance WHERE employee_id = ${employee.id} AND work_date = ${today}`;
  if (!row?.check_in_at) return { error: 'Check in first.' };
  if (row.check_out_at) return { error: 'You’ve already checked out today.' };
  const distance = await distanceFromClinic(lat, lng);
  await sql`UPDATE attendance SET check_out_at = now(), check_out_distance_m = ${distance} WHERE employee_id = ${employee.id} AND work_date = ${today}`;
  await audit(user.id, 'check_out', 'employee', employee.id);
  revalidate();
  return { ok: 'Checked out. See you next time.' };
}

/** Staff can leave a note on their own day (e.g. "forgot to check out, left 17:30"). */
export async function addAttendanceNote(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireStaff();
  const employee = await getEmployeeByUser(user.id);
  const date = dateStr(fd, 'work_date');
  const note = str(fd, 'note');
  if (!employee || !date || !note) return { error: 'Write the note.' };
  await sql`INSERT INTO attendance (employee_id, work_date, status, note) VALUES (${employee.id}, ${date}, 'absent', ${note})
    ON CONFLICT (employee_id, work_date) DO UPDATE SET note = EXCLUDED.note`;
  revalidate();
  return { ok: 'Note sent to HR.' };
}

const clinicInstant = (date: string, time: string) => new Date(`${date}T${time}:00+08:00`);

/** HR correction: set times or mark leave / sick / holiday / absent for any day. */
export async function saveAttendance(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('hr');
  const employee = await getEmployee(num(fd, 'employee_id') ?? 0);
  const date = dateStr(fd, 'work_date');
  const status = str(fd, 'status') as AttendanceStatus;
  if (!employee || !date) return { error: 'Choose the staff member and date.' };
  if (!STATUSES.includes(status)) return { error: 'Choose a status.' };
  if (str(fd, 'clear') === 'on') {
    await sql`DELETE FROM attendance WHERE employee_id = ${employee.id} AND work_date = ${date}`;
    await audit(user.id, 'attendance_cleared', 'employee', employee.id, date);
    revalidate();
    return { ok: 'Cleared.' };
  }
  const inTime = str(fd, 'check_in');
  const outTime = str(fd, 'check_out');
  if ((inTime && !/^\d{2}:\d{2}$/.test(inTime)) || (outTime && !/^\d{2}:\d{2}$/.test(outTime))) return { error: 'Use times like 08:05.' };
  if (status === 'present' && !inTime) return { error: 'Enter the check-in time for a present day.' };
  if (inTime && outTime && outTime <= inTime) return { error: 'Check-out must be after check-in.' };
  const checkInAt = status === 'present' && inTime ? clinicInstant(date, inTime) : null;
  const checkOutAt = status === 'present' && outTime ? clinicInstant(date, outTime) : null;
  const settings = await getHrSettings();
  const late = checkInAt ? lateMinutes(checkInAt, employee.shift_start, settings.late_grace_minutes) : 0;
  await sql`INSERT INTO attendance (employee_id, work_date, status, check_in_at, check_out_at, late_minutes, note, edited_by, edited_at)
    VALUES (${employee.id}, ${date}, ${status}, ${checkInAt}, ${checkOutAt}, ${late}, ${str(fd, 'note')}, ${user.id}, now())
    ON CONFLICT (employee_id, work_date) DO UPDATE SET status = EXCLUDED.status, check_in_at = EXCLUDED.check_in_at,
      check_out_at = EXCLUDED.check_out_at, late_minutes = EXCLUDED.late_minutes, note = COALESCE(EXCLUDED.note, attendance.note),
      edited_by = EXCLUDED.edited_by, edited_at = now()`;
  await audit(user.id, 'attendance_edit', 'employee', employee.id, `${date} ${status}`);
  revalidate();
  return { ok: 'Saved.' };
}

