import { deleteEmployeeDocument, saveEmployeeSection, uploadEmployeeDocument } from '@/app/actions/hr';
import { ActionForm } from '@/components/ui/ActionForm';
import { formatClinicTime, formatDate, formatIDR } from '@/lib/format';
import type { Employee, EmployeeDocument } from '@/lib/hr';
import { isClinicalEmployee } from '@/lib/hr';
import type { HrField, HrSection } from '@/lib/hr-fields';
import { HR_SECTIONS } from '@/lib/hr-fields';
import { DOCUMENT_KINDS, isForeign, type RequirementState } from '@/lib/hr-shared';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Which sections apply to this person (passport/visa only for foreigners, STR/SIP only for clinicians). */
export function sectionsFor(e: Employee, opts: { self: boolean; payroll: boolean }): HrSection[] {
  return HR_SECTIONS.filter(
    (s) =>
      (!s.payroll || opts.payroll) &&
      (!opts.self || s.self) &&
      (s.when !== 'foreign' || isForeign(e.nationality) || !!e.passport_number) &&
      (s.when !== 'clinical' || isClinicalEmployee(e) || !!e.str_number)
  );
}

function display(f: HrField, v: unknown): string {
  if (v == null || v === '') return '—';
  if (f.type === 'bool') return v ? 'Yes' : 'No';
  if (f.type === 'money') return formatIDR(Number(v));
  if (f.type === 'percent') return `${v}%`;
  if (f.type === 'date') return formatDate(String(v));
  if (f.type === 'days') return (v as number[]).map((d) => DAYS[d]).join(', ') || '—';
  if (f.type === 'select') return f.options?.find((o) => o.value === v)?.label ?? String(v);
  return String(v);
}

