import { useState } from 'react'
import { Check } from 'lucide-react'
import { Appointment, Consultation, AttentionItem, Patient, PatientTab, formatLongDateES, formatTodayISO } from '../types'
import { StatusPill } from '../components/StatusPill'

interface Props {
  consultations: Consultation[]
  appointments: Appointment[]
  patients: Patient[]
  attentionItems: AttentionItem[]
  onOpenAgenda: () => void
  onOpenPatient: (patientId: string, tab?: PatientTab) => void
  onStartConsultation: (patientId: string, appointmentId: string) => Promise<void>
  onResolveAttention: (id: string) => void
}

export function HomeScreen({
  consultations, appointments,
  patients,
  attentionItems,
  onOpenAgenda,
  onOpenPatient,
  onStartConsultation,
  onResolveAttention,
}: Props) {
  const [opening,setOpening]=useState('')
  const today = formatTodayISO()
  const todayAppointments = appointments
    .filter((a) => a.date === today)
    .sort((a, b) => a.time.localeCompare(b.time))

  const attendedCount = todayAppointments.filter((a) => a.status === 'Atendido').length
  const waitingCount = todayAppointments.filter((a) => a.status === 'En espera').length
  const absentCount = todayAppointments.filter((a) => a.status === 'Ausente').length

  const upcoming = todayAppointments.filter(
    (a) => a.status !== 'Atendido' && a.status !== 'Ausente' && a.status !== 'Finalizado',
  )

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Resumen del día</h1>
          <p className="page-subtitle">{formatLongDateES(today)} · Consultorio 2</p>
        </div>
      </div>

      <section className="card card-pad">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <h2 className="card-title">Estado de la agenda</h2>
            <p style={{ fontSize: 13, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              Jornada de 08:30 a 16:00 (lunes a sábado)
            </p>
          </div>
          <span className="pill pill-success">
            <span className="pill-dot" /> Al día
          </span>
        </div>

        <div className="stats-grid">
          <div className="stat-tile">
            <div className="stat-label">Turnos hoy</div>
            <div className="stat-value">{todayAppointments.length}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Atendidos</div>
            <div className="stat-value">{attendedCount}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">En espera</div>
            <div className="stat-value" style={{ color: 'var(--primary)' }}>
              {waitingCount}
            </div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Ausentes</div>
            <div className="stat-value" style={{ color: 'var(--error)' }}>{absentCount}</div>
          </div>
        </div>
      </section>

      <div className="home-grid">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Próximos turnos</h2>
            <button type="button" className="btn btn-ghost" onClick={onOpenAgenda}>
              Ver agenda completa
            </button>
          </div>
          <div>
            {upcoming.length === 0 ? (
              <div className="card-pad" style={{ color: 'var(--on-surface-variant)' }}>
                No quedan turnos pendientes por hoy.
              </div>
            ) : (
              upcoming.slice(0, 5).map((appt) => {
                const patient = patients.find((p) => p.id === appt.patientId)
                if (!patient) return null
                const draft = consultations.find(c => c.patientId===patient.id && c.appointmentId===appt.id && c.status==='open')
                const isWaiting = appt.status === 'En espera'
                return (
                  <div key={appt.id} className={`list-row ${isWaiting ? 'list-row-active' : ''}`}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
                      <span className="mono" style={{ fontSize: 13, fontWeight: 600, minWidth: 44 }}>
                        {appt.time}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <button type="button" title="Abrir ficha" aria-label={'Abrir ficha de '+patient.name}
                          style={{fontWeight:600,background:'none',border:0,padding:0,color:'inherit',fontFamily:'inherit',cursor:'pointer',textAlign:'left'}}
                          onClick={()=>onOpenPatient(patient.id)}>{patient.name}</button>
                        <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                          {appt.reason} · {appt.coverageLabel}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <StatusPill status={appt.status} />
                      <button type="button" className="btn btn-primary btn-sm" disabled={!!opening}
                        onClick={async()=>{
                          setOpening(appt.id)
                          try{await onStartConsultation(patient.id,appt.id)}
                          finally{setOpening('')}
                        }}>
                        {opening===appt.id?'Abriendo…':draft?'Abrir borrador':'Iniciar consulta'}
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Requieren atención</h2>
            <span className="pill pill-warning">{attentionItems.length}</span>
          </div>
          <div>
            {attentionItems.length === 0 ? (
              <div className="card-pad" style={{ color: 'var(--on-surface-variant)', fontSize: 13 }}>
                No hay revisiones pendientes. Podés marcar un paciente desde su ficha con el botón <strong>Marcar revisión</strong>.
              </div>
            ) : (
              attentionItems.map((item) => (
                <div key={item.id} className="card-pad" style={{ borderBottom: '1px solid var(--outline-variant)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong>{item.title}</strong>
                    <span
                      className={`pill ${
                        item.badgeTone === 'error'
                          ? 'pill-error'
                          : item.badgeTone === 'warning'
                            ? 'pill-warning'
                            : 'pill-info'
                      }`}
                    >
                      {item.badge}
                    </span>
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--on-surface-variant)', marginTop: 4 }}>
                    {item.subtitle}
                  </p>
                  {item.createdByName && (
                    <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 4 }}>
                      Marcado por {item.createdByName} {item.createdAt ? `· ${item.createdAt}` : ''}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenPatient(item.patientId, item.targetTab)}
                    >
                      {item.actionLabel}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onResolveAttention(item.id)}
                    >
                      <Check size={13} /> Resuelto
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
