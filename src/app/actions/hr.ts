'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/actions/auth';
import { can } from '@/lib/auth';
import { query, sql } from '@/lib/db';
import { fileFrom, saveUpload } from '@/lib/files';
import { dateStr, errorMessage, num, str } from '@/lib/form';
import { parseAmount } from '@/lib/format';
import { getEmployee, getEmployeeByUser } from '@/lib/hr';
import { readSection, SECTIONS_BY_KEY } from '@/lib/hr-fields';
import { DOCUMENT_KINDS } from '@/lib/hr-shared';
import { audit, requirePermission, requireStaff } from '@/lib/session';
import { createUser } from '@/lib/users';

const cardPath = (id: number) => `/dashboard/hr/staff/${id}`;

function revalidateEmployee(id: number) {
  revalidatePath(cardPath(id));
  revalidatePath('/dashboard/hr');
  revalidatePath('/dashboard/hr/staff');
  revalidatePath('/dashboard/me');
}

export async function createEmployee(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('hr');
  const name = str(fd, 'full_name');
  if (!name) return { error: 'Enter the staff member’s full name.' };
  const email = str(fd, 'personal_email');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'That email address doesn’t look right.' };
  const userId = num(fd, 'user_id');
  if (userId) {
    const taken = await sql`SELECT 1 FROM employees WHERE user_id = ${userId}`;
    if (taken.length) return { error: 'That login already has a staff card.' };
  }
  const [row] = await sql<{ id: number }>`
    INSERT INTO employees (full_name, job_title, department, employment_type, start_date, nationality, personal_email, phone, user_id)
    VALUES (${name}, ${str(fd, 'job_title')}, ${str(fd, 'department')}, ${str(fd, 'employment_type') ?? 'permanent'}, ${dateStr(fd, 'start_date')},
      ${str(fd, 'nationality') ?? 'Indonesian'}, ${email?.toLowerCase() ?? null}, ${str(fd, 'phone')}, ${userId})
    RETURNING id`;
  await audit(user.id, 'create', 'employee', row.id);
  revalidatePath('/dashboard/hr/staff');
  redirect(cardPath(row.id));
}

/**
 * Saves one section of a staff card. HR can edit everything (payroll-only sections need the
 * payroll permission); staff can edit the sections marked as self-service on their own card.
 * The change log records which fields changed, not their values.
 */
export async function saveEmployeeSection(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireStaff();
  const id = num(fd, 'employee_id');
  const section = SECTIONS_BY_KEY.get(str(fd, 'section') ?? '');
  const employee = id ? await getEmployee(id) : null;
  if (!employee || !section) return { error: 'Staff card not found.' };
  const isSelf = employee.user_id === user.id;
  const hr = can(user.role, 'hr');
  if (section.payroll ? !can(user.role, 'payroll') : !(hr || (isSelf && section.self))) {
    return { error: 'You can’t change this part of the staff card.' };
  }
  const read = readSection(section, (n) => str(fd, n), (n) => fd.has(n), (n) => fd.getAll(n).map(String));
  if ('error' in read) return { error: read.error };
  const changed = Object.keys(read.values).filter((k) => {
    const before = (employee as unknown as Record<string, unknown>)[k];
    const after = read.values[k];
    return JSON.stringify(before ?? null) !== JSON.stringify(after ?? null) && String(before ?? '') !== String(after ?? '');
  });
  if (!changed.length) return { ok: 'No changes.' };
  const cols = changed.map((k, i) => `${k} = $${i + 2}`).join(', ');
  const selfStamp = isSelf && !hr ? ', self_updated_at = now()' : '';
  await query(`UPDATE employees SET ${cols}, updated_at = now()${selfStamp} WHERE id = $1`, [employee.id, ...changed.map((k) => read.values[k])]);
  await sql`INSERT INTO employee_changes (employee_id, user_id, by_self, fields) VALUES (${employee.id}, ${user.id}, ${isSelf}, ${changed})`;
  await audit(user.id, isSelf ? 'update_own_hr' : 'update_hr', 'employee', employee.id, `${section.key}: ${changed.join(', ')}`);
  revalidateEmployee(employee.id);
  return { ok: 'Saved.' };
}

