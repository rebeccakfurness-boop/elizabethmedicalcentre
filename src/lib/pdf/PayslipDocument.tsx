import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { formatDate, formatIDR } from '@/lib/format';
import type { Payslip, PayslipLine } from '@/lib/hr';
import { CLAY, CREAM, INK, LINE, LogoMark, PULSE, TEAL } from '@/lib/pdf/brand';

// No lineHeight on the page: with a fixed footer it makes the footer cover the whole page.
const s = StyleSheet.create({
  page: { fontFamily: 'Helvetica', fontSize: 9.5, color: INK, paddingBottom: 50 },
  header: { backgroundColor: TEAL, paddingHorizontal: 40, paddingVertical: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: CREAM, fontFamily: 'Helvetica-Bold', fontSize: 20, textAlign: 'right' },
  headerText: { color: CREAM, fontSize: 9, textAlign: 'right' },
  body: { paddingHorizontal: 40, paddingTop: 20 },
  row: { flexDirection: 'row', marginBottom: 14 },
  col: { flex: 1, paddingRight: 10 },
  label: { fontFamily: 'Helvetica-Bold', fontSize: 7, color: CLAY, letterSpacing: 1, marginBottom: 2 },
  bold: { fontFamily: 'Helvetica-Bold' },
  small: { fontSize: 8, color: '#5b5450' },
  tableHead: { flexDirection: 'row', backgroundColor: PULSE, paddingVertical: 5, paddingHorizontal: 8, marginTop: 8 },
  th: { fontFamily: 'Helvetica-Bold', fontSize: 7.5, color: CREAM, letterSpacing: 0.6 },
  tr: { flexDirection: 'row', paddingVertical: 4, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: LINE },
  total: { flexDirection: 'row', paddingVertical: 5, paddingHorizontal: 8, backgroundColor: '#f6efe6' },
  net: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, padding: 10, backgroundColor: TEAL },
  netText: { color: CREAM, fontFamily: 'Helvetica-Bold', fontSize: 13 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: TEAL, color: CREAM, paddingVertical: 9, paddingHorizontal: 40, fontSize: 7.5, flexDirection: 'row', justifyContent: 'space-between' },
});

const monthName = (period: string) => new Date(`${period}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function Table({ title, lines, totalLabel }: { title: string; lines: PayslipLine[]; totalLabel: string }) {
  if (!lines.length) return null;
  return (
    <View wrap={false}>
      <View style={s.tableHead}>
        <Text style={[s.th, { flex: 3 }]}>{title}</Text>
        <Text style={[s.th, { flex: 1, textAlign: 'right' }]}>RP</Text>
      </View>
      {lines.map((l) => (
        <View key={l.id} style={s.tr}>
          <Text style={{ flex: 3 }}>{l.label}</Text>
          <Text style={{ flex: 1, textAlign: 'right' }}>{formatIDR(l.amount).replace('Rp', '').trim()}</Text>
        </View>
      ))}
      <View style={s.total}>
        <Text style={[s.bold, { flex: 3 }]}>{totalLabel}</Text>
        <Text style={[s.bold, { flex: 1, textAlign: 'right' }]}>{formatIDR(lines.reduce((t, l) => t + l.amount, 0)).replace('Rp', '').trim()}</Text>
      </View>
    </View>
  );
}

export function PayslipDocument({ p, lines, clinic, companyNpwp, note }: {
  p: Payslip;
  lines: PayslipLine[];
  clinic: { legal_name: string; address: string };
  companyNpwp: string | null;
  note: string | null;
}) {
  const earnings = lines.filter((l) => l.kind === 'earning');
  const deductions = lines.filter((l) => l.kind === 'bpjs_employee' || l.kind === 'tax' || l.kind === 'deduction');
  const employer = lines.filter((l) => l.kind === 'bpjs_employer');
  return (
    <Document title={`Payslip ${p.period} – ${p.employee_name}`} author={clinic.legal_name}>
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <LogoMark width={130} />
          <View>
            <Text style={s.title}>Payslip</Text>
            <Text style={s.headerText}>{monthName(p.period)}</Text>
            {p.pay_date ? <Text style={s.headerText}>Paid {formatDate(p.pay_date)}</Text> : null}
          </View>
        </View>
        <View style={s.body}>
          <View style={s.row}>
            <View style={s.col}>
              <Text style={s.label}>EMPLOYEE</Text>
              <Text style={s.bold}>{p.employee_name}</Text>
              <Text>{p.employee_number}{p.job_title ? ` · ${p.job_title}` : ''}</Text>
              {p.nik ? <Text>NIK {p.nik}</Text> : null}
              {p.npwp ? <Text>NPWP {p.npwp}</Text> : null}
              {p.ptkp_status ? <Text>PTKP {p.ptkp_status}</Text> : null}
            </View>
            <View style={s.col}>
              <Text style={s.label}>EMPLOYER</Text>
              <Text style={s.bold}>{clinic.legal_name}</Text>
              <Text>{clinic.address}</Text>
              {companyNpwp ? <Text>NPWP {companyNpwp}</Text> : null}
            </View>
            <View style={[s.col, { flex: 0.8 }]}>
              <Text style={s.label}>ATTENDANCE</Text>
              <Text>Work days: {p.days_scheduled}</Text>
              <Text>Present: {p.days_present}</Text>
              <Text>Leave / sick: {p.days_leave}</Text>
              <Text>Absent: {p.days_absent}</Text>
              <Text>Late: {p.late_count}</Text>
            </View>
          </View>

          <Table title="EARNINGS" lines={earnings} totalLabel="Gross pay" />
          <Table title="DEDUCTIONS" lines={deductions} totalLabel="Total deductions" />

          <View style={s.net} wrap={false}>
            <Text style={s.netText}>Take-home pay</Text>
            <Text style={s.netText}>{formatIDR(p.net)}</Text>
          </View>
          {p.bank_account_number ? (
            <Text style={[s.small, { marginTop: 6 }]}>Paid to {p.bank_name ?? ''} {p.bank_account_number}{p.bank_account_name ? ` (${p.bank_account_name})` : ''}</Text>
          ) : null}

          {employer.length ? (
            <View style={{ marginTop: 16 }}>
              <Text style={s.small}>Paid by the clinic on your behalf (not deducted from your pay):</Text>
              <Table title="EMPLOYER BPJS CONTRIBUTIONS" lines={employer} totalLabel="Total employer contributions" />
            </View>
          ) : null}
          <Text style={[s.small, { marginTop: 10 }]}>
            Gross income for PPh 21 (TER): {formatIDR(p.taxable_gross)}. PPh 21 withheld: {formatIDR(p.pph21)}.
          </Text>
          {note ? <Text style={[s.small, { marginTop: 8 }]}>{note}</Text> : null}
        </View>
        <View style={s.footer} fixed>
          <Text>CONFIDENTIAL · {clinic.legal_name}</Text>
          <Text>{p.employee_number} · {p.period}</Text>
        </View>
      </Page>
    </Document>
  );
}
