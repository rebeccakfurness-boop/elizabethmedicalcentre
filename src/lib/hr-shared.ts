// Pure HR logic (no database): payroll maths, attendance rules and staff-card requirements.
// Rates and caps come from HR settings so they can be updated when regulations change.

export type EmploymentType = 'permanent' | 'contract' | 'probation' | 'part_time' | 'casual' | 'intern';
export type EmployeeStatus = 'active' | 'on_leave' | 'terminated';
export type Ptkp = 'TK/0' | 'TK/1' | 'TK/2' | 'TK/3' | 'K/0' | 'K/1' | 'K/2' | 'K/3';
export type Stage = 'applied' | 'screening' | 'interview' | 'offer' | 'hired' | 'rejected';
export type AttendanceStatus = 'present' | 'leave' | 'sick' | 'holiday' | 'absent';

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  permanent: 'Permanent (PKWTT)',
  contract: 'Fixed-term contract (PKWT)',
  probation: 'Probation',
  part_time: 'Part-time',
  casual: 'Casual / daily',
  intern: 'Intern',
};
export const EMPLOYEE_STATUS_LABELS: Record<EmployeeStatus, string> = { active: 'Active', on_leave: 'On leave', terminated: 'Left' };
export const PTKP_OPTIONS: Ptkp[] = ['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3'];
export const PTKP_LABELS: Record<Ptkp, string> = {
  'TK/0': 'TK/0 – single, no dependants',
  'TK/1': 'TK/1 – single, 1 dependant',
  'TK/2': 'TK/2 – single, 2 dependants',
  'TK/3': 'TK/3 – single, 3 dependants',
  'K/0': 'K/0 – married, no dependants',
  'K/1': 'K/1 – married, 1 dependant',
  'K/2': 'K/2 – married, 2 dependants',
  'K/3': 'K/3 – married, 3 dependants',
};
export const STAGES: Stage[] = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];
export const STAGE_LABELS: Record<Stage, string> = {
  applied: 'Applied',
  screening: 'Screening',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  rejected: 'Not progressing',
};
export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = { present: 'Present', leave: 'Leave', sick: 'Sick', holiday: 'Holiday', absent: 'Absent' };

export const DOCUMENT_KINDS = {
  cv: 'CV / résumé',
  ktp: 'KTP (ID card)',
  npwp: 'NPWP card',
  kk: 'Kartu Keluarga',
  bpjs_kesehatan: 'BPJS Kesehatan card',
  bpjs_tk: 'BPJS Ketenagakerjaan card',
  contract: 'Employment contract',
  passport: 'Passport',
  visa: 'Visa / KITAS / KITAP',
  work_permit: 'Work permit (RPTKA / notification)',
  str: 'STR (registration)',
  sip: 'SIP (practice licence)',
  certificate: 'Certificate / training (BLS, ACLS…)',
  diploma: 'Diploma / degree',
  other: 'Other',
} as const;
export type DocumentKind = keyof typeof DOCUMENT_KINDS;

/** PPh 21 TER category (PP 58/2023) from PTKP status. */
export function terCategory(ptkp: string | null | undefined): 'A' | 'B' | 'C' | null {
  if (!ptkp) return null;
  if (['TK/0', 'TK/1', 'K/0'].includes(ptkp)) return 'A';
  if (['TK/2', 'TK/3', 'K/1', 'K/2'].includes(ptkp)) return 'B';
  if (ptkp === 'K/3') return 'C';
  return null;
}

export function isForeign(nationality: string | null | undefined): boolean {
  const n = (nationality ?? '').trim().toLowerCase();
  return !!n && !n.startsWith('indonesia') && n !== 'wni';
}

// ---------- Payroll ----------

export interface PayRates {
  bpjs_kes_employer_pct: number;
  bpjs_kes_employee_pct: number;
  bpjs_kes_wage_cap: number;
  jht_employer_pct: number;
  jht_employee_pct: number;
  jkk_employer_pct: number;
  jkm_employer_pct: number;
  jp_employer_pct: number;
  jp_employee_pct: number;
  jp_wage_cap: number;
}

export interface Enrolment {
  bpjs_kesehatan: boolean;
  bpjs_jht: boolean;
  bpjs_jkk_jkm: boolean;
  bpjs_jp: boolean;
}

export interface PayLine {
  kind: 'earning' | 'deduction';
  label: string;
  amount: number;
  /** Counts towards PPh 21 gross. */
  taxable: boolean;
  /** Counts towards the BPJS wage (basic salary + fixed allowances). */
  bpjs_base: boolean;
}

export interface PayslipTotals {
  gross: number;
  bpjsWage: number;
  employeeBpjs: { label: string; amount: number }[];
  employerBpjs: { label: string; amount: number; taxable: boolean }[];
  taxableGross: number;
  pph21: number;
  deductions: number;
  net: number;
  employerCost: number;
}

