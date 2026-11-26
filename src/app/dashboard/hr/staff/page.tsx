import Link from 'next/link';
import { createEmployee } from '@/app/actions/hr';
import { EmptyState, PageHeader } from '@/components/dashboard/PageHeader';
import { ActionForm } from '@/components/ui/ActionForm';
import { Pill } from '@/components/ui/Badges';
import { Field, Select } from '@/components/ui/Field';
import { sql } from '@/lib/db';
import { formatDate } from '@/lib/format';
import { listEmployees, requirementsFor } from '@/lib/hr';
import { EMPLOYEE_STATUS_LABELS, EMPLOYMENT_TYPE_LABELS, isForeign } from '@/lib/hr-shared';
import { requirePermission } from '@/lib/session';

export default async function StaffListPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requirePermission('hr');
  const { show } = await searchParams;
  const employees = await listEmployees(show === 'all' ? 'all' : 'current');
  const docs = await sql<{ employee_id: number; kind: string }>`SELECT employee_id, kind FROM employee_documents`;
  const unlinked = await sql<{ id: number; name: string; email: string }>`
    SELECT id, name, email FROM users u WHERE role <> 'patient' AND is_active AND NOT EXISTS (SELECT 1 FROM employees e WHERE e.user_id = u.id) ORDER BY name`;
  return (
    <div className="max-w-6xl">
      <PageHeader eyebrow="HR" title="Staff cards" back={{ href: '/dashboard/hr', label: 'HR' }} />
      <nav className="mb-4 flex gap-2">
        <Link href="/dashboard/hr/staff" className={show !== 'all' ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}>Current staff</Link>
        <Link href="/dashboard/hr/staff?show=all" className={show === 'all' ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}>Include former staff</Link>
      </nav>
      {employees.length ? (
        <div className="mb-8 overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="table text-sm">
            <thead><tr><th>Name</th><th>Role</th><th>Type</th><th>Started</th><th>Requirements</th><th>Login</th></tr></thead>
            <tbody>
              {employees.map((e) => {
                const todo = requirementsFor(e, docs.filter((d) => d.employee_id === e.id)).filter((r) => r.state !== 'ok');
                const urgent = todo.some((r) => r.state === 'expired' || r.state === 'expiring');
                return (
                  <tr key={e.id} className={e.status === 'terminated' ? 'opacity-55' : ''}>
                    <td>
                      <Link href={`/dashboard/hr/staff/${e.id}`} className="font-semibold text-teal hover:underline">{e.full_name}</Link>
                      <span className="block text-xs text-ink-soft">{e.employee_number}{isForeign(e.nationality) ? ` · ${e.nationality}` : ''}</span>
                    </td>
                    <td>{e.job_title ?? '—'}<span className="block text-xs text-ink-soft">{e.department ?? ''}</span></td>
                    <td className="text-xs">{EMPLOYMENT_TYPE_LABELS[e.employment_type]}{e.status !== 'active' ? <span className="block"><Pill>{EMPLOYEE_STATUS_LABELS[e.status]}</Pill></span> : null}</td>
                    <td className="text-xs">{e.start_date ? formatDate(e.start_date) : '—'}</td>
                    <td>{todo.length ? <Pill tone={urgent ? 'red' : 'amber'}>{todo.length} to do{urgent ? ' · expiring' : ''}</Pill> : <Pill tone="teal">Complete</Pill>}</td>
                    <td className="text-xs">{e.login_email ?? <span className="text-amber-800">No login</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <EmptyState>No staff cards yet. Add the first one below.</EmptyState>}

      <section className="card max-w-3xl">
        <h2 className="card-title mb-3">Add a staff member</h2>
        <ActionForm action={createEmployee} submitLabel="Create staff card" submitClassName="btn-clay">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full legal name" name="full_name" required />
            <Field label="Job title" name="job_title" placeholder="e.g. Registered nurse" />
            <Field label="Department" name="department" placeholder="e.g. Clinical, Reception" />
            <Select label="Employment type" name="employment_type" defaultValue="permanent" options={Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => ({ value, label }))} />
            <Field label="Start date" name="start_date" type="date" />
            <Field label="Nationality" name="nationality" defaultValue="Indonesian" />
            <Field label="Personal email" name="personal_email" type="email" />
            <Field label="Phone / WhatsApp" name="phone" />
            {unlinked.length ? (
              <Select label="Existing portal login (optional)" name="user_id" placeholder="None yet" options={unlinked.map((u) => ({ value: u.id, label: `${u.name} (${u.email})` }))} />
            ) : null}
          </div>
          <p className="text-xs text-ink-soft">Everything else (NIK, NPWP, BPJS, bank, passport and visa, salary) goes on the card. Staff can fill in their own details once they have a login.</p>
        </ActionForm>
      </section>
    </div>
  );
}
