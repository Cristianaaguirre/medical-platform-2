import {moveSelection} from '../evolution'
import type {LiveState} from '../live'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, Lock, Save, Wifi, WifiOff } from 'lucide-react'
import {
  Appointment,
  Consultation,
  Patient,
  PatientAntecedents,
  PatientTab,
  Permissions,
  Role,
  StudyDocument,
  UserAccount,
  Vitals,
  formatBloodPressure,
  formatLongDateES,
  getAgeFromBirthDate,
  isEditableToday,
} from '../types'
import { PatientTabsContent } from '../components/PatientTabsContent'

const SIDE_TABS: PatientTab[] = [
  'Historia clínica',
  'Antecedentes',
  'Medicación',
  'Estudios',
  'Notas',
]

interface Props {
  onReview?:()=>void
  live?:LiveState
  consultation: Consultation
  patient: Patient
  allPatientConsultations: Consultation[]
  allPatientAppointments: Appointment[]
  currentUser: UserAccount
  permissions: Permissions
  isOffline: boolean
  hasUnsyncedLocal: boolean
  lastSyncLabel: string
  otherParticipants: Array<{ id: string; name: string; initials: string; role: Role }>
  onToggleOfflineSimulation: () => void
  onAnnouncePresence: () => void
  onLeave: () => void
  onBack: () => void
  onOpenFullRecord: () => void
  onOpenConsultation: (consultationId: string) => void
  onUpdateConsultation: (patch: { vitals?: Partial<Vitals>; evolution?: string }) => void
  onSaveNow:()=>Promise<boolean>
  onFinalize: () => Promise<boolean>
  onAddStudy: (doc: Omit<StudyDocument, 'id'>) => void
  onAddMedication: (med: { name: string; dose: string; frequency: string }) => void
  onUpdateAntecedents: (antecedents: PatientAntecedents) => void
  onAddNote: (note: { title: string; content: string; createdByName: string }) => void
  onUpdateNote: (noteId: string, patch: { title: string; content: string }) => void
  onDeleteNote: (noteId: string) => void
}

