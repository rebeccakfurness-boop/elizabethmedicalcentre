'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/actions/auth';
import { sql, transaction } from '@/lib/db';
import { isEmail, notifyApplication } from '@/lib/email';
import { fileFrom, saveUpload } from '@/lib/files';
import { errorMessage, num, str } from '@/lib/form';
import { getApplicant, getOpening } from '@/lib/hr';
import { STAGE_LABELS, STAGES, type Stage } from '@/lib/hr-shared';
import { audit, requirePermission } from '@/lib/session';

const applicantPath = (id: number) => `/dashboard/hr/recruitment/applicants/${id}`;

function revalidateRecruitment(applicantId?: number) {
  revalidatePath('/dashboard/hr/recruitment');
  revalidatePath('/dashboard/hr');
  revalidatePath('/careers');
  if (applicantId) revalidatePath(applicantPath(applicantId));
}

async function logEvent(applicantId: number, userId: number | null, body: string) {
  await sql`INSERT INTO applicant_activity (applicant_id, user_id, kind, body) VALUES (${applicantId}, ${userId}, 'event', ${body})`;
}

export async function saveOpening(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('hr');
  const id = num(fd, 'id');
  const title = str(fd, 'title');
  if (!title) return { error: 'Give the role a title.' };
  const status = str(fd, 'status') ?? 'open';
  if (!['open', 'on_hold', 'closed'].includes(status)) return { error: 'Choose a status.' };
  const v = [str(fd, 'department'), str(fd, 'employment_type'), str(fd, 'location') ?? 'Kuta, Lombok', str(fd, 'description'), str(fd, 'requirements')];
  const published = str(fd, 'published') === 'on';
  if (id) {
    await sql`UPDATE job_openings SET title = ${title}, department = ${v[0]}, employment_type = ${v[1]}, location = ${v[2]}, description = ${v[3]},
      requirements = ${v[4]}, status = ${status}, published = ${published} WHERE id = ${id}`;
  } else {
    await sql`INSERT INTO job_openings (title, department, employment_type, location, description, requirements, status, published, created_by)
      VALUES (${title}, ${v[0]}, ${v[1]}, ${v[2]}, ${v[3]}, ${v[4]}, ${status}, ${published}, ${user.id})`;
  }
  await audit(user.id, id ? 'update' : 'create', 'job_opening', id);
  revalidateRecruitment();
  return { ok: id ? 'Role saved.' : 'Role added.' };
}

async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip') ?? null;
}

/** Public application form on /careers. */
export async function submitApplication(_prev: FormState, fd: FormData): Promise<FormState> {
  if (str(fd, 'website')) return { error: 'Something went wrong. Please email us your CV instead.' };
  const opening = await getOpening(num(fd, 'opening_id') ?? 0);
  if (!opening || opening.status !== 'open' || !opening.published) return { error: 'This role is no longer open.' };
  const ip = await clientIp();
  if (ip) {
    const [{ n }] = await sql<{ n: number }>`SELECT COUNT(*)::int AS n FROM applicants WHERE client_ip = ${ip} AND created_at > now() - interval '1 hour'`;
    if (n >= 5) return { error: 'Too many applications from this connection. Please try again later.' };
  }
  const name = str(fd, 'name');
  const email = str(fd, 'email');
  const phone = str(fd, 'phone');
  if (!name) return { error: 'Enter your full name.' };
  if (!email || !isEmail(email)) return { error: 'Enter a valid email address.' };
  if (!phone) return { error: 'Enter a phone or WhatsApp number.' };
  if (str(fd, 'consent') !== 'on') return { error: 'Please agree to us keeping your application details.' };
  const cv = fileFrom(fd, 'cv');
  if (!cv) return { error: 'Attach your CV (PDF or Word).' };
  let id: number;
  try {
    const stored = await saveUpload(cv, { folder: 'applications', uploadedBy: null, hrOnly: true });
    const [row] = await sql<{ id: number }>`
      INSERT INTO applicants (opening_id, name, email, phone, nationality, cover_note, cv_file_id, source, client_ip, position)
      VALUES (${opening.id}, ${name}, ${email.toLowerCase()}, ${phone}, ${str(fd, 'nationality')}, ${str(fd, 'cover_note')?.slice(0, 3000) ?? null},
        ${stored.id}, 'website', ${ip}, (SELECT COALESCE(MAX(position), 0) + 1 FROM applicants WHERE stage = 'applied'))
      RETURNING id`;
    id = row.id;
    await logEvent(id, null, 'applied through the website');
  } catch (err) {
    return { error: errorMessage(err) };
  }
  await notifyApplication(id);
  revalidateRecruitment(id);
  redirect(`/careers/${opening.id}?applied=1`);
}

/** HR adding someone who applied by email, WhatsApp or walk-in. */
export async function addApplicant(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('hr');
  const name = str(fd, 'name');
  if (!name) return { error: 'Enter their name.' };
  const email = str(fd, 'email');
  if (email && !isEmail(email)) return { error: 'That email address doesn’t look right.' };
  try {
    const cv = fileFrom(fd, 'cv');
    const stored = cv ? await saveUpload(cv, { folder: 'applications', uploadedBy: user.id, hrOnly: true }) : null;
    const [row] = await sql<{ id: number }>`
      INSERT INTO applicants (opening_id, name, email, phone, nationality, source, cv_file_id, position)
      VALUES (${num(fd, 'opening_id')}, ${name}, ${email?.toLowerCase() ?? null}, ${str(fd, 'phone')}, ${str(fd, 'nationality')},
        ${str(fd, 'source') ?? 'other'}, ${stored?.id ?? null}, (SELECT COALESCE(MAX(position), 0) + 1 FROM applicants WHERE stage = 'applied'))
      RETURNING id`;
    await logEvent(row.id, user.id, `added (${str(fd, 'source') ?? 'other'})`);
    await audit(user.id, 'create', 'applicant', row.id);
  } catch (err) {
    return { error: errorMessage(err) };
  }
  revalidateRecruitment();
  return { ok: 'Applicant added.' };
}

