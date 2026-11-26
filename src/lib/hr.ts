import 'server-only';
import { query, sql } from '@/lib/db';
import { todayISO } from '@/lib/format';
import {
  requirements,
  type AttendanceStatus,
  type EmployeeStatus,
  type EmploymentType,
  type PayRates,
  type Stage,
} from '@/lib/hr-shared';

export interface HrSettings extends PayRates {
  company_npwp: string | null;
  hr_notify_email: string | null;
  late_grace_minutes: number;
  attendance_radius_m: number;
  payslip_note: string | null;
}

export async function getHrSettings(): Promise<HrSettings> {
  return (await sql<HrSettings>`SELECT * FROM hr_settings WHERE id = 1`)[0];
}

export interface Employee {
  id: number;
  employee_number: string;
  user_id: number | null;
  login_email: string | null;
  login_active: boolean | null;
  clinical_role: string | null;
  full_name: string;
  preferred_name: string | null;
  job_title: string | null;
  department: string | null;
  employment_type: EmploymentType;
  status: EmployeeStatus;
  start_date: string | null;
  probation_end_date: string | null;
  contract_end_date: string | null;
  end_date: string | null;
  date_of_birth: string | null;
  gender: string | null;
  nationality: string;
  religion: string | null;
  personal_email: string | null;
  phone: string | null;
  address: string | null;
  emergency_name: string | null;
  emergency_relationship: string | null;
  emergency_phone: string | null;
  nik: string | null;
  npwp: string | null;
  ptkp_status: string | null;
  bpjs_kesehatan_number: string | null;
  bpjs_ketenagakerjaan_number: string | null;
  bank_name: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  passport_number: string | null;
  passport_country: string | null;
  passport_expiry: string | null;
  visa_type: string | null;
  visa_number: string | null;
  visa_expiry: string | null;
  work_permit_number: string | null;
  work_permit_expiry: string | null;
  str_number: string | null;
  str_expiry: string | null;
  sip_number: string | null;
  sip_expiry: string | null;
  shift_start: string;
  shift_end: string;
  work_days: number[];
  base_salary: number;
  pph21_ter_rate: number;
  bpjs_kesehatan: boolean;
  bpjs_jht: boolean;
  bpjs_jkk_jkm: boolean;
  bpjs_jp: boolean;
  hr_notes: string | null;
  self_updated_at: Date | null;
  created_at: Date;
}

const EMPLOYEE_SELECT = `
  SELECT e.*, u.email AS login_email, u.is_active AS login_active, u.clinical_role
  FROM employees e LEFT JOIN users u ON u.id = e.user_id`;

export async function listEmployees(status: 'current' | 'all' = 'current'): Promise<Employee[]> {
  return query<Employee>(
    `${EMPLOYEE_SELECT} ${status === 'current' ? `WHERE e.status <> 'terminated'` : ''} ORDER BY e.status = 'terminated', e.full_name`
  );
}

export async function getEmployee(id: number): Promise<Employee | null> {
  return (await query<Employee>(`${EMPLOYEE_SELECT} WHERE e.id = $1`, [id]))[0] ?? null;
}

export async function getEmployeeByUser(userId: number): Promise<Employee | null> {
  return (await query<Employee>(`${EMPLOYEE_SELECT} WHERE e.user_id = $1`, [userId]))[0] ?? null;
}

export interface PayItem {
  id: number;
  employee_id: number;
  kind: 'earning' | 'deduction';
  label: string;
  amount: number;
  taxable: boolean;
  fixed: boolean;
}

export async function getPayItems(employeeId: number): Promise<PayItem[]> {
  return sql<PayItem>`SELECT * FROM employee_pay_items WHERE employee_id = ${employeeId} ORDER BY kind, id`;
}

export interface EmployeeDocument {
  id: number;
  employee_id: number;
  kind: string;
  label: string | null;
  file_id: number;
  file_name: string;
  expiry_date: string | null;
  uploaded_by_name: string | null;
  created_at: Date;
}

export async function getDocuments(employeeId: number): Promise<EmployeeDocument[]> {
  return sql<EmployeeDocument>`
    SELECT d.*, f.file_name, u.name AS uploaded_by_name FROM employee_documents d
    JOIN files f ON f.id = d.file_id LEFT JOIN users u ON u.id = d.uploaded_by
    WHERE d.employee_id = ${employeeId} ORDER BY d.created_at DESC`;
}

export async function getChanges(employeeId: number) {
  return sql<{ id: number; fields: string[]; by_self: boolean; created_at: Date; user_name: string | null }>`
    SELECT c.id, c.fields, c.by_self, c.created_at, u.name AS user_name FROM employee_changes c LEFT JOIN users u ON u.id = c.user_id
    WHERE c.employee_id = ${employeeId} ORDER BY c.created_at DESC LIMIT 50`;
}