const pct = (base: number, rate: number) => Math.round((base * rate) / 100);

/**
 * Monthly payslip totals. BPJS contributions follow the rates and wage caps in HR settings.
 * PPh 21 uses the TER method: gross taxable income (taxable earnings plus employer-paid
 * JKK, JKM and BPJS Kesehatan) times the employee's TER rate. Employer JHT and JP are not taxable.
 */
export function computePayslip(lines: PayLine[], enrol: Enrolment, rates: PayRates, terRatePct: number, pph21Override: number | null = null): PayslipTotals {
  const earnings = lines.filter((l) => l.kind === 'earning');
  const gross = earnings.reduce((s, l) => s + l.amount, 0);
  const bpjsWage = earnings.filter((l) => l.bpjs_base).reduce((s, l) => s + l.amount, 0);
  const kesWage = Math.min(bpjsWage, rates.bpjs_kes_wage_cap);
  const jpWage = Math.min(bpjsWage, rates.jp_wage_cap);

  const employeeBpjs: PayslipTotals['employeeBpjs'] = [];
  const employerBpjs: PayslipTotals['employerBpjs'] = [];
  if (enrol.bpjs_kesehatan) {
    employeeBpjs.push({ label: `BPJS Kesehatan (${rates.bpjs_kes_employee_pct}%)`, amount: pct(kesWage, rates.bpjs_kes_employee_pct) });
    employerBpjs.push({ label: `BPJS Kesehatan (${rates.bpjs_kes_employer_pct}%)`, amount: pct(kesWage, rates.bpjs_kes_employer_pct), taxable: true });
  }
  if (enrol.bpjs_jht) {
    employeeBpjs.push({ label: `BPJS JHT (${rates.jht_employee_pct}%)`, amount: pct(bpjsWage, rates.jht_employee_pct) });
    employerBpjs.push({ label: `BPJS JHT (${rates.jht_employer_pct}%)`, amount: pct(bpjsWage, rates.jht_employer_pct), taxable: false });
  }
  if (enrol.bpjs_jkk_jkm) {
    employerBpjs.push({ label: `BPJS JKK (${rates.jkk_employer_pct}%)`, amount: pct(bpjsWage, rates.jkk_employer_pct), taxable: true });
    employerBpjs.push({ label: `BPJS JKM (${rates.jkm_employer_pct}%)`, amount: pct(bpjsWage, rates.jkm_employer_pct), taxable: true });
  }
  if (enrol.bpjs_jp) {
    employeeBpjs.push({ label: `BPJS JP (${rates.jp_employee_pct}%)`, amount: pct(jpWage, rates.jp_employee_pct) });
    employerBpjs.push({ label: `BPJS JP (${rates.jp_employer_pct}%)`, amount: pct(jpWage, rates.jp_employer_pct), taxable: false });
  }

  const taxableGross =
    earnings.filter((l) => l.taxable).reduce((s, l) => s + l.amount, 0) + employerBpjs.filter((b) => b.taxable).reduce((s, b) => s + b.amount, 0);
  const pph21 = pph21Override != null ? Math.max(0, Math.round(pph21Override)) : Math.floor((taxableGross * terRatePct) / 100);
  const deductions = lines.filter((l) => l.kind === 'deduction').reduce((s, l) => s + l.amount, 0);
  const employeeTotal = employeeBpjs.reduce((s, b) => s + b.amount, 0);
  const employerTotal = employerBpjs.reduce((s, b) => s + b.amount, 0);
  return {
    gross,
    bpjsWage,
    employeeBpjs,
    employerBpjs,
    taxableGross,
    pph21,
    deductions,
    net: gross - employeeTotal - pph21 - deductions,
    employerCost: gross + employerTotal,
  };
}

// ---------- Attendance ----------

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Clinic-time HH:MM of an instant (WITA, UTC+8). */
export function clinicTime(d: Date): string {
  return new Date(d.getTime() + 8 * 3600000).toISOString().slice(11, 16);
}

/** Minutes after the shift start, or 0 if within the grace period. */
export function lateMinutes(checkIn: Date, shiftStart: string, graceMinutes: number): number {
  const late = toMin(clinicTime(checkIn)) - toMin(shiftStart);
  return late > graceMinutes ? late : 0;
}

