'use server';

import { revalidatePath } from 'next/cache';
import type { FormState } from '@/app/actions/auth';
import { can, CLINICAL_ROLE_LABELS, type ClinicalRole, type Role } from '@/lib/auth';
import { sql } from '@/lib/db';
import { errorMessage, num, str } from '@/lib/form';
import { audit, requirePermission } from '@/lib/session';
import { createUser, resetUserPassword, updateUserIdentity } from '@/lib/users';

const STAFF_ROLE_OPTIONS: Role[] = ['staff', 'admin', 'super_admin'];

/** Admins can manage staff; only super admins can create or change admins and super admins. */
function mayManage(actorRole: Role, targetRole: Role): boolean {
  if (targetRole === 'staff') return can(actorRole, 'manageStaffAccounts');
  return can(actorRole, 'manageAdminAccounts');
}

export async function createStaffAccount(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('manageStaffAccounts');
  const name = str(fd, 'name');
  const email = str(fd, 'email');
  const role = str(fd, 'role') as Role;
  if (!name || !email) return { error: 'Enter a name and email.' };
  if (!STAFF_ROLE_OPTIONS.includes(role)) return { error: 'Choose a role.' };
  if (!mayManage(user.role, role)) return { error: 'Only a super admin can create admin accounts.' };
  try {
    const { id, tempPassword } = await createUser({ email, name, role });
    await audit(user.id, 'create_staff', 'user', id, role);
    const clinicalRole = str(fd, 'clinical_role') as ClinicalRole | null;
    if (clinicalRole && can(user.role, 'manageAdminAccounts') && clinicalRole in CLINICAL_ROLE_LABELS) {
      await sql`UPDATE users SET clinical_role = ${clinicalRole}, registration_number = ${str(fd, 'registration_number')} WHERE id = ${id}`;
      await audit(user.id, 'set_clinical_role', 'user', id, clinicalRole);
    }
    revalidatePath('/dashboard/staff');
    return { ok: `Account created. Temporary password: ${tempPassword} — share it privately; it won’t be shown again.` };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

async function loadTarget(fd: FormData) {
  const id = num(fd, 'user_id');
  if (!id) return null;
  return (await sql<{ id: number; role: Role; is_active: boolean }>`SELECT id, role, is_active FROM users WHERE id = ${id}`)[0] ?? null;
}

export async function resetStaffPassword(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('manageStaffAccounts');
  const target = await loadTarget(fd);
  if (!target || target.role === 'patient') return { error: 'Account not found.' };
  if (!mayManage(user.role, target.role)) return { error: 'You can’t change this account.' };
  const temp = await resetUserPassword(target.id);
  await audit(user.id, 'reset_password', 'user', target.id);
  return { ok: `New temporary password: ${temp} — it won’t be shown again.` };
}

export async function updateStaffAccount(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('manageStaffAccounts');
  const target = await loadTarget(fd);
  const role = str(fd, 'role') as Role;
  if (!target || target.role === 'patient') return { error: 'Account not found.' };
  // Status has its own button now; keep it unless this form sends it.
  const active = fd.has('is_active') ? str(fd, 'is_active') === 'true' : target.is_active;
  if (!STAFF_ROLE_OPTIONS.includes(role)) return { error: 'Choose a role.' };
  if (!mayManage(user.role, target.role) || !mayManage(user.role, role)) return { error: 'You can’t give or change that role.' };
  if (target.id === user.id && (!active || role !== user.role)) return { error: 'You can’t demote or deactivate your own account.' };
  if (target.role === 'super_admin' && (role !== 'super_admin' || !active)) {
    const others = await sql`SELECT 1 FROM users WHERE role = 'super_admin' AND is_active AND id <> ${target.id}`;
    if (!others.length) return { error: 'There must always be at least one active super admin.' };
  }
  await sql`UPDATE users SET role = ${role}, is_active = ${active} WHERE id = ${target.id}`;
  await audit(user.id, 'update_staff', 'user', target.id, `${role} active=${active}`);
  revalidatePath('/dashboard/staff');
  return { ok: 'Saved.' };
}

/** Clinical roles unlock patient notes (and prescribing for doctors), so only super admins can grant them. */
export async function setClinicalRole(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('manageAdminAccounts');
  const target = await loadTarget(fd);
  if (!target || target.role === 'patient') return { error: 'Account not found.' };
  const value = str(fd, 'clinical_role');
  const clinicalRole = value && value in CLINICAL_ROLE_LABELS ? (value as ClinicalRole) : null;
  if (value && !clinicalRole) return { error: 'Choose a clinical role.' };
  await sql`UPDATE users SET clinical_role = ${clinicalRole}, registration_number = ${str(fd, 'registration_number')} WHERE id = ${target.id}`;
  await audit(user.id, 'set_clinical_role', 'user', target.id, clinicalRole ?? 'none');
  revalidatePath('/dashboard/staff');
  return { ok: 'Clinical access saved.' };
}

/** Name and sign-in email. Anyone who can manage the account can change them, and you can always change your own. */
export async function updateStaffDetails(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('manageStaffAccounts');
  const target = await loadTarget(fd);
  if (!target || target.role === 'patient') return { error: 'Account not found.' };
  if (target.id !== user.id && !mayManage(user.role, target.role)) return { error: 'Only a super admin can change an admin’s details.' };
  try {
    const { emailChanged } = await updateUserIdentity(target.id, str(fd, 'name') ?? '', str(fd, 'email') ?? '');
    await audit(user.id, 'update_staff_details', 'user', target.id, emailChanged ? 'email changed' : undefined);
    revalidatePath('/dashboard/staff');
    return { ok: emailChanged ? 'Saved. They now sign in with the new email address (same password).' : 'Saved.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

/** Deactivated accounts can't sign in and are signed out straight away; nothing they did is deleted. */
export async function setStaffActive(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('manageStaffAccounts');
  const target = await loadTarget(fd);
  const active = str(fd, 'active') === 'true';
  if (!target || target.role === 'patient') return { error: 'Account not found.' };
  if (!mayManage(user.role, target.role)) return { error: 'Only a super admin can change an admin account.' };
  if (target.id === user.id) return { error: 'You can’t deactivate your own account.' };
  if (!active && target.role === 'super_admin') {
    const others = await sql`SELECT 1 FROM users WHERE role = 'super_admin' AND is_active AND id <> ${target.id}`;
    if (!others.length) return { error: 'There must always be at least one active super admin.' };
  }
  await sql`UPDATE users SET is_active = ${active} WHERE id = ${target.id}`;
  await audit(user.id, active ? 'reactivate_staff' : 'deactivate_staff', 'user', target.id);
  revalidatePath('/dashboard/staff');
  return { ok: active ? 'Account reactivated.' : 'Account deactivated. They can no longer sign in.' };
}