/** Connects a staff card to an existing staff login, or creates one. */
export async function linkEmployeeLogin(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('hr');
  const employee = await getEmployee(num(fd, 'employee_id') ?? 0);
  if (!employee) return { error: 'Staff card not found.' };
  if (employee.user_id) return { error: 'This staff card already has a login.' };
  const existing = num(fd, 'user_id');
  if (existing) {
    const [u] = await sql<{ role: string }>`SELECT role FROM users WHERE id = ${existing}`;
    if (!u || u.role === 'patient') return { error: 'Choose a staff login.' };
    if ((await sql`SELECT 1 FROM employees WHERE user_id = ${existing}`).length) return { error: 'That login already has a staff card.' };
    await sql`UPDATE employees SET user_id = ${existing}, updated_at = now() WHERE id = ${employee.id}`;
    await audit(user.id, 'link_login', 'employee', employee.id);
    revalidateEmployee(employee.id);
    return { ok: 'Linked. They can now see My HR and check in.' };
  }
  if (!can(user.role, 'manageStaffAccounts')) return { error: 'Ask an admin to create the login.' };
  const email = str(fd, 'email');
  if (!email) return { error: 'Enter the work email they’ll sign in with.' };
  try {
    const created = await createUser({ email, name: employee.full_name, role: 'staff' });
    await sql`UPDATE employees SET user_id = ${created.id}, updated_at = now() WHERE id = ${employee.id}`;
    await audit(user.id, 'create_login', 'employee', employee.id);
    revalidateEmployee(employee.id);
    revalidatePath('/dashboard/staff');
    return { ok: `Login created. Temporary password: ${created.tempPassword} — share it privately; it won’t be shown again.` };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function addPayItem(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const id = num(fd, 'employee_id');
  const label = str(fd, 'label');
  const amount = parseAmount(str(fd, 'amount') ?? '');
  const kind = str(fd, 'kind') === 'deduction' ? 'deduction' : 'earning';
  if (!id || !label) return { error: 'Describe the item, e.g. Transport allowance.' };
  if (!(amount > 0)) return { error: 'Enter the monthly amount.' };
  await sql`INSERT INTO employee_pay_items (employee_id, kind, label, amount, taxable, fixed)
    VALUES (${id}, ${kind}, ${label}, ${amount}, ${kind === 'earning' && str(fd, 'taxable') === 'on'}, ${kind === 'earning' && str(fd, 'fixed') === 'on'})`;
  await audit(user.id, 'add_pay_item', 'employee', id, label);
  revalidateEmployee(id);
  return { ok: 'Added. It will appear on every payslip from the next payroll run.' };
}

export async function deletePayItem(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const [row] = await sql<{ employee_id: number }>`DELETE FROM employee_pay_items WHERE id = ${num(fd, 'item_id') ?? 0} RETURNING employee_id`;
  if (!row) return { error: 'Item not found.' };
  await audit(user.id, 'delete_pay_item', 'employee', row.employee_id);
  revalidateEmployee(row.employee_id);
  return { ok: 'Removed.' };
}

/** HR or the staff member themselves can upload documents to a staff card. */
export async function uploadEmployeeDocument(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireStaff();
  const employee = await getEmployee(num(fd, 'employee_id') ?? 0);
  if (!employee) return { error: 'Staff card not found.' };
  const isSelf = employee.user_id === user.id;
  if (!can(user.role, 'hr') && !isSelf) return { error: 'You can only add documents to your own card.' };
  const kind = str(fd, 'kind') ?? '';
  if (!(kind in DOCUMENT_KINDS)) return { error: 'Choose what kind of document it is.' };
  const file = fileFrom(fd, 'file');
  if (!file) return { error: 'Choose the file.' };
  try {
    const stored = await saveUpload(file, { folder: 'hr', uploadedBy: user.id, hrOnly: true, employeeId: employee.id });
    await sql`INSERT INTO employee_documents (employee_id, kind, label, file_id, expiry_date, uploaded_by)
      VALUES (${employee.id}, ${kind}, ${str(fd, 'label')}, ${stored.id}, ${dateStr(fd, 'expiry_date')}, ${user.id})`;
    if (isSelf) await sql`UPDATE employees SET self_updated_at = now() WHERE id = ${employee.id}`;
    await sql`INSERT INTO employee_changes (employee_id, user_id, by_self, fields) VALUES (${employee.id}, ${user.id}, ${isSelf}, ${[`document: ${kind}`]})`;
    await audit(user.id, 'upload_hr_document', 'employee', employee.id, kind);
  } catch (err) {
    return { error: errorMessage(err) };
  }
  revalidateEmployee(employee.id);
  return { ok: 'Document saved.' };
}

export async function deleteEmployeeDocument(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('hr');
  const [row] = await sql<{ employee_id: number }>`DELETE FROM employee_documents WHERE id = ${num(fd, 'document_id') ?? 0} RETURNING employee_id`;
  if (!row) return { error: 'Document not found.' };
  await audit(user.id, 'delete_hr_document', 'employee', row.employee_id);
  revalidateEmployee(row.employee_id);
  return { ok: 'Removed from the staff card.' };
}

export async function saveHrSettings(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('payroll');
  const n = (name: string, fallback: number) => {
    const v = Number((str(fd, name) ?? '').replace(',', '.'));
    return Number.isFinite(v) && v >= 0 ? v : fallback;
  };
  const email = str(fd, 'hr_notify_email');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'The HR email doesn’t look right.' };
  await sql`UPDATE hr_settings SET company_npwp = ${str(fd, 'company_npwp')}, hr_notify_email = ${email},
    late_grace_minutes = ${Math.round(n('late_grace_minutes', 10))}, attendance_radius_m = ${Math.round(n('attendance_radius_m', 300))},
    bpjs_kes_employer_pct = ${n('bpjs_kes_employer_pct', 4)}, bpjs_kes_employee_pct = ${n('bpjs_kes_employee_pct', 1)},
    bpjs_kes_wage_cap = ${Math.round(n('bpjs_kes_wage_cap', 12000000))}, jht_employer_pct = ${n('jht_employer_pct', 3.7)},
    jht_employee_pct = ${n('jht_employee_pct', 2)}, jkk_employer_pct = ${n('jkk_employer_pct', 0.24)}, jkm_employer_pct = ${n('jkm_employer_pct', 0.3)},
    jp_employer_pct = ${n('jp_employer_pct', 2)}, jp_employee_pct = ${n('jp_employee_pct', 1)}, jp_wage_cap = ${Math.round(n('jp_wage_cap', 10547400))},
    payslip_note = ${str(fd, 'payslip_note')} WHERE id = 1`;
  await audit(user.id, 'update', 'hr_settings', 1);
  revalidatePath('/dashboard/hr/settings');
  return { ok: 'HR settings saved. New rates apply to payslips generated from now on.' };
}

/** For staff without a card yet: lets My HR show them what to ask for. */
export async function myEmployeeId(): Promise<number | null> {
  const user = await requireStaff();
  return (await getEmployeeByUser(user.id))?.id ?? null;
}
