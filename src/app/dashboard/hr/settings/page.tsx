import { saveHrSettings } from '@/app/actions/hr';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { ActionForm } from '@/components/ui/ActionForm';
import { Field, TextArea } from '@/components/ui/Field';
import { getHrSettings } from '@/lib/hr';
import { requirePermission } from '@/lib/session';

export default async function HrSettingsPage() {
  await requirePermission('payroll');
  const s = await getHrSettings();
  const f = (name: keyof typeof s, label: string, hint?: string) => <Field label={label} name={name} defaultValue={String(s[name] ?? '')} hint={hint} />;
  return (
    <div className="max-w-4xl">
      <PageHeader eyebrow="HR" title="HR and payroll settings" back={{ href: '/dashboard/hr', label: 'HR' }} />
      <section className="card">
        <ActionForm action={saveHrSettings} submitLabel="Save settings">
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="card-title mb-2">Clinic</legend>
            {f('company_npwp', 'Clinic’s NPWP (shown on payslips)')}
            {f('hr_notify_email', 'Email for new job applications')}
            {f('late_grace_minutes', 'Minutes after the start time before someone counts as late')}
            {f('attendance_radius_m', 'Flag check-ins further than this from the clinic (metres)')}
          </fieldset>
          <fieldset className="grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
            <legend className="card-title mb-2">BPJS rates</legend>
            <p className="text-xs text-ink-soft sm:col-span-3">Standard rates are filled in. Check the wage caps each year (BPJS announces the JP cap every March) and the JKK rate for the clinic’s risk group on your BPJS Ketenagakerjaan registration.</p>
            {f('bpjs_kes_employee_pct', 'BPJS Kesehatan: staff %')}
            {f('bpjs_kes_employer_pct', 'BPJS Kesehatan: clinic %')}
            {f('bpjs_kes_wage_cap', 'BPJS Kesehatan wage cap (Rp)')}
            {f('jht_employee_pct', 'JHT: staff %')}
            {f('jht_employer_pct', 'JHT: clinic %')}
            {f('jkk_employer_pct', 'JKK: clinic % (by risk group)')}
            {f('jkm_employer_pct', 'JKM: clinic %')}
            {f('jp_employee_pct', 'JP: staff %')}
            {f('jp_employer_pct', 'JP: clinic %')}
            {f('jp_wage_cap', 'JP wage cap (Rp)')}
          </fieldset>
          <TextArea label="Note printed at the bottom of every payslip" name="payslip_note" defaultValue={s.payslip_note} rows={2} />
        </ActionForm>
      </section>
    </div>
  );
}