/** Straight-line distance in metres between two points. */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const rad = (x: number) => (x * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

/** Every date of a 'YYYY-MM' month. */
export function monthDates(period: string): string[] {
  const [y, m] = period.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${period}-${String(i + 1).padStart(2, '0')}`);
}

export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Work days in a month for someone, within their employment dates and excluding clinic closures. */
export function scheduledDays(period: string, workDays: number[], opts: { start?: string | null; end?: string | null; closed?: string[] } = {}): string[] {
  return monthDates(period).filter(
    (d) => workDays.includes(weekdayOf(d)) && (!opts.start || d >= opts.start) && (!opts.end || d <= opts.end) && !(opts.closed ?? []).includes(d)
  );
}

export interface AttendanceRecord {
  work_date: string;
  status: AttendanceStatus;
  check_in_at: Date | null;
  late_minutes: number;
}

/** Month summary for a payslip; days in the future aren't counted as absent. */
export function summariseAttendance(scheduled: string[], records: AttendanceRecord[], today: string) {
  const byDate = new Map(records.map((r) => [r.work_date, r]));
  let present = 0;
  let leave = 0;
  let absent = 0;
  let late = 0;
  for (const d of scheduled) {
    const r = byDate.get(d);
    if (r && r.status === 'present' && r.check_in_at) {
      present++;
      if (r.late_minutes > 0) late++;
    } else if (r && ['leave', 'sick', 'holiday'].includes(r.status)) leave++;
    else if (d < today) absent++;
  }
  return { scheduled: scheduled.length, present, leave, absent, late };
}

// ---------- Staff-card requirements ----------

export type RequirementState = 'ok' | 'missing' | 'expiring' | 'expired';

export interface RequirementInput {
  nationality: string | null;
  nik: string | null;
  npwp: string | null;
  ptkp_status: string | null;
  bpjs_kesehatan_number: string | null;
  bpjs_ketenagakerjaan_number: string | null;
  bank_account_number: string | null;
  emergency_phone: string | null;
  passport_number: string | null;
  passport_expiry: string | null;
  visa_number: string | null;
  visa_expiry: string | null;
  work_permit_number: string | null;
  work_permit_expiry: string | null;
  str_number: string | null;
  str_expiry: string | null;
  sip_number: string | null;
  sip_expiry: string | null;
  contract_end_date: string | null;
  employment_type: string;
  clinical: boolean;
  documentKinds: string[];
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

function expiryState(date: string | null, today: string, warnDays: number): { state: RequirementState; detail?: string } {
  if (!date) return { state: 'ok' };
  const d = daysBetween(today, date);
  if (d < 0) return { state: 'expired', detail: `expired ${date}` };
  if (d <= warnDays) return { state: 'expiring', detail: `expires ${date} (${d} days)` };
  return { state: 'ok', detail: `until ${date}` };
}

/** What's missing or expiring on a staff card, for HR and the staff member to fix. */
export function requirements(e: RequirementInput, today: string, warnDays = 60): { label: string; state: RequirementState; detail?: string }[] {
  const out: { label: string; state: RequirementState; detail?: string }[] = [];
  const has = (v: string | null) => !!v && v.trim() !== '';
  const doc = (k: string) => e.documentKinds.includes(k);
  const need = (label: string, ok: boolean, detail?: string) => out.push({ label, state: ok ? 'ok' : 'missing', detail });
  const expiring = (label: string, number: string | null, expiry: string | null) => {
    if (!has(number)) return out.push({ label, state: 'missing' });
    if (!expiry) return out.push({ label, state: 'missing', detail: 'no expiry date recorded' });
    out.push({ label, ...expiryState(expiry, today, warnDays) });
  };
  const foreign = isForeign(e.nationality);

  need('CV on file', doc('cv'));
  need('Signed employment contract on file', doc('contract'));
  if (e.employment_type === 'contract' || e.employment_type === 'probation') {
    out.push({ label: 'Contract end date', ...(e.contract_end_date ? expiryState(e.contract_end_date, today, warnDays) : { state: 'missing' as const }) });
  }
  if (foreign) {
    expiring('Passport', e.passport_number, e.passport_expiry);
    expiring('Visa / KITAS', e.visa_number, e.visa_expiry);
    expiring('Work permit', e.work_permit_number, e.work_permit_expiry);
  } else {
    need('NIK (16 digits)', has(e.nik) && /^\d{16}$/.test(e.nik!.replace(/\s/g, '')), has(e.nik) && !/^\d{16}$/.test(e.nik!.replace(/\s/g, '')) ? 'should be 16 digits' : undefined);
    need('KTP copy on file', doc('ktp'));
  }
  need('NPWP (tax number)', has(e.npwp) || (!foreign && has(e.nik)), !has(e.npwp) && !foreign && has(e.nik) ? 'NIK is used as NPWP' : undefined);
  need('PTKP status (for PPh 21)', has(e.ptkp_status));
  need('BPJS Kesehatan number', has(e.bpjs_kesehatan_number));
  need('BPJS Ketenagakerjaan number', has(e.bpjs_ketenagakerjaan_number));
  need('Bank account for salary', has(e.bank_account_number));
  need('Emergency contact', has(e.emergency_phone));
  if (e.clinical) {
    expiring('STR (professional registration)', e.str_number, e.str_expiry);
    expiring('SIP (licence to practise here)', e.sip_number, e.sip_expiry);
  }
  return out;
}
