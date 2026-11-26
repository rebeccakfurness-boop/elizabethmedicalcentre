// The staff card's fields, grouped into sections. One list drives the HR forms, the staff
// self-service forms, validation and the change log.

import { EMPLOYEE_STATUS_LABELS, EMPLOYMENT_TYPE_LABELS, PTKP_LABELS, PTKP_OPTIONS } from '@/lib/hr-shared';

export type FieldType = 'text' | 'email' | 'tel' | 'date' | 'time' | 'textarea' | 'select' | 'money' | 'percent' | 'bool' | 'days';

export interface HrField {
  name: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  hint?: string;
  required?: boolean;
}

export interface HrSection {
  key: string;
  title: string;
  /** Staff can update this section on their own card. */
  self: boolean;
  /** Only users with the payroll permission can see or change it. */
  payroll?: boolean;
  /** Only shown for non-Indonesian staff, or clinical staff. */
  when?: 'foreign' | 'clinical';
  intro?: string;
  fields: HrField[];
}

const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));

export const HR_SECTIONS: HrSection[] = [
  {
    key: 'job',
    title: 'Job and contract',
    self: false,
    fields: [
      { name: 'full_name', label: 'Full legal name', type: 'text', required: true },
      { name: 'job_title', label: 'Job title', type: 'text' },
      { name: 'department', label: 'Department', type: 'text' },
      { name: 'employment_type', label: 'Employment type', type: 'select', options: opts(EMPLOYMENT_TYPE_LABELS) },
      { name: 'status', label: 'Status', type: 'select', options: opts(EMPLOYEE_STATUS_LABELS) },
      { name: 'start_date', label: 'Start date', type: 'date' },
      { name: 'probation_end_date', label: 'Probation ends', type: 'date' },
      { name: 'contract_end_date', label: 'Contract ends', type: 'date' },
      { name: 'end_date', label: 'Last day (if leaving)', type: 'date' },
      { name: 'shift_start', label: 'Usual start time', type: 'time' },
      { name: 'shift_end', label: 'Usual finish time', type: 'time' },
      { name: 'work_days', label: 'Work days', type: 'days' },
      { name: 'hr_notes', label: 'HR notes (not shown to the staff member)', type: 'textarea' },
    ],
  },
  {
    key: 'personal',
    title: 'Personal details',
    self: true,
    fields: [
      { name: 'preferred_name', label: 'Preferred name', type: 'text' },
      { name: 'date_of_birth', label: 'Date of birth', type: 'date' },
      { name: 'gender', label: 'Gender', type: 'select', options: opts({ female: 'Female', male: 'Male', other: 'Other / prefer not to say' }) },
      { name: 'nationality', label: 'Nationality', type: 'text', required: true },
      { name: 'religion', label: 'Religion (for THR timing, optional)', type: 'text' },
      { name: 'personal_email', label: 'Personal email (payslips are sent here)', type: 'email' },
      { name: 'phone', label: 'Phone / WhatsApp', type: 'tel' },
      { name: 'address', label: 'Home address', type: 'textarea' },
    ],
  },
  {
    key: 'emergency',
    title: 'Emergency contact',
    self: true,
    fields: [
      { name: 'emergency_name', label: 'Name', type: 'text' },
      { name: 'emergency_relationship', label: 'Relationship', type: 'text' },
      { name: 'emergency_phone', label: 'Phone', type: 'tel' },
    ],
  },
  {
    key: 'identity',
    title: 'ID and tax',
    self: true,
    intro: 'NIK is on the KTP. Since 2024 the NIK also works as the NPWP for Indonesian citizens.',
    fields: [
      { name: 'nik', label: 'NIK (16 digits)', type: 'text' },
      { name: 'npwp', label: 'NPWP (tax number)', type: 'text' },
      {
        name: 'ptkp_status',
        label: 'PTKP status (marital status and dependants, for PPh 21)',
        type: 'select',
        options: PTKP_OPTIONS.map((p) => ({ value: p, label: PTKP_LABELS[p] })),
      },
    ],
  },
  {
    key: 'bpjs',
    title: 'BPJS',
    self: true,
    fields: [
      { name: 'bpjs_kesehatan_number', label: 'BPJS Kesehatan number', type: 'text' },
      { name: 'bpjs_ketenagakerjaan_number', label: 'BPJS Ketenagakerjaan number', type: 'text' },
    ],
  },
  {
    key: 'bank',
    title: 'Bank account for salary',
    self: true,
    fields: [
      { name: 'bank_name', label: 'Bank', type: 'text' },
      { name: 'bank_account_name', label: 'Account name', type: 'text' },
      { name: 'bank_account_number', label: 'Account number', type: 'text' },
    ],
  },
  {
    key: 'foreign',
    title: 'Passport, visa and work permit',
    self: true,
    when: 'foreign',
    fields: [
      { name: 'passport_number', label: 'Passport number', type: 'text' },
      { name: 'passport_country', label: 'Issuing country', type: 'text' },
      { name: 'passport_expiry', label: 'Passport expiry', type: 'date' },
      { name: 'visa_type', label: 'Visa type (e.g. KITAS work, KITAP)', type: 'text' },
      { name: 'visa_number', label: 'Visa / KITAS number', type: 'text' },
      { name: 'visa_expiry', label: 'Visa / KITAS expiry', type: 'date' },
      { name: 'work_permit_number', label: 'Work permit (RPTKA / notification) number', type: 'text' },
      { name: 'work_permit_expiry', label: 'Work permit expiry', type: 'date' },
    ],
  },
  {
    key: 'licences',
    title: 'Professional registration',
    self: true,
    when: 'clinical',
    fields: [
      { name: 'str_number', label: 'STR number', type: 'text' },
      { name: 'str_expiry', label: 'STR valid until', type: 'date' },
      { name: 'sip_number', label: 'SIP number (for this clinic)', type: 'text' },
      { name: 'sip_expiry', label: 'SIP valid until', type: 'date' },
    ],
  },
  {
    key: 'pay',
    title: 'Pay',
    self: false,
    payroll: true,
    intro:
      'PPh 21 TER rate: look up the monthly rate for the staff member’s TER category (from their PTKP) and expected gross in the DJP TER table (PP 58/2023), and check it with your accountant. It can also be overridden on each payslip.',
    fields: [
      { name: 'base_salary', label: 'Basic monthly salary (Rp)', type: 'money' },
      { name: 'pph21_ter_rate', label: 'PPh 21 TER rate (%)', type: 'percent' },
      { name: 'bpjs_kesehatan', label: 'BPJS Kesehatan', type: 'bool' },
      { name: 'bpjs_jht', label: 'BPJS JHT (old-age savings)', type: 'bool' },
      { name: 'bpjs_jkk_jkm', label: 'BPJS JKK and JKM (accident and death)', type: 'bool' },
      { name: 'bpjs_jp', label: 'BPJS JP (pension)', type: 'bool', hint: 'Not for foreign workers.' },
    ],
  },
];