const CLINICAL_TITLE = /doctor|dokter|nurse|perawat|midwife|bidan|pharmac|apoteker|physician|gp\b/i;

export function isClinicalEmployee(e: Pick<Employee, 'clinical_role' | 'job_title'>): boolean {
  return !!e.clinical_role || CLINICAL_TITLE.test(e.job_title ?? '');
}

export function requirementsFor(e: Employee, docs: Pick<EmployeeDocument, 'kind'>[]) {
  return requirements({ ...e, clinical: isClinicalEmployee(e), documentKinds: docs.map((d) => d.kind) }, todayISO());
}

/** Everything missing or expiring across current staff, for the HR overview. */
export async function getRequirementAlerts() {
  const employees = await listEmployees('current');
  const docs = await sql<{ employee_id: number; kind: string }>`SELECT employee_id, kind FROM employee_documents`;
  return employees
    .map((e) => ({ employee: e, issues: requirementsFor(e, docs.filter((d) => d.employee_id === e.id)).filter((r) => r.state !== 'ok') }))
    .filter((x) => x.issues.length);
}

// ---------- Attendance ----------

export interface AttendanceRow {
  id: number;
  employee_id: number;
  work_date: string;
  status: AttendanceStatus;
  check_in_at: Date | null;
  check_out_at: Date | null;
  late_minutes: number;
  check_in_distance_m: number | null;
  check_out_distance_m: number | null;
  note: string | null;
  edited_by_name: string | null;
  edited_at: Date | null;
}

const ATT_SELECT = `SELECT a.*, u.name AS edited_by_name FROM attendance a LEFT JOIN users u ON u.id = a.edited_by`;

export async function getAttendance(employeeId: number, from: string, to: string): Promise<AttendanceRow[]> {
  return query<AttendanceRow>(`${ATT_SELECT} WHERE a.employee_id = $1 AND a.work_date BETWEEN $2 AND $3 ORDER BY a.work_date DESC`, [employeeId, from, to]);
}

export async function getAttendanceRange(from: string, to: string): Promise<AttendanceRow[]> {
  return query<AttendanceRow>(`${ATT_SELECT} WHERE a.work_date BETWEEN $1 AND $2 ORDER BY a.work_date`, [from, to]);
}

export async function getTodayAttendance(employeeId: number): Promise<AttendanceRow | null> {
  return (await query<AttendanceRow>(`${ATT_SELECT} WHERE a.employee_id = $1 AND a.work_date = $2`, [employeeId, todayISO()]))[0] ?? null;
}

export async function closedDates(from: string, to: string): Promise<string[]> {
  return (await sql<{ d: string }>`SELECT closed_date AS d FROM booking_closures WHERE closed_date BETWEEN ${from} AND ${to}`).map((r) => r.d);
}

// ---------- Payroll ----------

export interface PayrollRun {
  id: number;
  period: string;
  pay_date: string | null;
  status: 'draft' | 'finalised' | 'paid';
  notes: string | null;
  finalised_at: Date | null;
  paid_at: Date | null;
  created_at: Date;
  payslip_count: number;
  total_net: number;
  total_gross: number;
  total_employer_bpjs: number;
  total_pph21: number;
}

const RUN_SELECT = `
  SELECT r.*,
    (SELECT COUNT(*)::int FROM payslips p WHERE p.run_id = r.id) AS payslip_count,
    COALESCE((SELECT SUM(net) FROM payslips p WHERE p.run_id = r.id), 0)::float AS total_net,
    COALESCE((SELECT SUM(gross) FROM payslips p WHERE p.run_id = r.id), 0)::float AS total_gross,
    COALESCE((SELECT SUM(employer_bpjs) FROM payslips p WHERE p.run_id = r.id), 0)::float AS total_employer_bpjs,
    COALESCE((SELECT SUM(pph21) FROM payslips p WHERE p.run_id = r.id), 0)::float AS total_pph21
  FROM payroll_runs r`;

export async function listRuns(): Promise<PayrollRun[]> {
  return query<PayrollRun>(`${RUN_SELECT} ORDER BY r.period DESC`);
}

export async function getRun(id: number): Promise<PayrollRun | null> {
  return (await query<PayrollRun>(`${RUN_SELECT} WHERE r.id = $1`, [id]))[0] ?? null;
}

export interface Payslip {
  id: number;
  run_id: number;
  period: string;
  run_status: PayrollRun['status'];
  pay_date: string | null;
  employee_id: number;
  employee_name: string;
  employee_number: string;
  job_title: string | null;
  nik: string | null;
  npwp: string | null;
  ptkp_status: string | null;
  bank_name: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  days_scheduled: number;
  days_present: number;
  days_leave: number;
  days_absent: number;
  late_count: number;
  pph21_ter_rate: number;
  pph21_override: number | null;
  gross: number;
  taxable_gross: number;
  pph21: number;
  employee_bpjs: number;
  employer_bpjs: number;
  deductions: number;
  net: number;
  emailed_at: Date | null;
  emailed_to: string | null;
  personal_email: string | null;
}

