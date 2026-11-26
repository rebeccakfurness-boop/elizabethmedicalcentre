import { addApplicant, saveOpening } from '@/app/actions/recruitment';
import { RecruitmentBoard } from '@/components/hr/RecruitmentBoard';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { ActionForm } from '@/components/ui/ActionForm';
import { Pill } from '@/components/ui/Badges';
import { Field, Select, TextArea } from '@/components/ui/Field';
import { formatDate } from '@/lib/format';
import { listApplicants, listOpenings, type JobOpening } from '@/lib/hr';
import { EMPLOYMENT_TYPE_LABELS } from '@/lib/hr-shared';
import { requirePermission } from '@/lib/session';

function OpeningFields({ o }: { o?: JobOpening }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {o ? <input type="hidden" name="id" value={o.id} /> : null}
      <Field label="Role" name="title" defaultValue={o?.title} required placeholder="e.g. Registered nurse" />
      <Field label="Department" name="department" defaultValue={o?.department} placeholder="Clinical, Reception…" />
      <Select label="Type" name="employment_type" defaultValue={o?.employment_type ?? 'permanent'} options={Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => ({ value, label }))} />
      <Field label="Location" name="location" defaultValue={o?.location ?? 'Kuta, Lombok'} />
      <TextArea label="About the role (shown on the careers page)" name="description" defaultValue={o?.description} rows={4} className="sm:col-span-2" />
      <TextArea label="Requirements (qualifications, STR, languages…)" name="requirements" defaultValue={o?.requirements} rows={3} className="sm:col-span-2" />
      <Select label="Status" name="status" defaultValue={o?.status ?? 'open'} options={[{ value: 'open', label: 'Open' }, { value: 'on_hold', label: 'On hold' }, { value: 'closed', label: 'Closed' }]} />
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="published" defaultChecked={o?.published ?? true} className="h-4 w-4 accent-teal" /> Show on the public careers page</label>
    </div>
  );
}

export default async function RecruitmentPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  await requirePermission('hr');
  const { role } = await searchParams;
  const openingId = role ? Number(role) : undefined;
  const [openings, applicants] = await Promise.all([listOpenings(), listApplicants(openingId)]);
  return (
    <div>
      <PageHeader eyebrow="HR" title="Recruitment" back={{ href: '/dashboard/hr', label: 'HR' }} actions={<a href="/careers" target="_blank" rel="noreferrer" className="btn-ghost btn-sm">Public careers page</a>} />
      <form className="mb-4 flex flex-wrap items-center gap-2">
        <select name="role" defaultValue={role ?? ''} className="input w-auto py-1.5 text-sm" aria-label="Filter by role">
          <option value="">All roles</option>
          {openings.map((o) => <option key={o.id} value={o.id}>{o.title}{o.status !== 'open' ? ` (${o.status.replace('_', ' ')})` : ''}</option>)}
        </select>
        <button className="btn-ghost btn-sm">Show</button>
        <span className="text-xs text-ink-soft">Drag applicants between stages. Click a name for their CV, notes and to hire.</span>
      </form>
      <RecruitmentBoard
        applicants={applicants.map((a) => ({
          id: a.id,
          name: a.name,
          stage: a.stage,
          position: a.position,
          opening_title: a.opening_title,
          rating: a.rating,
          interview_at: a.interview_at ? new Date(a.interview_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Makassar' }) : null,
          nationality: a.nationality,
          comment_count: a.comment_count,
          has_cv: !!a.cv_file_id,
          created: formatDate(a.created_at).replace(/ \d{4}$/, ''),
        }))}
      />

      <div className="mt-6 grid max-w-6xl gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="card-title mb-3">Roles</h2>
          <ul className="mb-4 space-y-2">
            {openings.map((o) => (
              <li key={o.id} className="rounded-xl border border-line p-3">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm">
                    <span><strong>{o.title}</strong> <span className="text-ink-soft">{o.applicant_count} applicant{o.applicant_count === 1 ? '' : 's'}</span></span>
                    <span className="flex gap-1">
                      <Pill tone={o.status === 'open' ? 'teal' : o.status === 'on_hold' ? 'amber' : 'stone'}>{o.status.replace('_', ' ')}</Pill>
                      {o.published && o.status === 'open' ? <Pill tone="clay">on website</Pill> : null}
                    </span>
                  </summary>
                  <div className="mt-3"><ActionForm action={saveOpening} submitLabel="Save role" submitClassName="btn-primary btn-sm"><OpeningFields o={o} /></ActionForm></div>
                </details>
              </li>
            ))}
          </ul>
          <details open={!openings.length}>
            <summary className="cursor-pointer text-sm font-semibold text-teal">+ New role</summary>
            <div className="mt-3"><ActionForm action={saveOpening} submitLabel="Add role" submitClassName="btn-clay btn-sm" resetOnSuccess><OpeningFields /></ActionForm></div>
          </details>
        </section>
        <section className="card">
          <h2 className="card-title mb-3">Add an applicant</h2>
          <p className="mb-3 text-xs text-ink-soft">For people who applied by email, WhatsApp or in person. Website applications appear on the board automatically.</p>
          <ActionForm action={addApplicant} submitLabel="Add to board" submitClassName="btn-primary btn-sm" resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" name="name" required />
              <Select label="Role" name="opening_id" placeholder="No specific role" options={openings.map((o) => ({ value: o.id, label: o.title }))} />
              <Field label="Email" name="email" type="email" />
              <Field label="Phone / WhatsApp" name="phone" />
              <Field label="Nationality" name="nationality" />
              <Select label="Source" name="source" defaultValue="email" options={['email', 'whatsapp', 'walk-in', 'referral', 'job board', 'other'].map((v) => ({ value: v, label: v }))} />
              <label className="text-sm sm:col-span-2">CV <input type="file" name="cv" accept="application/pdf,.doc,.docx,image/*" className="mt-1 block text-sm" /></label>
            </div>
          </ActionForm>
        </section>
      </div>
    </div>
  );
}