function Input({ f, value, id }: { f: HrField; value: unknown; id: string }) {
  const common = { id, name: f.name, className: 'input' };
  switch (f.type) {
    case 'textarea':
      return <textarea {...common} rows={2} defaultValue={(value as string) ?? ''} />;
    case 'select':
      return (
        <select {...common} defaultValue={(value as string) ?? ''}>
          <option value="">—</option>
          {f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    case 'bool':
      return <input id={id} name={f.name} type="checkbox" defaultChecked={!!value} className="h-5 w-5 accent-teal" />;
    case 'days':
      return (
        <span className="flex flex-wrap gap-2">
          {DAYS.map((d, i) => (
            <label key={d} className="flex items-center gap-1 text-sm">
              <input type="checkbox" name={f.name} value={i} defaultChecked={(value as number[]).includes(i)} className="accent-teal" /> {d}
            </label>
          ))}
        </span>
      );
    case 'money':
      return <input {...common} inputMode="numeric" defaultValue={value ? String(value) : ''} />;
    case 'percent':
      return <input {...common} inputMode="decimal" defaultValue={String(value ?? 0)} />;
    default:
      return <input {...common} type={f.type === 'tel' ? 'tel' : f.type} defaultValue={(value as string) ?? ''} required={f.required} />;
  }
}

/** One section of the staff card: read-only, or a form when the viewer may edit it. */
export function SectionCard({ employee, section, editable }: { employee: Employee; section: HrSection; editable: boolean }) {
  const values = employee as unknown as Record<string, unknown>;
  return (
    <section className="card" aria-labelledby={`sec-${section.key}`}>
      <h2 id={`sec-${section.key}`} className="card-title mb-2">{section.title}</h2>
      {section.intro ? <p className="mb-3 text-xs text-ink-soft">{section.intro}</p> : null}
      {editable ? (
        <ActionForm action={saveEmployeeSection} submitLabel="Save" submitClassName="btn-primary btn-sm" className="space-y-3">
          <input type="hidden" name="employee_id" value={employee.id} />
          <input type="hidden" name="section" value={section.key} />
          <div className="grid gap-3 sm:grid-cols-2">
            {section.fields.map((f) => (
              <div key={f.name} className={f.type === 'textarea' || f.type === 'days' ? 'sm:col-span-2' : f.type === 'bool' ? 'flex items-center gap-2' : ''}>
                {f.type === 'bool' ? (
                  <>
                    <Input f={f} value={values[f.name]} id={`${section.key}-${f.name}`} />
                    <label htmlFor={`${section.key}-${f.name}`} className="text-sm">{f.label}{f.hint ? <span className="block text-xs text-ink-soft">{f.hint}</span> : null}</label>
                  </>
                ) : (
                  <>
                    <label className="label" htmlFor={`${section.key}-${f.name}`}>{f.label}{f.required ? ' *' : ''}</label>
                    <Input f={f} value={values[f.name]} id={`${section.key}-${f.name}`} />
                    {f.hint ? <p className="mt-1 text-xs text-ink-soft">{f.hint}</p> : null}
                  </>
                )}
              </div>
            ))}
          </div>
        </ActionForm>
      ) : (
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {section.fields.map((f) => (
            <div key={f.name} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
              <dt className="text-xs text-ink-soft">{f.label}</dt>
              <dd className="whitespace-pre-line">{display(f, values[f.name])}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

const STATE_STYLE: Record<RequirementState, string> = {
  ok: 'text-teal-deep',
  missing: 'text-amber-800',
  expiring: 'text-orange-700 font-semibold',
  expired: 'text-red-700 font-bold',
};
const STATE_ICON: Record<RequirementState, string> = { ok: '✓', missing: '○', expiring: '⚠', expired: '✕' };

export function RequirementsPanel({ items }: { items: { label: string; state: RequirementState; detail?: string }[] }) {
  const todo = items.filter((i) => i.state !== 'ok').length;
  return (
    <section className="card">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="card-title">Requirements</h2>
        <span className={`text-xs font-semibold ${todo ? 'text-amber-800' : 'text-teal'}`}>{todo ? `${todo} to sort out` : 'All complete'}</span>
      </div>
      <ul className="space-y-1 text-sm">
        {items.map((i) => (
          <li key={i.label} className={STATE_STYLE[i.state]}>
            <span aria-hidden="true">{STATE_ICON[i.state]}</span> {i.label}
            {i.detail ? <span className="text-xs font-normal text-ink-soft"> · {i.detail}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DocumentsPanel({ employeeId, docs, canDelete }: { employeeId: number; docs: EmployeeDocument[]; canDelete: boolean }) {
  return (
    <section className="card">
      <h2 className="card-title mb-3">Documents</h2>
      {docs.length ? (
        <ul className="mb-4 divide-y divide-line text-sm">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <a href={`/api/files/${d.file_id}`} target="_blank" rel="noreferrer" className="font-semibold text-teal underline">
                  {DOCUMENT_KINDS[d.kind as keyof typeof DOCUMENT_KINDS] ?? d.kind}
                </a>
                {d.label ? ` · ${d.label}` : ''}
                <span className="block text-xs text-ink-soft">
                  {d.file_name} · {formatClinicTime(d.created_at)}{d.uploaded_by_name ? ` · ${d.uploaded_by_name}` : ''}{d.expiry_date ? ` · expires ${formatDate(d.expiry_date)}` : ''}
                </span>
              </span>
              {canDelete ? (
                <ActionForm action={deleteEmployeeDocument} submitLabel="Remove" submitClassName="text-xs text-ink-soft underline" inline confirm="Remove this document from the staff card?">
                  <input type="hidden" name="document_id" value={d.id} />
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <p className="mb-4 text-sm text-ink-soft">No documents yet.</p>}
      <ActionForm action={uploadEmployeeDocument} submitLabel="Upload" submitClassName="btn-ghost btn-sm" resetOnSuccess className="space-y-2">
        <input type="hidden" name="employee_id" value={employeeId} />
        <div className="grid gap-2 sm:grid-cols-2">
          <select name="kind" className="input py-1.5 text-sm" aria-label="Document type" defaultValue="cv">
            {Object.entries(DOCUMENT_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input name="label" className="input py-1.5 text-sm" placeholder="Description (optional)" aria-label="Description" />
          <label className="text-xs text-ink-soft">Expiry date (if any)<input name="expiry_date" type="date" className="input mt-1 py-1.5 text-sm" /></label>
          <input name="file" type="file" accept="application/pdf,image/*,.doc,.docx" className="self-end text-sm" aria-label="File" />
        </div>
        <p className="text-xs text-ink-soft">PDF, photo or Word, up to 4 MB. Only HR and the staff member can open these.</p>
      </ActionForm>
    </section>
  );
}
