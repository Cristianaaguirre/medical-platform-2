import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import {
  APPOINTMENT_STATUSES,
  Appointment,
  AppointmentStatus,
  Patient,
  formatCoverageLabel,
  formatDateES,
  formatLongDateES,
  formatTodayISO,
} from '../types'
import { StatusPill } from '../components/StatusPill'

interface Props {
  appointments: Appointment[]
  patients: Patient[]
  canManageAgenda: boolean
  onSaveAppointment: (appt: Omit<Appointment, 'id'> & { id?: string }) => void
  onChangeStatus: (appointmentId: string, status: AppointmentStatus) => void
  onOpenPatient: (patientId: string) => void
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00`)
  d.setDate(d.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getMonday(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00`)
  const dow = d.getDay() // 0 = Sun, 1 = Mon, ...
  const diff = dow === 0 ? -6 : 1 - dow
  return addDays(isoDate, diff)
}

function isSunday(isoDate: string): boolean {
  return new Date(`${isoDate}T12:00:00`).getDay() === 0
}

function formatDayHeader(isoDate: string): { weekday: string; dayMonth: string } {
  const d = new Date(`${isoDate}T12:00:00`)
  const weekday = d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  return {
    weekday: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    dayMonth: `${day}/${month}`,
  }
}

export function AgendaScreen({
  appointments,
  patients,
  canManageAgenda,
  onSaveAppointment,
  onChangeStatus,
  onOpenPatient,
}: Props) {
  const today = formatTodayISO()
  const [selectedDate, setSelectedDate] = useState(today)
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day')
  const [editing, setEditing] = useState<Appointment | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [formError, setFormError] = useState('')

  const [formPatientId, setFormPatientId] = useState('')
  const [patientSearch, setPatientSearch] = useState('')
  const [showPatientDropdown, setShowPatientDropdown] = useState(false)
  const [formDate, setFormDate] = useState(today)
  const [formTime, setFormTime] = useState('15:00')
  const [formReason, setFormReason] = useState('')
  const [formStatus, setFormStatus] = useState<AppointmentStatus>('Programado')

  const matchingPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase()
    if (!q) return []
    return patients
      .filter((p) => !p.archived)
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.dni.replace(/\./g, '').includes(q.replace(/\./g, '')),
      )
      .slice(0, 6)
  }, [patients, patientSearch])

  const openNewModal = (presetDate?: string) => {
    setEditing(null)
    setFormError('')
    setFormPatientId('')
    setPatientSearch('')
    setShowPatientDropdown(false)
    let candidate = presetDate || selectedDate
    if (candidate < today) candidate = today
    if (isSunday(candidate)) candidate = addDays(candidate, 1)
    setFormDate(candidate)
    setFormTime('15:00')
    setFormReason('')
    setFormStatus('Programado')
    setShowModal(true)
  }

  const openEditModal = (appt: Appointment) => {
    const existingPatient = patients.find((p) => p.id === appt.patientId)
    setEditing(appt)
    setFormError('')
    setFormPatientId(appt.patientId)
    setPatientSearch(existingPatient ? `${existingPatient.name} — DNI ${existingPatient.dni}` : '')
    setShowPatientDropdown(false)
    setFormDate(appt.date)
    setFormTime(appt.time)
    setFormReason(appt.reason)
    setFormStatus(appt.status)
    setShowModal(true)
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    if (!formPatientId) {
      setFormError('Buscá y seleccioná un paciente de la lista.')
      return
    }
    if (!editing && formDate < today) {
      setFormError('No se pueden crear turnos en fechas anteriores al día de hoy.')
      return
    }
    if (editing && formDate < today && formDate !== editing.date) {
      setFormError('No se puede mover un turno a una fecha anterior al día de hoy.')
      return
    }
    if (isSunday(formDate)) {
      setFormError('La agenda trabaja únicamente de lunes a sábados (sin domingos).')
      return
    }
    const patient = patients.find((p) => p.id === formPatientId)
    if (!patient) return
    setFormError('')
    onSaveAppointment({
      id: editing?.id,
      patientId: patient.id,
      date: formDate,
      time: formTime,
      reason: formReason.trim() || 'Consulta clínica',
      coverageLabel: formatCoverageLabel(patient.coverages[0]),
      status: formStatus,
      consultationId: editing?.consultationId,
    })
    setShowModal(false)
  }

  const dayAppointments = useMemo(
    () =>
      appointments
        .filter((a) => a.date === selectedDate)
        .sort((a, b) => a.time.localeCompare(b.time)),
    [appointments, selectedDate],
  )

  // Lunes a Sábado únicamente (6 días)
  const monday = getMonday(selectedDate)
  const weekDays = useMemo(
    () => Array.from({ length: 6 }, (_, i) => addDays(monday, i)),
    [monday],
  )

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Agenda</h1>
          <p className="page-subtitle">
            {viewMode === 'day'
              ? formatLongDateES(selectedDate)
              : `Lunes ${formatDateES(weekDays[0])} al Sábado ${formatDateES(weekDays[5])}`}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="segmented" style={{ padding: 2 }}>
            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, viewMode === 'day' ? -1 : -7))}
            >
              <ChevronLeft size={15} />
            </button>
            <button type="button" onClick={() => setSelectedDate(today)}>
              Hoy
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, viewMode === 'day' ? 1 : 7))}
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <div className="segmented">
            <button
              type="button"
              className={viewMode === 'day' ? 'active' : ''}
              onClick={() => setViewMode('day')}
            >
              Día
            </button>
            <button
              type="button"
              className={viewMode === 'week' ? 'active' : ''}
              onClick={() => setViewMode('week')}
            >
              Semana
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={!canManageAgenda}
            onClick={() => openNewModal()}
          >
            <Plus size={16} /> Nuevo turno
          </button>
        </div>
      </div>

      {viewMode === 'day' ? (
        <section className="card">
          {dayAppointments.length === 0 ? (
            <div className="card-pad" style={{ color: 'var(--on-surface-variant)' }}>
              {isSunday(selectedDate)
                ? 'Domingo no laborable en la agenda.'
                : 'No hay turnos registrados para este día.'}
            </div>
          ) : (
            dayAppointments.map((appt) => {
              const patient = patients.find((p) => p.id === appt.patientId)
              if (!patient) return null
              const highlight = appt.status === 'En espera' || appt.status === 'Atendido'
              return (
                <div
                  key={appt.id}
                  className={`list-row ${highlight ? 'list-row-active' : ''}`}
                  style={{ flexWrap: 'wrap' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 220 }}>
                    <div className="mono" style={{ fontSize: 13, fontWeight: 600, minWidth: 52 }}>
                      {appt.time}
                    </div>
                    <div>
                      <div style={{ fontWeight: 600 }}>{patient.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                        {appt.reason} · {appt.coverageLabel}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <select
                      className="select"
                      aria-label={`Estado de turno de ${patient.name}`}
                      style={{ width: 'auto', padding: '5px 10px', fontSize: 12, fontWeight: 600 }}
                      value={appt.status}
                      disabled={!canManageAgenda}
                      onChange={(e) => onChangeStatus(appt.id, e.target.value as AppointmentStatus)}
                    >
                      {APPOINTMENT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!canManageAgenda}
                      onClick={() => openEditModal(appt)}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenPatient(patient.id)}
                    >
                      Abrir ficha
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </section>
      ) : (
        <section className="week-board-6">
          {weekDays.map((dayISO) => {
            const { weekday, dayMonth } = formatDayHeader(dayISO)
            const isToday = dayISO === today
            const isPast = dayISO < today
            const list = appointments
              .filter((a) => a.date === dayISO)
              .sort((a, b) => a.time.localeCompare(b.time))

            return (
              <div key={dayISO} className={`week-col ${isToday ? 'week-col-today' : ''}`}>
                <div className="week-col-header">
                  <div>
                    <div className="week-col-day">{weekday}</div>
                    <div className="mono week-col-date">{dayMonth}</div>
                  </div>
                  {canManageAgenda && !isPast && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      style={{ width: 26, height: 26 }}
                      title="Agregar turno este día"
                      onClick={() => openNewModal(dayISO)}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </div>

                <div className="week-col-body">
                  {list.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', padding: '6px 2px' }}>
                      Sin turnos
                    </div>
                  ) : (
                    list.map((appt) => {
                      const patient = patients.find((p) => p.id === appt.patientId)
                      if (!patient) return null
                      return (
                        <div key={appt.id} className="week-appt-card">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>
                              {appt.time}
                            </span>
                            <StatusPill status={appt.status} />
                          </div>
                          <div style={{ fontWeight: 600, fontSize: 13, marginTop: 4 }}>
                            {patient.name}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 2 }}>
                            {appt.reason}
                          </div>
                          <div style={{ display: 'flex', gap: 4, marginTop: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ padding: '3px 7px', fontSize: 11 }}
                              onClick={() => onOpenPatient(patient.id)}
                            >
                              Ficha
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ padding: '3px 7px', fontSize: 11 }}
                              disabled={!canManageAgenda}
                              onClick={() => openEditModal(appt)}
                            >
                              Editar
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </section>
      )}

      {showModal && (
        <div className="modal-backdrop" onClick={() => setShowModal(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSave}>
            <div className="card-header">
              <h2 className="card-title">{editing ? 'Editar turno' : 'Nuevo turno'}</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShowModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="field" style={{ position: 'relative' }}>
                <span className="field-label">Paciente *</span>
                <input
                  className="input"
                  placeholder="Escribí nombre o DNI para buscar..."
                  value={patientSearch}
                  onFocus={() => setShowPatientDropdown(true)}
                  onChange={(e) => {
                    setPatientSearch(e.target.value)
                    setFormPatientId('')
                    setFormError('')
                    setShowPatientDropdown(true)
                  }}
                />
                {showPatientDropdown && patientSearch.trim().length > 0 && !formPatientId && (
                  <div
                    className="card"
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      marginTop: 4,
                      zIndex: 30,
                      boxShadow: 'var(--shadow-md)',
                      overflow: 'hidden',
                    }}
                  >
                    {matchingPatients.length === 0 ? (
                      <div style={{ padding: '10px 12px', fontSize: 13, color: 'var(--on-surface-variant)' }}>
                        No se encontraron pacientes coincidentes.
                      </div>
                    ) : (
                      matchingPatients.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setFormPatientId(p.id)
                            setPatientSearch(`${p.name} — DNI ${p.dni}`)
                            setShowPatientDropdown(false)
                            setFormError('')
                          }}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '10px 12px',
                            border: 'none',
                            borderBottom: '1px solid var(--outline-variant)',
                            background: 'var(--surface-lowest)',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <span style={{ fontWeight: 600 }}>{p.name}</span>
                          <span className="mono" style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                            {p.dni}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Fecha (lunes a sábado)</span>
                  <input
                    type="date"
                    className="input"
                    min={today}
                    value={formDate}
                    onChange={(e) => {
                      setFormDate(e.target.value)
                      setFormError('')
                    }}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Hora</span>
                  <input
                    type="time"
                    className="input"
                    value={formTime}
                    onChange={(e) => setFormTime(e.target.value)}
                  />
                </label>
              </div>
              {formError && (
                <div className="pill pill-error" style={{ borderRadius: 8, padding: '8px 10px' }}>
                  {formError}
                </div>
              )}
              <label className="field">
                <span className="field-label">Motivo de consulta</span>
                <input
                  className="input"
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value)}
                  placeholder="Ej. Control clínico"
                />
              </label>
              <label className="field">
                <span className="field-label">Estado</span>
                <select
                  className="select"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as AppointmentStatus)}
                >
                  {APPOINTMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar turno
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