export function ConsultationScreen({
  onReview,live,
  consultation,
  patient,
  allPatientConsultations,
  allPatientAppointments,
  currentUser,
  permissions,
  isOffline,
  hasUnsyncedLocal,
  lastSyncLabel,
  otherParticipants,
  onToggleOfflineSimulation,
  onAnnouncePresence,
  onLeave,
  onBack,
  onOpenFullRecord,
  onOpenConsultation,
  onUpdateConsultation,
  onSaveNow,onFinalize,
  onAddStudy,
  onAddMedication,
  onUpdateAntecedents,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
}: Props) {
  const [sideTab, setSideTab] = useState<PatientTab>('Historia clínica')
  const [feedback, setFeedback] = useState<string>('')

  const preview=live?.preview??{}
  const editor=useRef<HTMLTextAreaElement>(null)
  const displayed=preview.evolution??consultation.evolution
  useLayoutEffect(()=>{
    const el=editor.current
    if(!el||el.value===displayed)return
    const focused=document.activeElement===el
    const [start,end]=focused?moveSelection(el.value,displayed,el.selectionStart,el.selectionEnd):[0,0]
    const direction=el.selectionDirection
    const scroll=el.scrollTop
    el.value=displayed
    if(focused){el.setSelectionRange(start,end,direction);el.scrollTop=scroll}
  },[displayed,consultation.id])
  const hasPreview=Object.keys(preview).length>0
  const [closing,setClosing]=useState(false)
  const isClosed = consultation.status === 'closed'
  const editableToday = isEditableToday(consultation.date)
  // Past-day consultations are strictly immutable; edits go to Notes
  const canEditVitals = permissions.editVitals && editableToday && !isClosed && !closing
  const canEditEvolution = permissions.editEvolution && editableToday && !isClosed && !closing
  const isSharedSession = !isClosed && editableToday

  // Stable presence announcement (only when consultation is open/shared)
  useEffect(() => {
    if (!isSharedSession) return
    onAnnouncePresence()
    const timer = window.setInterval(onAnnouncePresence, 4000)
    return () => {
      window.clearInterval(timer)
      onLeave()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consultation.id, isSharedSession, currentUser.id])

  const handleVitalChange = (field: keyof Vitals, value: string) => {
    if (!canEditVitals) return
    const nextValue = field === 'bloodPressure' ? formatBloodPressure(value) : value
    onUpdateConsultation({ vitals: { [field]: nextValue } })
  }

  const handleEvolutionChange = (value: string) => {
    if (!canEditEvolution) return
    onUpdateConsultation({ evolution: value })
  }

  const handleManualSave = async () => {
    if(!isOffline&&!await onSaveNow()){setFeedback('Guardado pendiente. Revisá la sincronización.');return}
    setFeedback(isOffline ? 'Cambios guardados solo en este equipo.' : hasPreview?'Cambios propios guardados. Hay un borrador remoto.':'Guardado correctamente.')
    window.setTimeout(() => setFeedback(''), 2600)
  }

  const handleFinalize = async () => {
    if (isOffline) {
      setFeedback('No se puede finalizar sin conexión: primero debe confirmarse la sincronización.')
      return
    }
    setClosing(true)
    const ok = await onFinalize().finally(()=>setClosing(false))
    if(!ok)setFeedback('No se confirmó el cierre. Revisá los cambios pendientes.')
    if (ok) {
      setFeedback('Consulta finalizada.')
    }
  }

  // Deduplicate participants by user id
  const uniqueParticipantsMap = new Map<
    string,
    { id: string; name: string; initials: string; role: Role }
  >()
  uniqueParticipantsMap.set(currentUser.id, {
    id: currentUser.id,
    name: currentUser.name,
    initials: currentUser.initials,
    role: currentUser.role,
  })
  if (!isClosed) {
    for (const p of otherParticipants) {
      if (!uniqueParticipantsMap.has(p.id)) {
        uniqueParticipantsMap.set(p.id, p)
      }
    }
  }
  const activeParticipants = Array.from(uniqueParticipantsMap.values())
  const hasMedica = activeParticipants.some((p) => p.role === 'medica')
  const hasSecretaria = activeParticipants.some((p) => p.role === 'secretaria')

  const presenceLabel = (() => {
    if(isOffline)return 'Sin conexión'
    if (!isSharedSession) return isClosed ? 'Editor individual' : 'Solo lectura'
    if (hasMedica && hasSecretaria) return 'Médica y Secretaría en línea'
    if (hasMedica) return 'Médica en línea'
    if (hasSecretaria) return 'Secretaría en línea'
    return `${currentUser.name} en línea`
  })()

  return (
    <div className="consult-shell">
      <header className="consult-header">
        <div className="consult-header-inner">
          <div className="consult-top-row">
            <button type="button" className="btn btn-secondary btn-icon" onClick={onBack} aria-label="Volver">
              <ArrowLeft size={16} />
            </button>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: 20 }}>
                  {isClosed ? 'Historia clínica' : 'Consulta compartida'} · {patient.name}
                </h1>
                <span className="mono" style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  DNI {patient.dni} · {getAgeFromBirthDate(patient.birthDate)} años
                </span>
              </div>
              <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                {consultation.title} · {formatLongDateES(consultation.date)}
              </p>
            </div>
          </div>

          <div className="consult-status-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {isSharedSession && (
                <span
                  className="pill pill-neutral"
                  style={{ padding: '4px 10px 4px 5px' }}
                  title={activeParticipants.map((p) => p.name).join(' · ')}
                >
                  <span className="avatar-stack">
                    {activeParticipants.map((p) => (
                      <span
                        key={p.id}
                        className={`avatar avatar-sm ${p.role === 'medica' ? 'avatar-doctor' : 'avatar-secretary'}`}
                      >
                        {p.initials}
                      </span>
                    ))}
                  </span>
                  {presenceLabel}
                </span>
              )}

              <button
                type="button"
                className={`pill ${isOffline ? 'pill-error' : 'pill-success'}`}
                style={{ border: 'none', cursor: 'pointer' }}
                title={live?'Estado de red':'Simular pérdida de conexión'}
                disabled={!!live} onClick={onToggleOfflineSimulation}
              >
                {isOffline ? <WifiOff size={12} /> : <Wifi size={12} />}
                {isOffline ? 'Sin conexión' : 'Conectado'}
              </button>

              {onReview&&hasUnsyncedLocal&&(live?.collision||isClosed||lastSyncLabel.includes('Conflicto'))&&(
                <button type="button" className="btn btn-secondary btn-sm" onClick={onReview}>Revisar pendientes</button>
              )}
              {live?.collision&&<span className="pill pill-error">Edición simultánea del mismo campo · revisá los cambios</span>}
              {hasPreview&&<span className="pill pill-warning">Borrador de otro equipo · sin confirmar</span>}
              {hasUnsyncedLocal && (
                <span className="pill pill-warning">{live?lastSyncLabel:'Cambios guardados solo en este equipo'}</span>
              )}

              {!isClosed && !hasUnsyncedLocal && (
                <span className="pill pill-info">{lastSyncLabel}</span>
              )}

              {isClosed && (
                <span className="pill pill-success">
                  <Lock size={12} /> Finalizada
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {editableToday && !isClosed && (
                <button type="button" className="btn btn-secondary" disabled={closing} onClick={handleManualSave}>
                  <Save size={14} /> Guardar
                </button>
              )}

              {!isClosed && editableToday && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={closing||!permissions.finalizeConsultation||hasPreview||live?.collision||isOffline}
                  title={
                    !permissions.finalizeConsultation
                      ? 'Solo perfiles con permiso de finalizar pueden cerrar la consulta'
                      : undefined
                  }
                  onClick={handleFinalize}
                >
                  <CheckCircle2 size={15} /> Finalizar consulta
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="consult-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {isOffline && (
            <div className="sync-banner pill-error" style={{ borderRadius: 10 }}>
              <span>
                Se perdió la conexión. Tus cambios se conservan en este equipo y se sincronizarán al reconectar. La consulta no puede finalizarse hasta confirmar el cierre.
              </span>
            </div>
          )}

          {!editableToday && (
            <div className="sync-banner pill-neutral" style={{ borderRadius: 10 }}>
              <span>
                Esta consulta pertenece a una fecha anterior y es inalterable. Cualquier aclaración o novedad debe cargarse en la solapa <strong>Notas</strong> de la ficha del paciente.
              </span>
            </div>
          )}

          {feedback && (
            <div className="sync-banner pill-info" style={{ borderRadius: 10 }}>
              <span>{feedback}</span>
            </div>
          )}

          <section className="card card-pad">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="card-title">1. Signos vitales</h2>
              {!canEditVitals && (
                <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>Solo lectura</span>
              )}
            </div>
            <div className="vitals-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              <label className="field">
                <span className="field-label">Presión arterial</span>
                <input
                  className="input mono"
                  value={preview.bloodPressure??consultation.vitals.bloodPressure}
                  disabled={!canEditVitals||preview.bloodPressure!==undefined}
                  placeholder="120/80"
                  inputMode="numeric"
                  onChange={(e) => handleVitalChange('bloodPressure', e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Peso</span>
                <input
                  className="input mono"
                  value={preview.weight??consultation.vitals.weight}
                  disabled={!canEditVitals||preview.weight!==undefined}
                  placeholder="63.1 kg"
                  onChange={(e) => handleVitalChange('weight', e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Talla</span>
                <input
                  className="input mono"
                  value={preview.height??consultation.vitals.height}
                  disabled={!canEditVitals||preview.height!==undefined}
                  placeholder="167 cm"
                  onChange={(e) => handleVitalChange('height', e.target.value)}
                />
              </label>
            </div>
          </section>

          <section className="card card-pad">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
              <div>
                <h2 className="card-title">2. Evolución</h2>
                <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
                  Evolución compartida. Si dos cambios se superponen, revisá los pendientes antes de finalizar.
                </p>
              </div>
              <span className={`pill ${isOffline ? 'pill-error' : isClosed ? 'pill-neutral' : 'pill-success'}`}>
                <span className="pill-dot" />
                {isOffline ? 'Solo local' : isClosed ? 'Solo lectura' : live ? live.ready?'En vivo':'Solo al guardar':'Modo local'}
              </span>
            </div>

            <textarea
              className="textarea"
              rows={13}
              key={consultation.id}
              ref={editor}
              disabled={!canEditEvolution}
              placeholder="Escribí aquí la evolución clínica de la consulta..."
              onChange={(e) => handleEvolutionChange(e.target.value)}
            />

            <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--on-surface-variant)', flexWrap: 'wrap', gap: 8 }}>
              <span>
                Iniciada por {consultation.createdByName} · Última edición: {consultation.updatedByName} ({consultation.updatedAt})
              </span>
              {consultation.finalizedByName && (
                <span>
                  Finalizada por {consultation.finalizedByName} ({consultation.finalizedAt})
                </span>
              )}
            </div>
          </section>
        </div>

        <aside className="card card-pad" style={{ position: 'sticky', top: 112 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <h2 className="card-title">Ficha del paciente</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenFullRecord}>
              Abrir completa
            </button>
          </div>
          <p style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginBottom: 10 }}>
            Vista de solo lectura durante la consulta.
          </p>
          <div className="tabs" style={{ marginBottom: 14, gap: 12 }}>
            {SIDE_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                className={`tab-btn ${sideTab === tab ? 'active' : ''}`}
                style={{ fontSize: 12 }}
                onClick={() => setSideTab(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
          <PatientTabsContent
            patient={patient}
            consultations={allPatientConsultations.filter((c) => c.id !== consultation.id)}
            appointments={allPatientAppointments}
            activeTab={sideTab}
            currentUser={currentUser}
            compact
            readOnly
            onOpenConsultation={onOpenConsultation}
            onAddStudy={onAddStudy}
            onAddMedication={onAddMedication}
            onUpdateAntecedents={onUpdateAntecedents}
            onAddNote={onAddNote}
            onUpdateNote={onUpdateNote}
            onDeleteNote={onDeleteNote}
          />
        </aside>
      </main>
    </div>
  )
}
