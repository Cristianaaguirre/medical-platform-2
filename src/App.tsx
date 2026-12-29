import {Cloud,db} from './cloud'
import { useState } from 'react'
import { Calendar, Home, Plus, Settings, Users } from 'lucide-react'
import { useAppStore } from './store/useAppStore'
import { PatientTab, Screen, UserAccount } from './types'
import { LoginScreen } from './screens/LoginScreen'
import { HomeScreen } from './screens/HomeScreen'
import { PatientsScreen } from './screens/PatientsScreen'
import { AgendaScreen } from './screens/AgendaScreen'
import { PatientRecordScreen } from './screens/PatientRecordScreen'
import { ConsultationScreen } from './screens/ConsultationScreen'
import { SettingsScreen } from './screens/SettingsScreen'

export function App({cloud}:{cloud?:Cloud}) {
  const store = useAppStore(cloud)
  const [currentUserId, setCurrentUserId] = useState<string | null>(cloud?.id??null)
  const [screen, setScreen] = useState<Screen>({ name: 'inicio' })

  const currentUser: UserAccount | undefined = currentUserId
    ? store.data.users.find((u) => u.id === currentUserId)
    : undefined

  if (!currentUser) {
    return (
      <LoginScreen
        users={store.data.users}
        onLogin={(user) => {
          setCurrentUserId(user.id)
          setScreen({ name: 'inicio' })
        }}
      />
    )
  }

  const userPermissions = store.data.permissions[currentUser.role]

  const openPatient = (patientId: string, tab?: PatientTab) => {
    setScreen({ name: 'ficha', patientId, tab })
  }

  const handleStartConsultation = async (patientId: string, appointmentId?: string) => {
    const consultationId = await store.startOrOpenConsultation(patientId, currentUser, appointmentId)
    if(consultationId)setScreen({ name: 'consulta', consultationId })
  }

  if (screen.name === 'consulta') {
    const consultation = store.data.consultations.find((c) => c.id === screen.consultationId)
    const patient = consultation
      ? store.data.patients.find((p) => p.id === consultation.patientId)
      : undefined

    if (consultation && patient) {
      const otherParticipants = (store.presenceMap[consultation.id] || []).filter(
        (p) => (cloud || Date.now() - p.ts < 15000) && p.id !== currentUser.id,
      )
      return (
        <ConsultationScreen
          onReview={cloud?()=>void cloud.review():undefined}
          live={cloud?store.liveState:undefined}
          consultation={consultation}
          patient={patient}
          allPatientConsultations={store.data.consultations.filter((c) => c.patientId === patient.id)}
          allPatientAppointments={store.data.appointments.filter((a) => a.patientId === patient.id)}
          currentUser={currentUser}
          permissions={userPermissions}
          isOffline={store.isOffline}
          hasUnsyncedLocal={store.hasUnsyncedLocal}
          lastSyncLabel={store.lastSyncLabel}
          otherParticipants={otherParticipants}
          onToggleOfflineSimulation={() => store.setIsOffline((v) => !v)}
          onAnnouncePresence={() => store.announcePresence(consultation.id, currentUser)}
          onLeave={() => store.leaveConsultation(consultation.id)}
          onBack={() => openPatient(patient.id)}
          onOpenFullRecord={() => openPatient(patient.id)}
          onOpenConsultation={(id) => setScreen({ name: 'consulta', consultationId: id })}
          onUpdateConsultation={(patch) => store.updateConsultation(consultation.id, patch, currentUser)}
          onSaveNow={()=>cloud?cloud.sync():Promise.resolve(true)}
          onFinalize={async () => {
            const ok = await store.finalizeConsultation(consultation.id, currentUser)
            if (ok) {
              setScreen({ name: 'inicio' })
            }
            return ok
          }}
          onAddStudy={(doc) => store.addStudyDocument(patient.id, doc)}
          onAddMedication={(med) => store.addMedication(patient.id, med)}
          onUpdateAntecedents={(ant) => store.updateAntecedents(patient.id, ant)}
          onAddNote={(note) => store.addPatientNote(patient.id, note)}
          onUpdateNote={(noteId, patch) => store.updatePatientNote(patient.id, noteId, patch)}
          onDeleteNote={(noteId) => store.deletePatientNote(patient.id, noteId)}
        />
      )
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Plus size={18} strokeWidth={2.5} />
          </div>
          <span className="brand-name">Gestión Médica</span>
        </div>

        {cloud&&<div style={{padding:12,overflowWrap:'anywhere',fontSize:13}}>
          <button type="button" className="btn btn-secondary" onClick={()=>void cloud.sync()}>Sincronizar</button>
          <p>{store.isOffline?'Sin conexión':store.lastSyncLabel}</p>
          {!!cloud.pending.length&&<button className="btn btn-secondary" onClick={()=>void cloud.review()}>Revisar pendientes ({cloud.pending.length})</button>}
        </div>}
        <nav className="nav-list">
          <button
            type="button"
            className={`nav-item ${screen.name === 'inicio' ? 'active' : ''}`}
            onClick={() => setScreen({ name: 'inicio' })}
          >
            <Home size={18} /> Inicio
          </button>
          <button
            type="button"
            className={`nav-item ${screen.name === 'pacientes' || screen.name === 'ficha' ? 'active' : ''}`}
            onClick={() => setScreen({ name: 'pacientes' })}
          >
            <Users size={18} /> Pacientes
          </button>
          <button
            type="button"
            className={`nav-item ${screen.name === 'agenda' ? 'active' : ''}`}
            onClick={() => setScreen({ name: 'agenda' })}
          >
            <Calendar size={18} /> Agenda
          </button>
          <button
            type="button"
            className={`nav-item ${screen.name === 'ajustes' ? 'active' : ''}`}
            onClick={() => setScreen({ name: 'ajustes' })}
          >
            <Settings size={18} /> Ajustes y usuarios
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className={`avatar ${currentUser.role === 'medica' ? 'avatar-doctor' : 'avatar-secretary'}`}>
            {currentUser.initials}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentUser.name}
            </div>
            <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>{currentUser.subtitle}</div>
          </div>
        </div>
      </aside>

      <main className="main-area">
        {screen.name === 'inicio' && (
          <HomeScreen
            consultations={store.data.consultations}
            appointments={store.data.appointments}
            patients={store.data.patients}
            attentionItems={store.data.attentionItems}
            onOpenAgenda={() => setScreen({ name: 'agenda' })}
            onOpenPatient={openPatient}
            onStartConsultation={handleStartConsultation}
            onResolveAttention={store.resolveAttentionItem}
          />
        )}

        {screen.name === 'pacientes' && (
          <PatientsScreen
            patients={store.data.patients}
            onOpenPatient={(id) => openPatient(id)}
            onSavePatient={(p) => store.upsertPatient(p)}
          />
        )}

        {screen.name === 'agenda' && (
          <AgendaScreen
            appointments={store.data.appointments}
            patients={store.data.patients}
            canManageAgenda={userPermissions.manageAgenda}
            onSaveAppointment={store.upsertAppointment}
            onChangeStatus={store.updateAppointmentStatus}
            onOpenPatient={(id) => openPatient(id)}
          />
        )}

        {screen.name === 'ficha' && (() => {
          const patient = store.data.patients.find((p) => p.id === screen.patientId)
          if (!patient) {
            return (
              <div className="card card-pad">
                <p>No se encontró el paciente.</p>
                <button type="button" className="btn btn-secondary" style={{ marginTop: 10 }} onClick={() => setScreen({ name: 'pacientes' })}>
                  Volver a Pacientes
                </button>
              </div>
            )
          }
          return (
            <PatientRecordScreen
              patient={patient}
              consultations={store.data.consultations.filter((c) => c.patientId === patient.id)}
              appointments={store.data.appointments.filter((a) => a.patientId === patient.id)}
              currentUser={currentUser}
              initialTab={screen.tab}
              onBack={() => setScreen({ name: 'pacientes' })}
              onStartConsultation={() => handleStartConsultation(patient.id)}
              onOpenConsultation={(consultationId) => setScreen({ name: 'consulta', consultationId })}
              onToggleArchive={() => store.toggleArchivePatient(patient.id)}
              onUpdatePatient={(p) => store.upsertPatient(p)}
              onAddStudy={(doc) => store.addStudyDocument(patient.id, doc)}
              onAddMedication={(med) => store.addMedication(patient.id, med)}
              onUpdateAntecedents={(ant) => store.updateAntecedents(patient.id, ant)}
              onAddNote={(note) => store.addPatientNote(patient.id, note)}
              onUpdateNote={(noteId, patch) => store.updatePatientNote(patient.id, noteId, patch)}
              onDeleteNote={(noteId) => store.deletePatientNote(patient.id, noteId)}
              onMarkForAttention={(item) =>
                store.addAttentionItem({
                  ...item,
                  patientId: patient.id,
                  title: patient.name,
                  createdByName: currentUser.name,
                })
              }
            />
          )
        })()}

        {screen.name === 'ajustes' && (
          <SettingsScreen connected={!!cloud}
            theme={store.data.theme}
            palette={store.data.palette}
            users={store.data.users}
            currentUser={currentUser}
            permissions={store.data.permissions}
            onSetTheme={store.setTheme}
            onSetPalette={store.setPalette}
            onTogglePermission={store.togglePermission}
            onSaveUser={cloud?u=>cloud.admin(u):store.upsertUser}
            onLogout={() => {
              if(!cloud){location.reload();return}
              void db.auth.signOut({scope:'local'}).finally(()=>location.reload())
            }}
          />
        )}
      </main>
    </div>
  )
}

export default App
