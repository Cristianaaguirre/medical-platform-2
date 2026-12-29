import { useState } from 'react'
import { Archive, ArrowLeft, BellPlus, FileEdit, Pencil, RotateCcw, X } from 'lucide-react'
import {
  Appointment,
  Consultation,
  Coverage,
  Patient,
  PatientAntecedents,
  PatientTab,
  StudyDocument,
  UserAccount,
  formatCoverageLabel,
  getAgeFromBirthDate,
} from '../types'
import { PatientTabsContent } from '../components/PatientTabsContent'
import { CoverageEditor } from '../components/CoverageEditor'

const PATIENT_TABS: PatientTab[] = [
  'Historia clínica',
  'Antecedentes',
  'Medicación',
  'Estudios',
  'Turnos',
  'Notas',
]

interface Props {
  patient: Patient
  consultations: Consultation[]
  appointments: Appointment[]
  currentUser: UserAccount
  initialTab?: PatientTab
  onBack: () => void
  onStartConsultation: () => void
  onOpenConsultation: (consultationId: string) => void
  onToggleArchive: () => void
  onUpdatePatient: (patch: {
    id: string
    name: string
    dni: string
    birthDate: string
    phones: string
    emergencyPhone: string
    coverages: Coverage[]
  }) => void
  onAddStudy: (doc: Omit<StudyDocument, 'id'>) => void
  onAddMedication: (med: { name: string; dose: string; frequency: string }) => void
  onUpdateAntecedents: (antecedents: PatientAntecedents) => void
  onAddNote: (note: { title: string; content: string; createdByName: string }) => void
  onUpdateNote: (noteId: string, patch: { title: string; content: string }) => void
  onDeleteNote: (noteId: string) => void
  onMarkForAttention: (item: {
    subtitle: string
    badge: string
    badgeTone: 'error' | 'warning' | 'info'
    targetTab: PatientTab
  }) => void
}