const PAYSLIP_SELECT = `
  SELECT p.*, r.period, r.status AS run_status, r.pay_date, e.personal_email
  FROM payslips p JOIN payroll_runs r ON r.id = p.run_id JOIN employees e ON e.id = p.employee_id`;

export async function getRunPayslips(runId: number): Promise<Payslip[]> {
  return query<Payslip>(`${PAYSLIP_SELECT} WHERE p.run_id = $1 ORDER BY p.employee_name`, [runId]);
}

export async function getPayslip(id: number): Promise<Payslip | null> {
  return (await query<Payslip>(`${PAYSLIP_SELECT} WHERE p.id = $1`, [id]))[0] ?? null;
}

/** Staff see only payslips from finalised or paid runs. */
export async function getEmployeePayslips(employeeId: number, includeDrafts = false): Promise<Payslip[]> {
  return query<Payslip>(
    `${PAYSLIP_SELECT} WHERE p.employee_id = $1 ${includeDrafts ? '' : `AND r.status <> 'draft'`} ORDER BY r.period DESC`,
    [employeeId]
  );
}

export interface PayslipLine {
  id: number;
  payslip_id: number;
  kind: 'earning' | 'deduction' | 'bpjs_employee' | 'bpjs_employer' | 'tax';
  label: string;
  amount: number;
  taxable: boolean;
  bpjs_base: boolean;
  auto: boolean;
  sort_order: number;
}

export async function getPayslipLines(payslipIds: number[]): Promise<PayslipLine[]> {
  if (!payslipIds.length) return [];
  return sql<PayslipLine>`SELECT * FROM payslip_lines WHERE payslip_id = ANY(${payslipIds}) ORDER BY payslip_id, sort_order, id`;
}

// ---------- Recruitment ----------

export interface JobOpening {
  id: number;
  title: string;
  department: string | null;
  employment_type: string | null;
  location: string | null;
  description: string | null;
  requirements: string | null;
  status: 'open' | 'on_hold' | 'closed';
  published: boolean;
  created_at: Date;
  applicant_count: number;
}

export async function listOpenings(onlyPublic = false): Promise<JobOpening[]> {
  return query<JobOpening>(
    `SELECT o.*, (SELECT COUNT(*)::int FROM applicants a WHERE a.opening_id = o.id) AS applicant_count FROM job_openings o
     ${onlyPublic ? `WHERE o.status = 'open' AND o.published` : ''} ORDER BY o.status = 'closed', o.created_at DESC`
  );
}

export async function getOpening(id: number): Promise<JobOpening | null> {
  return (
    await query<JobOpening>(`SELECT o.*, (SELECT COUNT(*)::int FROM applicants a WHERE a.opening_id = o.id) AS applicant_count FROM job_openings o WHERE o.id = $1`, [id])
  )[0] ?? null;
}

export interface Applicant {
  id: number;
  opening_id: number | null;
  opening_title: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  nationality: string | null;
  source: string;
  cover_note: string | null;
  cv_file_id: number | null;
  stage: Stage;
  position: number;
  rating: number | null;
  interview_at: Date | null;
  employee_id: number | null;
  created_at: Date;
  updated_at: Date;
  comment_count: number;
}

const APPLICANT_SELECT = `
  SELECT a.*, o.title AS opening_title,
    (SELECT COUNT(*)::int FROM applicant_activity x WHERE x.applicant_id = a.id AND x.kind = 'comment') AS comment_count
  FROM applicants a LEFT JOIN job_openings o ON o.id = a.opening_id`;

export async function listApplicants(openingId?: number): Promise<Applicant[]> {
  return openingId
    ? query<Applicant>(`${APPLICANT_SELECT} WHERE a.opening_id = $1 ORDER BY a.position, a.created_at`, [openingId])
    : query<Applicant>(`${APPLICANT_SELECT} ORDER BY a.position, a.created_at`);
}

export async function getApplicant(id: number): Promise<Applicant | null> {
  return (await query<Applicant>(`${APPLICANT_SELECT} WHERE a.id = $1`, [id]))[0] ?? null;
}

export async function getApplicantActivity(id: number) {
  return sql<{ id: number; kind: 'comment' | 'event'; body: string; created_at: Date; user_name: string | null }>`
    SELECT x.id, x.kind, x.body, x.created_at, u.name AS user_name FROM applicant_activity x LEFT JOIN users u ON u.id = x.user_id
    WHERE x.applicant_id = ${id} ORDER BY x.created_at DESC, x.id DESC`;
}
