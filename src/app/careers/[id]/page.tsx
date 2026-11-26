import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookShell } from '@/components/booking/BookShell';
import { ApplyForm } from '@/components/hr/ApplyForm';
import { getOpening } from '@/lib/hr';
import { EMPLOYMENT_TYPE_LABELS, type EmploymentType } from '@/lib/hr-shared';

export default async function CareerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ applied?: string }> }) {
  const opening = await getOpening(Number((await params).id));
  if (!opening || !opening.published || opening.status === 'closed') notFound();
  const { applied } = await searchParams;
  return (
    <BookShell
      eyebrow="Careers"
      title={opening.title}
      lede={<p>{[opening.department, opening.employment_type ? EMPLOYMENT_TYPE_LABELS[opening.employment_type as EmploymentType] ?? opening.employment_type : null, opening.location].filter(Boolean).join(' · ')}</p>}
    >
      {applied ? (
        <div role="status" className="mb-6 rounded-2xl bg-teal p-5 text-cream">
          <p className="text-lg font-semibold">Thank you, your application has been sent.</p>
          <p className="mt-1 text-sm text-cream/90">We’ve emailed you a confirmation and will be in touch if you’re shortlisted.</p>
        </div>
      ) : null}
      {opening.description ? <section className="card mb-4"><h2 className="card-title mb-2">About the role</h2><p className="whitespace-pre-line text-sm">{opening.description}</p></section> : null}
      {opening.requirements ? <section className="card mb-6"><h2 className="card-title mb-2">What we’re looking for</h2><p className="whitespace-pre-line text-sm">{opening.requirements}</p></section> : null}
      {!applied ? (
        opening.status === 'open' ? (
          <section className="card"><h2 className="card-title mb-3">Apply</h2><ApplyForm openingId={opening.id} /></section>
        ) : <p className="card text-sm">Applications for this role are paused.</p>
      ) : null}
      <p className="mt-6 text-sm"><Link href="/careers" className="text-teal underline">All roles</Link></p>
    </BookShell>
  );
}