export const SECTIONS_BY_KEY = new Map(HR_SECTIONS.map((s) => [s.key, s]));

/** Reads, tidies and validates one section of the form. Returns values to store, or an error. */
export function readSection(section: HrSection, get: (name: string) => string | null, has: (name: string) => boolean, getAll: (name: string) => string[]):
  | { values: Record<string, unknown> }
  | { error: string } {
  const values: Record<string, unknown> = {};
  for (const f of section.fields) {
    const raw = get(f.name)?.trim() ?? '';
    if (f.required && !raw) return { error: `${f.label} is required.` };
    switch (f.type) {
      case 'bool':
        values[f.name] = has(f.name);
        break;
      case 'days': {
        const days = [...new Set(getAll(f.name).map(Number).filter((d) => d >= 0 && d <= 6))].sort();
        values[f.name] = days;
        break;
      }
      case 'money': {
        const n = Number(raw.replace(/[^\d]/g, '') || '0');
        values[f.name] = Math.max(0, n);
        break;
      }
      case 'percent': {
        const n = Number(raw.replace(',', '.') || '0');
        if (Number.isNaN(n) || n < 0 || n > 35) return { error: `${f.label} must be between 0 and 35.` };
        values[f.name] = n;
        break;
      }
      case 'date':
        if (raw && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { error: `${f.label}: use a valid date.` };
        values[f.name] = raw || null;
        break;
      case 'time':
        if (raw && !/^\d{2}:\d{2}$/.test(raw)) return { error: `${f.label}: use a time like 08:00.` };
        values[f.name] = raw || (f.name === 'shift_start' ? '08:00' : '17:00');
        break;
      case 'email':
        if (raw && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw)) return { error: `${f.label}: that email address doesn’t look right.` };
        values[f.name] = raw ? raw.toLowerCase() : null;
        break;
      case 'select':
        if (raw && f.options && !f.options.some((o) => o.value === raw)) return { error: `Choose a valid ${f.label.toLowerCase()}.` };
        values[f.name] = raw || null;
        break;
      default:
        values[f.name] = raw || null;
    }
  }
  if ('nik' in values && values.nik) {
    const nik = String(values.nik).replace(/\s/g, '');
    if (!/^\d{16}$/.test(nik)) return { error: 'NIK must be 16 digits.' };
    values.nik = nik;
  }
  if ('npwp' in values && values.npwp) {
    const digits = String(values.npwp).replace(/\D/g, '');
    if (digits.length !== 15 && digits.length !== 16) return { error: 'NPWP must be 15 or 16 digits.' };
  }
  return { values };
}