export function PatientRecordScreen({
  patient,
  consultations,
  appointments,
  currentUser,
  initialTab = 'Historia clínica',
  onBack,
  onStartConsultation,
  onOpenConsultation,
  onToggleArchive,
  onUpdatePatient,
  onAddStudy,
  onAddMedication,
  onUpdateAntecedents,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onMarkForAttention,
}: Props) {
  const [activeTab, setActiveTab] = useState<PatientTab>(initialTab)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showFlagModal, setShowFlagModal] = useState(false)
  const [flagDone, setFlagDone] = useState(false)

  // Edit modal state
  const [editName, setEditName] = useState(patient.name)
  const [editDni, setEditDni] = useState(patient.dni)
  const [editBirth, setEditBirth] = useState(patient.birthDate)
  const [editPhones, setEditPhones] = useState(patient.phones)
  const [editEmergency, setEditEmergency] = useState(patient.emergencyPhone)
  const [editCoverages, setEditCoverages] = useState<Coverage[]>(patient.coverages)

  // Mark for attention modal state
  const [flagMessage, setFlagMessage] = useState('')
  const [flagBadge, setFlagBadge] = useState('Revisar')
  const [flagTone, setFlagTone] = useState<'error' | 'warning' | 'info'>('warning')
  const [flagTab, setFlagTab] = useState<PatientTab>('Estudios')

  const openEdit = () => {
    setEditName(patient.name)
    setEditDni(patient.dni)
    setEditBirth(patient.birthDate)
    setEditPhones(patient.phones)
    setEditEmergency(patient.emergencyPhone)
    setEditCoverages(patient.coverages.map((c) => ({ ...c })))
    setShowEditModal(true)
  }

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault()
    onUpdatePatient({
      id: patient.id,
      name: editName.trim(),
      dni: editDni.trim(),
      birthDate: editBirth.trim(),
      phones: editPhones.trim(),
      emergencyPhone: editEmergency.trim(),
      coverages: editCoverages.map((c, idx) => ({
        ...c,
        isPrimary: idx === 0,
        provider:
          c.type === 'PAMI'
            ? 'PAMI'
            : c.type === 'Particular'
              ? 'Particular'
              : c.provider.trim() || 'Obra social',
      })),
    })
    setShowEditModal(false)
  }

  const handleCreateFlag = (e: React.FormEvent) => {
    e.preventDefault()
    if (!flagMessage.trim()) return
    onMarkForAttention({
      subtitle: flagMessage.trim(),
      badge: flagBadge.trim() || 'Revisar',
      badgeTone: flagTone,
      targetTab: flagTab,
    })
    setFlagMessage('')
    setShowFlagModal(false)
    setFlagDone(true)
    window.setTimeout(() => setFlagDone(false), 3000)
  }

  return (
    <div>
      <button type="button" className="btn btn-ghost" style={{ marginBottom: 14, paddingLeft: 0 }} onClick={onBack}>
        <ArrowLeft size={16} /> Volver a Pacientes
      </button>

      {flagDone && (
        <div className="pill pill-success" style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 8 }}>
          Marcado en Inicio → Requieren atención para revisión médica.
        </div>
      )}

      <section className="card card-pad">
        <div className="record-hero">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div className="avatar avatar-patient">{patient.initials}</div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: 22 }}>{patient.name}</h1>
                <span className={`pill ${patient.archived ? 'pill-neutral' : 'pill-success'}`}>
                  {patient.archived ? 'Archivado' : 'Activo'}
                </span>
              </div>
              <p style={{ fontSize: 13, color: 'var(--on-surface-variant)', marginTop: 2 }}>
                Historia clínica N.º <span className="mono">{patient.recordNumber}</span> · Última consulta:{' '}
                {patient.lastConsultationDate || 'Sin consultas'}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setShowFlagModal(true)}>
              <BellPlus size={14} /> Marcar revisión
            </button>
            <button type="button" className="btn btn-secondary" onClick={openEdit}>
              <Pencil size={14} /> Editar datos
            </button>
            <button type="button" className="btn btn-secondary" onClick={onToggleArchive}>
              {patient.archived ? <RotateCcw size={14} /> : <Archive size={14} />}
              {patient.archived ? 'Reactivar' : 'Archivar'}
            </button>
            <button type="button" className="btn btn-primary" onClick={onStartConsultation}>
              <FileEdit size={15} /> Iniciar consulta
            </button>
          </div>
        </div>

        <div className="record-details-grid">
          <div style={{ paddingRight: 12 }}>
            <h2 className="card-title">Datos del paciente</h2>
            <div className="info-grid">
              <div>
                <div className="info-label">Nombre completo</div>
                <div className="info-value">{patient.name}</div>
              </div>
              <div>
                <div className="info-label">DNI</div>
                <div className="info-value mono">{patient.dni}</div>
              </div>
              <div>
                <div className="info-label">Fecha de nacimiento</div>
                <div className="info-value tabular">
                  {patient.birthDate} ({getAgeFromBirthDate(patient.birthDate)} años)
                </div>
              </div>
              <div>
                <div className="info-label">Teléfonos</div>
                <div className="info-value">{patient.phones}</div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div className="info-label">Teléfono de emergencia</div>
                <div className="info-value">{patient.emergencyPhone}</div>
              </div>
            </div>
          </div>

          <div>
            <h2 className="card-title" style={{ marginBottom: 10 }}>
              Coberturas médicas
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {patient.coverages.map((cov) => (
                <div key={cov.id} className="coverage-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{formatCoverageLabel(cov)}</strong>
                    <span className={`pill ${cov.isPrimary ? 'pill-success' : 'pill-info'}`}>
                      {cov.isPrimary ? 'Principal' : 'Adicional'}
                    </span>
                  </div>
                  {cov.type !== 'Particular' && (
                    <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                      Afiliado: <span className="mono">{cov.memberNumber || '—'}</span>
                    </div>
                  )}
                  {cov.notes && (
                    <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>{cov.notes}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div style={{ marginTop: 22 }}>
        <div className="tabs" style={{ marginBottom: 16 }}>
          {PATIENT_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              className={`tab-btn ${activeTab === tab ? 'active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        <PatientTabsContent
          patient={patient}
          consultations={consultations}
          appointments={appointments}
          activeTab={activeTab}
          currentUser={currentUser}
          onOpenConsultation={onOpenConsultation}
          onStartConsultation={onStartConsultation}
          onAddStudy={onAddStudy}
          onAddMedication={onAddMedication}
          onUpdateAntecedents={onUpdateAntecedents}
          onAddNote={onAddNote}
          onUpdateNote={onUpdateNote}
          onDeleteNote={onDeleteNote}
        />
      </div>

      {showEditModal && (
        <div className="modal-backdrop" onClick={() => setShowEditModal(false)}>
          <form className="modal-card" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()} onSubmit={handleSaveEdit}>
            <div className="card-header">
              <h2 className="card-title">Editar datos del paciente</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShowEditModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Nombre completo</span>
                  <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field-label">DNI</span>
                  <input className="input mono" value={editDni} onChange={(e) => setEditDni(e.target.value)} />
                </label>
              </div>
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Fecha de nacimiento</span>
                  <input className="input mono" value={editBirth} onChange={(e) => setEditBirth(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field-label">Teléfonos</span>
                  <input className="input" value={editPhones} onChange={(e) => setEditPhones(e.target.value)} />
                </label>
              </div>
              <label className="field">
                <span className="field-label">Teléfono de emergencia</span>
                <input className="input" value={editEmergency} onChange={(e) => setEditEmergency(e.target.value)} />
              </label>
              <div style={{ borderTop: '1px solid var(--outline-variant)', paddingTop: 12 }}>
                <CoverageEditor coverages={editCoverages} onChange={setEditCoverages} />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowEditModal(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar cambios
              </button>
            </div>
          </form>
        </div>
      )}

      {showFlagModal && (
        <div className="modal-backdrop" onClick={() => setShowFlagModal(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleCreateFlag}>
            <div className="card-header">
              <h2 className="card-title">Marcar para revisión en Inicio</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShowFlagModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <label className="field">
                <span className="field-label">Motivo o aviso para la doctora *</span>
                <input
                  className="input"
                  required
                  value={flagMessage}
                  onChange={(e) => setFlagMessage(e.target.value)}
                  placeholder="Ej. Estudio TSH alterado, renovación de receta..."
                />
              </label>
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Etiqueta corta</span>
                  <input
                    className="input"
                    value={flagBadge}
                    onChange={(e) => setFlagBadge(e.target.value)}
                    placeholder="Ej. Urgente, Pendiente..."
                  />
                </label>
                <label className="field">
                  <span className="field-label">Prioridad</span>
                  <select
                    className="select"
                    value={flagTone}
                    onChange={(e) => setFlagTone(e.target.value as 'error' | 'warning' | 'info')}
                  >
                    <option value="error">Urgente (rojo)</option>
                    <option value="warning">Pendiente (ámbar)</option>
                    <option value="info">Informativo</option>
                  </select>
                </label>
              </div>
              <label className="field">
                <span className="field-label">Al abrir, ir a la solapa</span>
                <select
                  className="select"
                  value={flagTab}
                  onChange={(e) => setFlagTab(e.target.value as PatientTab)}
                >
                  {PATIENT_TABS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowFlagModal(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Enviar a Inicio
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
