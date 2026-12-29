import { AppointmentStatus } from '../types'

const TONE_MAP: Record<AppointmentStatus, string> = {
  Programado: 'pill-neutral',
  Confirmado: 'pill-info',
  'En espera': 'pill-warning',
  Atendido: 'pill-success',
  Finalizado:'pill-success',
  Ausente: 'pill-error',
}

export function StatusPill({ status }: { status: AppointmentStatus }) {
  return <span className={`pill ${TONE_MAP[status]}`}>{status}</span>
}
