import 'server-only';
import { sql, transaction } from '@/lib/db';
import { todayISO } from '@/lib/format';
import { closedDates, getAttendanceRange, getEmployee, getHrSettings, getPayItems, type Employee } from '@/lib/hr';
import { computePayslip, monthDates, scheduledDays, summariseAttendance, type PayLine } from '@/lib/hr-shared';

/** Who is paid for a month: started by its end and not finished before its start. */
export function employedDuring(e: Pick<Employee, 'start_date' | 'end_date' | 'status'>, period: string): boolean {
  const dates = monthDates(period);
  if (e.start_date && e.start_date > dates.at(-1)!) return false;
  if (e.end_date && e.end_date < dates[0]) return false;
  return e.status !== 'terminated' || !!e.end_date;
}

async function attendanceSummary(e: Employee, period: string) {
  const dates = monthDates(period);
  const [records, closed] = await Promise.all([getAttendanceRange(dates[0], dates.at(-1)!), closedDates(dates[0], dates.at(-1)!)]);
  const scheduled = scheduledDays(period, e.work_days, { start: e.start_date, end: e.end_date, closed });
  // For a month still in progress, days not yet worked aren't counted as absent.
  return summariseAttendance(scheduled, records.filter((r) => r.employee_id === e.id), todayISO());
}

/** Builds (or rebuilds) a payslip from the staff card: basic salary, recurring items, attendance. */
export async function buildPayslip(runId: number, period: string, employeeId: number): Promise<number> {
  const e = await getEmployee(employeeId);
  if (!e) throw new Error('Staff card not found.');
  const [items, att] = await Promise.all([getPayItems(e.id), attendanceSummary(e, period)]);
  const payslipId = await transaction(async (q) => {
    const [p] = await q<{ id: number }>`
      INSERT INTO payslips (run_id, employee_id, employee_name, employee_number, job_title, nik, npwp, ptkp_status, bank_name, bank_account_name,
        bank_account_number, days_scheduled, days_present, days_leave, days_absent, late_count, pph21_ter_rate)
      VALUES (${runId}, ${e.id}, ${e.full_name}, ${e.employee_number}, ${e.job_title}, ${e.nik}, ${e.npwp}, ${e.ptkp_status}, ${e.bank_name},
        ${e.bank_account_name}, ${e.bank_account_number}, ${att.scheduled}, ${att.present}, ${att.leave}, ${att.absent}, ${att.late}, ${e.pph21_ter_rate})
      ON CONFLICT (run_id, employee_id) DO UPDATE SET employee_name = EXCLUDED.employee_name, job_title = EXCLUDED.job_title, nik = EXCLUDED.nik,
        npwp = EXCLUDED.npwp, ptkp_status = EXCLUDED.ptkp_status, bank_name = EXCLUDED.bank_name, bank_account_name = EXCLUDED.bank_account_name,
        bank_account_number = EXCLUDED.bank_account_number, days_scheduled = EXCLUDED.days_scheduled, days_present = EXCLUDED.days_present,
        days_leave = EXCLUDED.days_leave, days_absent = EXCLUDED.days_absent, late_count = EXCLUDED.late_count,
        pph21_ter_rate = EXCLUDED.pph21_ter_rate, pph21_override = NULL
      RETURNING id`;
    await q`DELETE FROM payslip_lines WHERE payslip_id = ${p.id}`;
    let order = 0;
    if (e.base_salary > 0) {
      await q`INSERT INTO payslip_lines (payslip_id, kind, label, amount, taxable, bpjs_base, sort_order) VALUES (${p.id}, 'earning', 'Basic salary', ${e.base_salary}, true, true, ${order++})`;
    }
    for (const i of items) {
      await q`INSERT INTO payslip_lines (payslip_id, kind, label, amount, taxable, bpjs_base, sort_order)
        VALUES (${p.id}, ${i.kind}, ${i.label}, ${i.amount}, ${i.kind === 'earning' && i.taxable}, ${i.kind === 'earning' && i.fixed}, ${order++})`;
    }
    return p.id;
  });
  await recalcPayslip(payslipId);
  return payslipId;
}

/** Recomputes BPJS, PPh 21 and totals from the payslip's earning and deduction lines. */
export async function recalcPayslip(payslipId: number): Promise<void> {
  const [p] = await sql<{ employee_id: number; pph21_ter_rate: number; pph21_override: number | null }>`
    SELECT employee_id, pph21_ter_rate, pph21_override FROM payslips WHERE id = ${payslipId}`;
  if (!p) return;
  const [e] = await sql<{ bpjs_kesehatan: boolean; bpjs_jht: boolean; bpjs_jkk_jkm: boolean; bpjs_jp: boolean }>`
    SELECT bpjs_kesehatan, bpjs_jht, bpjs_jkk_jkm, bpjs_jp FROM employees WHERE id = ${p.employee_id}`;
  const lines = await sql<PayLine>`SELECT kind, label, amount::float AS amount, taxable, bpjs_base FROM payslip_lines
    WHERE payslip_id = ${payslipId} AND kind IN ('earning', 'deduction')`;
  const rates = await getHrSettings();
  const t = computePayslip(lines, e, rates, Number(p.pph21_ter_rate), p.pph21_override);
  await sql`DELETE FROM payslip_lines WHERE payslip_id = ${payslipId} AND kind IN ('bpjs_employee', 'bpjs_employer', 'tax')`;
  let order = 100;
  for (const b of t.employeeBpjs) {
    await sql`INSERT INTO payslip_lines (payslip_id, kind, label, amount, auto, sort_order) VALUES (${payslipId}, 'bpjs_employee', ${b.label}, ${b.amount}, true, ${order++})`;
  }
  if (t.pph21 > 0 || p.pph21_override != null) {
    await sql`INSERT INTO payslip_lines (payslip_id, kind, label, amount, auto, sort_order)
      VALUES (${payslipId}, 'tax', ${p.pph21_override != null ? 'PPh 21' : `PPh 21 (TER ${Number(p.pph21_ter_rate)}%)`}, ${t.pph21}, true, ${order++})`;
  }
  for (const b of t.employerBpjs) {
    await sql`INSERT INTO payslip_lines (payslip_id, kind, label, amount, auto, sort_order) VALUES (${payslipId}, 'bpjs_employer', ${b.label}, ${b.amount}, true, ${order++})`;
  }
  await sql`UPDATE payslips SET gross = ${t.gross}, taxable_gross = ${t.taxableGross}, pph21 = ${t.pph21},
    employee_bpjs = ${t.employeeBpjs.reduce((s, b) => s + b.amount, 0)}, employer_bpjs = ${t.employerBpjs.reduce((s, b) => s + b.amount, 0)},
    deductions = ${t.deductions}, net = ${t.net} WHERE id = ${payslipId}`;
}
