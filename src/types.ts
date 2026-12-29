export type Role = 'medica' | 'secretaria'

export type ThemeMode = 'light' | 'dark'

export type ColorPalette = 'petroleo' | 'morado' | 'verde' | 'rosa'

export type AppointmentStatus =
  | 'Programado'
  | 'Confirmado'
  | 'En espera'
  | 'Atendido'
  | 'Finalizado'
  | 'Ausente'

export interface Permissions {
  manageAgenda: boolean
  editVitals: boolean
  editEvolution: boolean
  finalizeConsultation: boolean
  manageUsers: boolean
}

export interface UserAccount {
  id: string
  username: string
  password: string
  name: string
  initials: string
  role: Role
  subtitle: string
  license?: string
  active: boolean
}

export type CoverageType = 'PAMI' | 'Obra social' | 'Particular'

export type PamiModality = 'Cápita' | 'Extra cápita'

export interface Coverage {
  id: string
  type: CoverageType
  provider: string
  plan: string
  memberNumber: string
  pamiModality?: PamiModality
  notes: string
  isPrimary: boolean
}

export type StudyCategory = 'Laboratorio' | 'Documento' | 'Imágenes' | 'Otro'

export interface StudyDocument {
  id: string
  title: string
  category: StudyCategory
  date: string
  summary: string
  fileName?: string
  fileType?: string
  fileDataUrl?: string
  path?:string
  storageProvider?:'supabase'|'r2'
  uploadedBy: string
  flagged?: boolean
}

export interface PatientNote {
  id: string
  title: string
  content: string
  createdAt: string
  createdByName: string
}

export interface PatientAntecedents {
  familiares: string
  patologicos: string
  quirurgicos: string
  alergias: string
  otros: string
}

export interface Medication {
  id: string
  name: string
  dose: string
  frequency: string
  since: string
  active: boolean
}

export interface Vitals {
  weight: string
  height: string
  bloodPressure: string
}

export interface Consultation {
  id: string
  patientId: string
  appointmentId?: string
  date: string
  title: string
  status: 'open' | 'closed'
  vitals: Vitals
  evolution: string
  createdById: string
  createdByName: string
  finalizedById?: string
  finalizedByName?: string
  finalizedAt?: string
  updatedAt: string
  updatedByName: string
}

export interface Patient {
  id: string
  recordNumber: string
  name: string
  initials: string
  dni: string
  birthDate: string
  phones: string
  emergencyPhone: string
  archived: boolean
  coverages: Coverage[]
  studies: StudyDocument[]
  medications: Medication[]
  antecedents: PatientAntecedents
  notes: PatientNote[]
  lastConsultationDate?: string
}

export interface Appointment {
  id: string
  patientId: string
  date: string
  time: string
  reason: string
  coverageLabel: string
  status: AppointmentStatus
  consultationId?: string
}

export interface AttentionItem {
  id: string
  patientId: string
  title: string
  subtitle: string
  badge: string
  badgeTone: 'error' | 'warning' | 'info'
  actionLabel: string
  targetTab: PatientTab
  createdByName?: string
  createdAt?: string
}

export interface AppData {
  users: UserAccount[]
  permissions: Record<Role, Permissions>
  patients: Patient[]
  appointments: Appointment[]
  consultations: Consultation[]
  attentionItems: AttentionItem[]
  theme: ThemeMode
  palette: ColorPalette
}

export type Screen =
  | { name: 'inicio' }
  | { name: 'pacientes' }
  | { name: 'agenda' }
  | { name: 'ficha'; patientId: string; tab?: PatientTab }
  | { name: 'consulta'; consultationId: string }
  | { name: 'ajustes' }

export type PatientTab =
  | 'Historia clínica'
  | 'Antecedentes'
  | 'Medicación'
  | 'Estudios'
  | 'Turnos'
  | 'Notas'

export const APPOINTMENT_STATUSES: AppointmentStatus[] = [
  'Programado',
  'Confirmado',
  'En espera',
  'Atendido',
  'Finalizado',
  'Ausente',
]

export const PERMISSION_LABELS: Array<{ key: keyof Permissions; label: string }> = [
  { key: 'manageAgenda', label: 'Gestionar agenda y recepción de pacientes' },
  { key: 'editVitals', label: 'Cargar signos vitales y datos previos en consulta' },
  { key: 'editEvolution', label: 'Escribir y editar evolución en la historia clínica' },
  { key: 'finalizeConsultation', label: 'Revisar, firmar y finalizar la consulta' },
  { key: 'manageUsers', label: 'Administrar cuentas y permisos' },
]

export const EMPTY_ANTECEDENTS: PatientAntecedents = {
  familiares: '',
  patologicos: '',
  quirurgicos: '',
  alergias: '',
  otros: '',
}

export function formatCoverageLabel(cov?: Coverage): string {
  if (!cov) return 'Particular'
  if (cov.type === 'PAMI') {
    return cov.pamiModality ? `PAMI · ${cov.pamiModality}` : 'PAMI'
  }
  if (cov.type === 'Particular') return 'Particular'
  return cov.plan && cov.plan !== 'General' ? `${cov.provider} ${cov.plan}` : cov.provider
}

export function getAgeFromBirthDate(birthDate: string): number {
  const today = new Date()
  const parts = birthDate.split('/').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 0
  const [day, month, year] = parts
  let age = today.getFullYear() - year
  const m = today.getMonth() + 1 - month
  if (m < 0 || (m === 0 && today.getDate() < day)) age--
  return Math.max(0, age)
}

export function getInitials(name: string): string {
  const tokens = name
    .replace(/^Dra\.\s*/i, '')
    .replace(/^Dr\.\s*/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (tokens.length === 0) return '??'
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase()
  return (tokens[0][0] + tokens[tokens.length - 1][0]).toUpperCase()
}

export function formatTodayISO(): string {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).format(new Date())
}

export function formatBloodPressure(raw: string): string {
  // Keep digits and slash only
  const cleaned = raw.replace(/[^\d/]/g, '')
  if (cleaned.includes('/')) {
    const [sys, ...rest] = cleaned.split('/')
    return `${sys.slice(0, 3)}/${rest.join('').slice(0, 3)}`
  }
  const digits = cleaned.slice(0, 6)
  if (digits.length > 3) {
    return `${digits.slice(0, 3)}/${digits.slice(3)}`
  }
  return digits
}

export function isEditableToday(isoDate: string): boolean {
  return isoDate === formatTodayISO()
}

export function formatDateES(isoDate: string): string {
  const [y, m, d] = isoDate.split('-')
  if (!y || !m || !d) return isoDate
  return `${d}/${m}/${y}`
}

export function formatLongDateES(isoDate: string): string {
  const date = new Date(`${isoDate}T12:00:00`)
  const text = date.toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  return text.charAt(0).toUpperCase() + text.slice(1)
}
