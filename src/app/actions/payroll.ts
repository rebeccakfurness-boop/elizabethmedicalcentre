'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/actions/auth';
import { sql } from '@/lib/db';
import { sendPayslipEmail } from '@/lib/email';
import { dateStr, errorMessage, num, str } from '@/lib/form';
import { parseAmount } from '@/lib/format';
import { getPayslip, getRun, getRunPayslips, listEmployees } from '@/lib/hr';
import { buildPayslip, employedDuring, recalcPayslip } from '@/lib/payroll';
import { audit, requirePermission } from '@/lib/session';

const runPath = (id: number) => `/dashboard/hr/payroll/${id}`;

function revalidateRun(id: number) {
  revalidatePath(runPath(id));
  revalidatePath('/dashboard/hr/payroll');
  revalidatePath('/dashboard/me');
}

/** Starts a month's payroll: one draft payslip per person employed that month. */
export async function createPayrollRun(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const period = str(fd, 'period');
  if (!period || !/^\d{4}-\d{2}$/.test(period)) return { error: 'Choose the month.' };
  if ((await sql`SELECT 1 FROM payroll_runs WHERE period = ${period}`).length) return { error: 'There is already a payroll for that month.' };
  const employees = (await listEmployees('all')).filter((e) => employedDuring(e, period));
  if (!employees.length) return { error: 'Nobody on a staff card was employed that month.' };
  const [run] = await sql<{ id: number }>`INSERT INTO payroll_runs (period, pay_date, notes, created_by)
    VALUES (${period}, ${dateStr(fd, 'pay_date')}, ${str(fd, 'notes')}, ${user.id}) RETURNING id`;
  try {
    for (const e of employees) await buildPayslip(run.id, period, e.id);
  } catch (err) {
    return { error: errorMessage(err) };
  }
  await audit(user.id, 'create', 'payroll_run', run.id, `${period}: ${employees.length} payslips`);
  revalidatePath('/dashboard/hr/payroll');
  redirect(runPath(run.id));
}

async function draftPayslip(fd: FormData) {
  const p = await getPayslip(num(fd, 'payslip_id') ?? 0);
  if (!p) return { error: 'Payslip not found.' } as const;
  if (p.run_status !== 'draft') return { error: 'This payroll is finalised. Reopen it to make changes.' } as const;
  return { p } as const;
}

export async function addPayslipLine(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const r = await draftPayslip(fd);
  if ('error' in r) return { error: r.error };
  const label = str(fd, 'label');
  const amount = parseAmount(str(fd, 'amount') ?? '');
  const kind = str(fd, 'kind') === 'deduction' ? 'deduction' : 'earning';
  if (!label) return { error: 'Describe it, e.g. Overtime 6 hours or THR.' };
  if (!(amount > 0)) return { error: 'Enter the amount.' };
  await sql`INSERT INTO payslip_lines (payslip_id, kind, label, amount, taxable, bpjs_base, sort_order)
    VALUES (${r.p.id}, ${kind}, ${label}, ${amount}, ${kind === 'earning' && str(fd, 'taxable') === 'on'}, false, 50)`;
  await recalcPayslip(r.p.id);
  await audit(user.id, 'payslip_line', 'payslip', r.p.id, label);
  revalidateRun(r.p.run_id);
  return { ok: 'Added.' };
}

export async function removePayslipLine(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const r = await draftPayslip(fd);
  if ('error' in r) return { error: r.error };
  await sql`DELETE FROM payslip_lines WHERE id = ${num(fd, 'line_id') ?? 0} AND payslip_id = ${r.p.id} AND NOT auto`;
  await recalcPayslip(r.p.id);
  await audit(user.id, 'payslip_line_removed', 'payslip', r.p.id);
  revalidateRun(r.p.run_id);
  return { ok: 'Removed.' };
}

export async function setPayslipTax(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const r = await draftPayslip(fd);
  if ('error' in r) return { error: r.error };
  const rate = Number((str(fd, 'ter_rate') ?? '0').replace(',', '.'));
  if (!Number.isFinite(rate) || rate < 0 || rate > 35) return { error: 'The TER rate must be between 0 and 35%.' };
  const overrideRaw = str(fd, 'override');
  const override = overrideRaw ? parseAmount(overrideRaw) : null;
  await sql`UPDATE payslips SET pph21_ter_rate = ${rate}, pph21_override = ${override} WHERE id = ${r.p.id}`;
  await recalcPayslip(r.p.id);
  await audit(user.id, 'payslip_tax', 'payslip', r.p.id, `${rate}%${override != null ? ` override ${override}` : ''}`);
  revalidateRun(r.p.run_id);
  return { ok: 'PPh 21 updated.' };
}

