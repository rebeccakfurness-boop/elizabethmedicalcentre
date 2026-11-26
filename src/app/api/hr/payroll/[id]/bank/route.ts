import { NextRequest, NextResponse } from 'next/server';
import { can } from '@/lib/auth';
import { getRun, getRunPayslips } from '@/lib/hr';
import { audit, getCurrentUser } from '@/lib/session';

const csv = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Salary transfer list for internet banking (bank, account, name, amount, reference). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, 'payroll')) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const run = await getRun(Number((await params).id));
  if (!run) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const payslips = await getRunPayslips(run.id);
  const lines = [['Employee no.', 'Name', 'Bank', 'Account number', 'Account name', 'Amount (IDR)', 'Reference'].join(',')];
  for (const p of payslips) {
    lines.push([p.employee_number, p.employee_name, p.bank_name, p.bank_account_number, p.bank_account_name, p.net, `Gaji ${run.period}`].map(csv).join(','));
  }
  await audit(user.id, 'export_bank_file', 'payroll_run', run.id);
  return new NextResponse(lines.join('\n') + '\n', {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="salaries-${run.period}.csv"`, 'Cache-Control': 'private, no-store' },
  });
}
