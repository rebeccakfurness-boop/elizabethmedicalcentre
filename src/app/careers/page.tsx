import Link from 'next/link';
import { BookShell } from '@/components/booking/BookShell';
import { listOpenings, type JobOpening } from '@/lib/hr';
import { EMPLOYMENT_TYPE_LABELS, type EmploymentType } from '@/lib/hr-shared';

export const metadata = { title: 'Careers – The Doctors, Kuta Lombok', description: 'Work with us at The Doctors – Elizabeth Medical Centre in Kuta, Lombok.' };
export const revalidate = 300;

export default async function CareersPage() {
  let openings: JobOpening[] = [];
  try {
    openings = await listOpenings(true);
  } catch {
    // The public site must never fail because the database is unavailable.
  }
  return (
    <BookShell eyebrow="Careers" title="Work with us" lede={<p>We’re building a friendly, professional team for our new medical centre in Kuta, Lombok. See our open roles below.</p>}>
      {openings.length ? (
        <ul className="space-y-3">
          {openings.map((o) => (
            <li key={o.id}>
              <Link href={`/careers/${o.id}`} className="card block transition hover:border-teal">
                <p className="font-headline text-lg font-extrabold text-pulse">{o.title}</p>
                <p className="text-sm text-ink-soft">
                  {[o.department, o.employment_type ? EMPLOYMENT_TYPE_LABELS[o.employment_type as EmploymentType] ?? o.employment_type : null, o.location].filter(Boolean).join(' · ')}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card text-sm">There are no open roles right now. Please check back soon.</p>
      )}
    </BookShell>
  );
}