/** Rebuilds one payslip from the staff card (after changing salary or allowances); manual lines are lost. */
export async function rebuildPayslip(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const r = await draftPayslip(fd);
  if ('error' in r) return { error: r.error };
  await buildPayslip(r.p.run_id, r.p.period, r.p.employee_id);
  await audit(user.id, 'payslip_rebuilt', 'payslip', r.p.id);
  revalidateRun(r.p.run_id);
  return { ok: 'Rebuilt from the staff card.' };
}

export async function removePayslip(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const r = await draftPayslip(fd);
  if ('error' in r) return { error: r.error };
  await sql`DELETE FROM payslips WHERE id = ${r.p.id}`;
  await audit(user.id, 'payslip_removed', 'payroll_run', r.p.run_id, r.p.employee_name);
  revalidateRun(r.p.run_id);
  return { ok: 'Removed from this payroll.' };
}

export async function addEmployeeToRun(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const run = await getRun(num(fd, 'run_id') ?? 0);
  const employeeId = num(fd, 'employee_id');
  if (!run || run.status !== 'draft' || !employeeId) return { error: 'Choose a staff member.' };
  await buildPayslip(run.id, run.period, employeeId);
  await audit(user.id, 'payslip_added', 'payroll_run', run.id);
  revalidateRun(run.id);
  return { ok: 'Added.' };
}

export async function setRunStatus(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const run = await getRun(num(fd, 'run_id') ?? 0);
  const to = str(fd, 'to');
  if (!run) return { error: 'Payroll not found.' };
  if (to === 'finalised' && run.status === 'draft') {
    const missing = (await getRunPayslips(run.id)).filter((p) => !p.bank_account_number).map((p) => p.employee_name);
    await sql`UPDATE payroll_runs SET status = 'finalised', finalised_at = now(), pay_date = COALESCE(${dateStr(fd, 'pay_date')}, pay_date) WHERE id = ${run.id}`;
    await audit(user.id, 'finalise', 'payroll_run', run.id);
    revalidateRun(run.id);
    return { ok: `Finalised. Staff can now see their payslips.${missing.length ? ` No bank account for: ${missing.join(', ')}.` : ''}` };
  }
  if (to === 'paid' && run.status === 'finalised') {
    await sql`UPDATE payroll_runs SET status = 'paid', paid_at = now(), pay_date = COALESCE(pay_date, CURRENT_DATE) WHERE id = ${run.id}`;
    await audit(user.id, 'paid', 'payroll_run', run.id);
    revalidateRun(run.id);
    return { ok: 'Marked as paid.' };
  }
  if (to === 'draft' && run.status === 'finalised') {
    await sql`UPDATE payroll_runs SET status = 'draft', finalised_at = NULL WHERE id = ${run.id}`;
    await audit(user.id, 'reopen', 'payroll_run', run.id);
    revalidateRun(run.id);
    return { ok: 'Reopened for changes. Staff can’t see these payslips until it’s finalised again.' };
  }
  return { error: 'That change isn’t possible.' };
}

export async function deletePayrollRun(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const run = await getRun(num(fd, 'run_id') ?? 0);
  if (!run || run.status !== 'draft') return { error: 'Only a draft payroll can be deleted.' };
  await sql`DELETE FROM payroll_runs WHERE id = ${run.id}`;
  await audit(user.id, 'delete', 'payroll_run', run.id, run.period);
  revalidatePath('/dashboard/hr/payroll');
  redirect('/dashboard/hr/payroll');
}

export async function emailPayslip(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const id = num(fd, 'payslip_id') ?? 0;
  try {
    const to = await sendPayslipEmail(id);
    await audit(user.id, 'email_payslip', 'payslip', id, to);
  } catch (err) {
    return { error: errorMessage(err) };
  }
  const p = await getPayslip(id);
  if (p) revalidateRun(p.run_id);
  return { ok: 'Emailed.' };
}

export async function emailAllPayslips(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const run = await getRun(num(fd, 'run_id') ?? 0);
  if (!run || run.status === 'draft') return { error: 'Finalise the payroll first.' };
  const onlyNew = str(fd, 'only_new') === 'on';
  const payslips = (await getRunPayslips(run.id)).filter((p) => !onlyNew || !p.emailed_at);
  const failed: string[] = [];
  let sent = 0;
  for (const p of payslips) {
    try {
      await sendPayslipEmail(p.id);
      sent++;
    } catch (err) {
      failed.push(`${p.employee_name} (${errorMessage(err)})`);
    }
  }
  await audit(user.id, 'email_payslips', 'payroll_run', run.id, `${sent} sent, ${failed.length} failed`);
  revalidateRun(run.id);
  if (failed.length) return { error: `${sent} sent. Not sent: ${failed.join('; ')}` };
  return { ok: sent ? `${sent} payslips emailed.` : 'Everyone already has theirs.' };
}
