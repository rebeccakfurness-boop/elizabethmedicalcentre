import { NextRequest, NextResponse } from 'next/server';
import { can } from '@/lib/auth';
import { sql } from '@/lib/db';
import { getPayslip } from '@/lib/hr';
import { renderPayslipPdf } from '@/lib/pdf/render';
import { audit, getCurrentUser } from '@/lib/session';

// Payroll staff see any payslip (drafts as previews); staff see their own once the run is finalised.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  const p = await getPayslip(Number((await params).id));
  const own = !!p && p.run_status !== 'draft' && (await sql`SELECT 1 FROM employees WHERE id = ${p.employee_id} AND user_id = ${user.id}`).length > 0;
  if (!p || !(can(user.role, 'payroll') || own)) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  try {
    const pdf = await renderPayslipPdf(p.id);
    await audit(user.id, 'view_payslip', 'payslip', p.id);
    return new NextResponse(new Uint8Array(pdf.buffer), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${pdf.fileName}"`, 'Cache-Control': 'private, no-store' },
    });
  } catch (err) {
    console.error('[payslip pdf]', err);
    return NextResponse.json({ error: 'Could not generate the payslip.' }, { status: 500 });
  }
}