/** Drag and drop on the board: new stage, and the order of that column. */
export async function moveApplicant(applicantId: number, stage: Stage, orderedIds: number[]): Promise<{ error?: string }> {
  const user = await requirePermission('hr');
  if (!STAGES.includes(stage)) return { error: 'Unknown stage.' };
  const a = await getApplicant(applicantId);
  if (!a) return { error: 'Applicant not found.' };
  const ids = orderedIds.filter((n) => Number.isInteger(n));
  if (!ids.includes(applicantId)) ids.push(applicantId);
  await transaction(async (q) => {
    await q`UPDATE applicants SET stage = ${stage}, updated_at = now() WHERE id = ${applicantId}`;
    await q`UPDATE applicants a SET position = x.ord FROM unnest(${ids}::int[]) WITH ORDINALITY AS x(id, ord) WHERE a.id = x.id AND a.stage = ${stage}`;
  });
  if (a.stage !== stage) {
    await logEvent(applicantId, user.id, `moved from ${STAGE_LABELS[a.stage]} to ${STAGE_LABELS[stage]}`);
    await audit(user.id, `stage_${stage}`, 'applicant', applicantId);
  }
  revalidateRecruitment(applicantId);
  return {};
}

export async function updateApplicant(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('hr');
  const a = await getApplicant(num(fd, 'applicant_id') ?? 0);
  if (!a) return { error: 'Applicant not found.' };
  const stage = str(fd, 'stage') as Stage;
  if (!STAGES.includes(stage)) return { error: 'Choose a stage.' };
  const rating = num(fd, 'rating');
  const interview = str(fd, 'interview_at');
  const email = str(fd, 'email');
  if (email && !isEmail(email)) return { error: 'That email address doesn’t look right.' };
  await sql`UPDATE applicants SET stage = ${stage}, rating = ${rating && rating >= 1 && rating <= 5 ? rating : null},
    interview_at = ${interview ? new Date(`${interview}:00+08:00`) : null}, opening_id = ${num(fd, 'opening_id')},
    email = ${email?.toLowerCase() ?? null}, phone = ${str(fd, 'phone')}, nationality = ${str(fd, 'nationality')}, updated_at = now()
    WHERE id = ${a.id}`;
  if (a.stage !== stage) await logEvent(a.id, user.id, `moved from ${STAGE_LABELS[a.stage]} to ${STAGE_LABELS[stage]}`);
  if (interview && (!a.interview_at || a.interview_at.getTime() !== new Date(`${interview}:00+08:00`).getTime())) {
    await logEvent(a.id, user.id, `set the interview for ${interview.replace('T', ' ')}`);
  }
  await audit(user.id, 'update', 'applicant', a.id);
  revalidateRecruitment(a.id);
  return { ok: 'Saved.' };
}

export async function addApplicantComment(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('hr');
  const id = num(fd, 'applicant_id');
  const body = str(fd, 'body');
  if (!id || !body) return { error: 'Write a note.' };
  await sql`INSERT INTO applicant_activity (applicant_id, user_id, kind, body) VALUES (${id}, ${user.id}, 'comment', ${body})`;
  await sql`UPDATE applicants SET updated_at = now() WHERE id = ${id}`;
  revalidateRecruitment(id);
  return { ok: 'Note added.' };
}

/** Turns a successful applicant into a staff card, carrying over their details and CV. */
export async function hireApplicant(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission('hr');
  const a = await getApplicant(num(fd, 'applicant_id') ?? 0);
  if (!a) return { error: 'Applicant not found.' };
  if (a.employee_id) redirect(`/dashboard/hr/staff/${a.employee_id}`);
  const opening = a.opening_id ? await getOpening(a.opening_id) : null;
  const employeeId = await transaction(async (q) => {
    const [e] = await q<{ id: number }>`
      INSERT INTO employees (full_name, job_title, department, employment_type, start_date, nationality, personal_email, phone)
      VALUES (${a.name}, ${opening?.title ?? null}, ${opening?.department ?? null}, ${str(fd, 'employment_type') ?? 'probation'},
        ${str(fd, 'start_date')}, ${a.nationality ?? 'Indonesian'}, ${a.email}, ${a.phone})
      RETURNING id`;
    if (a.cv_file_id) {
      await q`UPDATE files SET employee_id = ${e.id} WHERE id = ${a.cv_file_id}`;
      await q`INSERT INTO employee_documents (employee_id, kind, label, file_id, uploaded_by) VALUES (${e.id}, 'cv', 'From application', ${a.cv_file_id}, ${user.id})`;
    }
    await q`UPDATE applicants SET stage = 'hired', employee_id = ${e.id}, updated_at = now() WHERE id = ${a.id}`;
    await q`INSERT INTO applicant_activity (applicant_id, user_id, kind, body) VALUES (${a.id}, ${user.id}, 'event', 'hired: staff card created')`;
    return e.id;
  });
  await audit(user.id, 'hire', 'applicant', a.id, `employee ${employeeId}`);
  revalidateRecruitment(a.id);
  revalidatePath('/dashboard/hr/staff');
  redirect(`/dashboard/hr/staff/${employeeId}`);
}
