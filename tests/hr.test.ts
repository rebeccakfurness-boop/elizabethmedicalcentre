import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computePayslip,
  distanceMeters,
  isForeign,
  lateMinutes,
  monthDates,
  requirements,
  scheduledDays,
  summariseAttendance,
  terCategory,
  type PayLine,
  type RequirementInput,
} from '../src/lib/hr-shared';

const rates = {
  bpjs_kes_employer_pct: 4, bpjs_kes_employee_pct: 1, bpjs_kes_wage_cap: 12_000_000,
  jht_employer_pct: 3.7, jht_employee_pct: 2, jkk_employer_pct: 0.24, jkm_employer_pct: 0.3,
  jp_employer_pct: 2, jp_employee_pct: 1, jp_wage_cap: 10_547_400,
};
const all = { bpjs_kesehatan: true, bpjs_jht: true, bpjs_jkk_jkm: true, bpjs_jp: true };
const line = (kind: PayLine['kind'], amount: number, extra: Partial<PayLine> = {}): PayLine => ({ kind, label: 'x', amount, taxable: true, bpjs_base: kind === 'earning', ...extra });

test('BPJS on a normal salary', () => {
  const r = computePayslip([line('earning', 8_000_000)], all, rates, 0);
  const emp = Object.fromEntries(r.employeeBpjs.map((b) => [b.label.split(' (')[0], b.amount]));
  const er = Object.fromEntries(r.employerBpjs.map((b) => [b.label.split(' (')[0], b.amount]));
  assert.deepEqual(emp, { 'BPJS Kesehatan': 80_000, 'BPJS JHT': 160_000, 'BPJS JP': 80_000 });
  assert.deepEqual(er, { 'BPJS Kesehatan': 320_000, 'BPJS JHT': 296_000, 'BPJS JKK': 19_200, 'BPJS JKM': 24_000, 'BPJS JP': 160_000 });
  assert.equal(r.net, 8_000_000 - 320_000);
  assert.equal(r.employerCost, 8_000_000 + 819_200);
});

test('wage caps for BPJS Kesehatan and JP', () => {
  const r = computePayslip([line('earning', 20_000_000)], all, rates, 0);
  assert.equal(r.employeeBpjs.find((b) => b.label.startsWith('BPJS Kesehatan'))!.amount, 120_000);
  assert.equal(r.employeeBpjs.find((b) => b.label.startsWith('BPJS JP'))!.amount, 105_474);
  assert.equal(r.employeeBpjs.find((b) => b.label.startsWith('BPJS JHT'))!.amount, 400_000); // JHT has no cap
});

test('taxable gross and PPh 21 by TER rate', () => {
  const lines = [line('earning', 10_000_000), line('earning', 500_000, { bpjs_base: false, taxable: true }), line('earning', 200_000, { taxable: false, bpjs_base: false })];
  const r = computePayslip(lines, all, rates, 2);
  // taxable earnings 10.5m + employer Kes 400,000 + JKK 24,000 + JKM 30,000
  assert.equal(r.taxableGross, 10_954_000);
  assert.equal(r.pph21, 219_080);
  assert.equal(r.gross, 10_700_000);
  assert.equal(computePayslip(lines, all, rates, 2, 150_000).pph21, 150_000);
});

test('deductions and non-enrolment', () => {
  const r = computePayslip([line('earning', 5_000_000), line('deduction', 250_000)], { bpjs_kesehatan: true, bpjs_jht: false, bpjs_jkk_jkm: false, bpjs_jp: false }, rates, 0);
  assert.equal(r.employeeBpjs.length, 1);
  assert.equal(r.deductions, 250_000);
  assert.equal(r.net, 5_000_000 - 50_000 - 250_000);
});

test('TER categories and nationality', () => {
  assert.equal(terCategory('TK/0'), 'A');
  assert.equal(terCategory('K/0'), 'A');
  assert.equal(terCategory('K/1'), 'B');
  assert.equal(terCategory('TK/3'), 'B');
  assert.equal(terCategory('K/3'), 'C');
  assert.equal(terCategory(null), null);
  assert.equal(isForeign('Indonesian'), false);
  assert.equal(isForeign('Indonesia'), false);
  assert.equal(isForeign('Australian'), true);
  assert.equal(isForeign(''), false);
});

test('attendance: lateness, distance, schedules', () => {
  assert.equal(lateMinutes(new Date('2026-11-02T00:05:00Z'), '08:00', 10), 0); // 08:05 WITA
  assert.equal(lateMinutes(new Date('2026-11-02T00:25:00Z'), '08:00', 10), 25);
  assert.equal(distanceMeters(-8.887294, 116.278546, -8.887294, 116.278546), 0);
  const d = distanceMeters(-8.887294, 116.278546, -8.890, 116.278546);
  assert.ok(d > 290 && d < 310, String(d));
  assert.equal(monthDates('2026-02').length, 28);
  const sched = scheduledDays('2026-11', [1, 2, 3, 4, 5, 6], { start: '2026-11-04', closed: ['2026-11-10'] });
  assert.equal(sched[0], '2026-11-04');
  assert.ok(!sched.includes('2026-11-08')); // Sunday
  assert.ok(!sched.includes('2026-11-10')); // closure
  const s = summariseAttendance(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-30'], [
    { work_date: '2026-11-02', status: 'present', check_in_at: new Date(), late_minutes: 0 },
    { work_date: '2026-11-03', status: 'present', check_in_at: new Date(), late_minutes: 15 },
    { work_date: '2026-11-04', status: 'sick', check_in_at: null, late_minutes: 0 },
  ], '2026-11-26');
  assert.deepEqual(s, { scheduled: 4, present: 2, leave: 1, absent: 0, late: 1 });
});

test('requirements for Indonesian and foreign staff', () => {
  const base: RequirementInput = {
    nationality: 'Indonesian', nik: '5202011234567890', npwp: null, ptkp_status: 'TK/0', bpjs_kesehatan_number: '0001', bpjs_ketenagakerjaan_number: null,
    bank_account_number: '123', emergency_phone: '081', passport_number: null, passport_expiry: null, visa_number: null, visa_expiry: null,
    work_permit_number: null, work_permit_expiry: null, str_number: 'STR1', str_expiry: '2026-12-10', sip_number: null, sip_expiry: null,
    contract_end_date: null, employment_type: 'permanent', clinical: true, documentKinds: ['cv', 'ktp'],
  };
  const r = Object.fromEntries(requirements(base, '2026-11-26').map((x) => [x.label, x.state]));
  assert.equal(r['NIK (16 digits)'], 'ok');
  assert.equal(r['NPWP (tax number)'], 'ok'); // NIK doubles as NPWP
  assert.equal(r['BPJS Ketenagakerjaan number'], 'missing');
  assert.equal(r['Signed employment contract on file'], 'missing');
  assert.equal(r['STR (professional registration)'], 'expiring');
  assert.equal(r['SIP (licence to practise here)'], 'missing');
  assert.equal(r['Passport'], undefined);
  const f = Object.fromEntries(requirements({ ...base, nationality: 'Australian', nik: null, passport_number: 'PA1', passport_expiry: '2030-01-01', visa_number: 'K1', visa_expiry: '2026-11-01', clinical: false }, '2026-11-26').map((x) => [x.label, x.state]));
  assert.equal(f['Passport'], 'ok');
  assert.equal(f['Visa / KITAS'], 'expired');
  assert.equal(f['Work permit'], 'missing');
  assert.equal(f['NIK (16 digits)'], undefined);
  assert.equal(f['NPWP (tax number)'], 'missing');
});
