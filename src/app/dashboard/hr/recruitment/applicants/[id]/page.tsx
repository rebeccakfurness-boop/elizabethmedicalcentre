import Link from 'next/link';
import { notFound } from 'next/navigation';
import { addApplicantComment, hireApplicant, updateApplicant } from '@/app/actions/recruitment';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { ActionForm } from '@/components/ui/ActionForm';
import { Pill } from '@/components/ui/Badges';
import { formatClinicTime } from '@/lib/format';
import { getApplicant, getApplicantActivity, listOpenings } from '@/lib/hr';
import { EMPLOYMENT_TYPE_LABELS, STAGE_LABELS, STAGES } from '@/lib/hr-shared';
import { audit, requirePermission } from '@/lib/session';

const localInput = (d: Date | null) => (d ? new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 16) : '');

export default async function ApplicantPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('hr');
  const a = await getApplicant(Number((await params).id));
  if (!a) notFound();
  await audit(user.id, 'view', 'applicant', a.id);
  const [activity, openings] = await Promise.all([getApplicantActivity(a.id), listOpenings()]);
  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow={`Applicant · ${a.opening_title ?? 'no role'} · via ${a.source}`}
        title={a.name}
        back={{ href: '/dashboard/hr/recruitment', label: 'Recruitment' }}
        actions={<Pill tone={a.stage === 'hired' ? 'teal' : a.stage === 'rejected' ? 'stone' : 'clay'}>{STAGE_LABELS[a.stage]}</Pill>}
      />
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <section className="card text-sm">
            <p>{a.email ? <a href={`mailto:${a.email}`} className="text-teal underline">{a.email}</a> : 'No email'} · {a.phone ? <a href={`https://wa.me/${a.phone.replace(/\D/g, '')}`} className="text-teal underline">{a.phone}</a> : 'No phone'}{a.nationality ? ` · ${a.nationality}` : ''}</p>
            <p className="mt-1 text-xs text-ink-soft">Applied {formatClinicTime(a.created_at)}</p>
            {a.cv_file_id ? <a href={`/api/files/${a.cv_file_id}`} target="_blank" rel="noreferrer" className="btn-primary btn-sm mt-3">📄 Open CV</a> : <p className="mt-3 text-amber-800">No CV on file.</p>}
            {a.cover_note ? <div className="mt-4"><p className="label">Their message</p><p className="whitespace-pre-line">{a.cover_note}</p></div> : null}
          </section>
          <section className="card">
            <h2 className="card-title mb-3">Notes and history</h2>
            <ActionForm action={addApplicantComment} submitLabel="Add note" submitClassName="btn-primary btn-sm" resetOnSuccess>
              <input type="hidden" name="applicant_id" value={a.id} />
              <textarea name="body" rows={2} className="input text-sm" placeholder="Interview notes, references, salary expectations…" aria-label="Note" />
            </ActionForm>
            <ul className="mt-4 space-y-2">
              {activity.map((x) => (
                <li key={x.id} className={x.kind === 'comment' ? 'rounded-xl bg-paper p-3 text-sm' : 'text-xs text-ink-soft'}>
                  {x.kind === 'comment' ? (
                    <><p className="mb-1 text-xs text-ink-soft"><strong className="text-ink">{x.user_name ?? 'HR'}</strong> · {formatClinicTime(x.created_at)}</p><p className="whitespace-pre-line">{x.body}</p></>
                  ) : <>{formatClinicTime(x.created_at)} · <strong>{x.user_name ?? 'System'}</strong> {x.body}</>}
                </li>
              ))}
            </ul>
          </section>
        </div>
        <aside className="space-y-6 lg:col-span-2">
          <section className="card">
            <h2 className="card-title mb-3">Progress</h2>
            <ActionForm action={updateApplicant} submitLabel="Save">
              <input type="hidden" name="applicant_id" value={a.id} />
              <div><label className="label" htmlFor="stage">Stage</label><select className="input" id="stage" name="stage" defaultValue={a.stage}>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}</select></div>
              <div><label className="label" htmlFor="opening_id">Role</label><select className="input" id="opening_id" name="opening_id" defaultValue={a.opening_id ?? ''}><option value="">No specific role</option>{openings.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select></div>
              <div><label className="label" htmlFor="interview_at">Interview (Lombok time)</label><input className="input" id="interview_at" name="interview_at" type="datetime-local" defaultValue={localInput(a.interview_at)} /></div>
              <div><label className="label" htmlFor="rating">Rating</label><select className="input" id="rating" name="rating" defaultValue={a.rating ?? ''}><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}</select></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" defaultValue={a.email ?? ''} /></div>
                <div><label className="label" htmlFor="phone">Phone</label><input className="input" id="phone" name="phone" defaultValue={a.phone ?? ''} /></div>
              </div>
              <div><label className="label" htmlFor="nationality">Nationality</label><input className="input" id="nationality" name="nationality" defaultValue={a.nationality ?? ''} /></div>
            </ActionForm>
          </section>
          <section className="card border-teal/40">
            <h2 className="card-title mb-3">Hire</h2>
            {a.employee_id ? (
              <Link href={`/dashboard/hr/staff/${a.employee_id}`} className="btn-primary btn-sm">Open their staff card</Link>
            ) : (
              <ActionForm action={hireApplicant} submitLabel="Hire and create staff card" submitClassName="btn-clay btn-sm" confirm={`Hire ${a.name}? A staff card is created with their details and CV.`}>
                <input type="hidden" name="applicant_id" value={a.id} />
                <div><label className="label" htmlFor="start_date">Start date</label><input className="input" id="start_date" name="start_date" type="date" /></div>
                <div>
                  <label className="label" htmlFor="employment_type">Employment type</label>
                  <select className="input" id="employment_type" name="employment_type" defaultValue="probation">
                    {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
              </ActionForm>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
