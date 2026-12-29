import {emptyLive} from '../live'
import type {Cloud} from '../cloud'
import { useCallback, useEffect, useRef, useState } from 'react'
import { INITIAL_DATA } from '../data/seed'
import {
  AppData,
  Appointment,
  ColorPalette,
  Consultation,
  Coverage,
  EMPTY_ANTECEDENTS,
  Patient,
  PatientAntecedents,
  PatientNote,
  PatientTab,
  Permissions,
  Role,
  StudyCategory,
  StudyDocument,
  ThemeMode,
  UserAccount,
  Vitals,
  formatTodayISO,
  getInitials,
  isEditableToday,
} from '../types'

const STORAGE_KEY = 'gestion_medica_state_v2'
const CHANNEL_NAME = 'gestion_medica_realtime_v2'

type BroadcastMessage =
  | { type: 'DATA_UPDATED'; data: AppData; senderId: string }
  | {
      type: 'PRESENCE'
      consultationId: string
      user: { id: string; name: string; initials: string; role: Role }
      tabId: string
      ts: number
    }
  | { type: 'LEAVE_CONSULTATION'; consultationId: string; tabId: string }

function normalizeCategory(cat: string): StudyCategory {
  if (cat === 'Laboratorio' || cat === 'Documento' || cat === 'Imágenes' || cat === 'Otro') {
    return cat
  }
  return 'Documento'
}

function normalizeCoverage(c: Coverage): Coverage {
  if (c.type === 'PAMI' || c.type === 'Obra social' || c.type === 'Particular') return c
  const prov = (c.provider || '').toLowerCase()
  if (prov.includes('pami')) {
    return { ...c, type: 'PAMI', provider: 'PAMI', pamiModality: c.pamiModality || 'Cápita' }
  }
  if (prov.includes('particular')) {
    return { ...c, type: 'Particular', provider: 'Particular' }
  }
  return { ...c, type: 'Obra social' }
}

function normalizeAntecedents(raw: unknown): PatientAntecedents {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Partial<PatientAntecedents>
    return {
      familiares: obj.familiares || '',
      patologicos: obj.patologicos || '',
      quirurgicos: obj.quirurgicos || '',
      alergias: obj.alergias || '',
      otros: obj.otros || '',
    }
  }
  if (Array.isArray(raw)) {
    return { ...EMPTY_ANTECEDENTS, otros: raw.join('\n') }
  }
  return { ...EMPTY_ANTECEDENTS }
}

function migrateData(parsed: AppData): AppData {
  return {
    ...parsed,
    palette: parsed.palette || 'petroleo',
    patients: (parsed.patients || []).map((p) => {
      const legacyNotes = p.notes as unknown
      const migratedNotes: PatientNote[] = Array.isArray(legacyNotes)
        ? legacyNotes
        : typeof legacyNotes === 'string' && legacyNotes.trim()
          ? [
              {
                id: `n-mig-${p.id}`,
                title: 'Nota general',
                content: legacyNotes.trim(),
                createdAt: '29/12/2026',
                createdByName: 'Consultorio',
              },
            ]
          : []
      return {
        ...p,
        coverages: (p.coverages || []).map(normalizeCoverage),
        notes: migratedNotes,
        antecedents: normalizeAntecedents(p.antecedents),
        studies: (p.studies || []).map((s) => ({
          ...s,
          category: normalizeCategory(s.category),
        })),
      }
    }),
    appointments: (parsed.appointments || []).map((a) => ({
      ...a,
      status: a.status,
    })),
    consultations: (parsed.consultations || []).map((c) => ({
      ...c,
      vitals: {
        ...c.vitals,
        weight: c.vitals?.weight || '',
        height: c.vitals?.height || '',
        bloodPressure: c.vitals?.bloodPressure || '',
      },
    })),
  }
}

function loadInitialData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return INITIAL_DATA
    const parsed = JSON.parse(raw) as AppData
    if (!parsed || !Array.isArray(parsed.patients)) return INITIAL_DATA
    return migrateData(parsed)
  } catch {
    return INITIAL_DATA
  }
}

function nowLabel(): string {
  const now = new Date()
  const d = String(now.getDate()).padStart(2, '0')
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const y = now.getFullYear()
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  return `${d}/${m}/${y} ${hh}:${mm}`
}

export function useAppStore(cloud?:Cloud) {
  const [data, setData] = useState<AppData>(()=>cloud?.data??loadInitialData())
  const [isOffline, setIsOffline] = useState<boolean>(() => !navigator.onLine)
  const [hasUnsyncedLocal, setHasUnsyncedLocal] = useState<boolean>(false)
  const [lastSyncLabel, setLastSyncLabel] = useState<string>('Sincronizado')
  const [liveState,setLiveState]=useState(emptyLive)
  const [presenceMap, setPresenceMap] = useState<
    Record<
      string,
      Array<{ id: string; name: string; initials: string; role: Role; tabId: string; ts: number }>
    >
  >({})

  const tabIdRef = useRef<string>(`tab-${Math.random().toString(36).slice(2, 9)}`)
  const channelRef = useRef<BroadcastChannel | null>(null)
  const latestDataRef = useRef<AppData>(data)
  latestDataRef.current = data
  const isOfflineRef = useRef<boolean>(isOffline)
  isOfflineRef.current = isOffline

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', data.theme)
    document.documentElement.setAttribute('data-palette', data.palette || 'petroleo')
  }, [data.theme, data.palette])

  useEffect(()=>{
    if(!cloud)return
    return cloud.listen(()=>{
      latestDataRef.current=cloud.data
      setLiveState(cloud.state)
      setData(cloud.data)
      setHasUnsyncedLocal(!!cloud.pending.length)
      setLastSyncLabel(cloud.label)
      setIsOffline(cloud.locked||!navigator.onLine)
    },items=>{
      const map:typeof presenceMap={}
      for(const {user,room} of items){
        const u=cloud.data.users.find(x=>x.id===user&&x.active)
        if(u&&typeof room==='string'&&room.startsWith('con-'))(map[room]??=[]).push({...u,tabId:user,ts:Date.now()})
      }
      setPresenceMap(map)
    })
  },[cloud])

  // Load persisted SQLite state when running inside Tauri desktop app
  useEffect(() => {
    if (cloud||typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return
    let cancelled = false
    import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke<string | null>('load_local_state'))
      .then((raw) => {
        if (cancelled || !raw) return
        const parsed = JSON.parse(raw) as AppData
        if (parsed && Array.isArray(parsed.patients)) {
          setData(migrateData(parsed))
        }
      })
      .catch(() => {
        // Keep initial seed/local state if SQLite is empty or unavailable
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const handleOnline = () => setIsOffline(!!cloud?.locked)
    const handleOffline = () => setIsOffline(true)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  useEffect(() => {
    if (cloud||typeof BroadcastChannel === 'undefined') return
    const ch = new BroadcastChannel(CHANNEL_NAME)
    channelRef.current = ch

    ch.onmessage = (event: MessageEvent<BroadcastMessage>) => {
      const msg = event.data
      if (!msg) return
      if (msg.type === 'DATA_UPDATED' && msg.senderId !== tabIdRef.current) {
        if (!isOfflineRef.current) {
          setData(migrateData(msg.data))
          setLastSyncLabel('Actualizado en vivo')
        }
      }
      if (msg.type === 'PRESENCE' && msg.tabId !== tabIdRef.current) {
        setPresenceMap((prev) => {
          const list = (prev[msg.consultationId] || []).filter(
            (p) => p.tabId !== msg.tabId && Date.now() - p.ts < 15000,
          )
          return {
            ...prev,
            [msg.consultationId]: [...list, { ...msg.user, tabId: msg.tabId, ts: msg.ts }],
          }
        })
      }
      if (msg.type === 'LEAVE_CONSULTATION') {
        setPresenceMap((prev) => {
          const list = (prev[msg.consultationId] || []).filter((p) => p.tabId !== msg.tabId)
          return { ...prev, [msg.consultationId]: list }
        })
      }
    }

    const pruneTimer = window.setInterval(() => {
      const now = Date.now()
      setPresenceMap((prev) => {
        let changed = false
        const next: typeof prev = {}
        for (const [k, list] of Object.entries(prev)) {
          const fresh = list.filter((p) => now - p.ts < 15000)
          if (fresh.length !== list.length) changed = true
          if (fresh.length > 0) next[k] = fresh
        }
        return changed ? next : prev
      })
    }, 5000)

    return () => {
      window.clearInterval(pruneTimer)
      ch.close()
      channelRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!cloud && !isOffline && hasUnsyncedLocal) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(latestDataRef.current))
        channelRef.current?.postMessage({
          type: 'DATA_UPDATED',
          data: latestDataRef.current,
          senderId: tabIdRef.current,
        } satisfies BroadcastMessage)
        setHasUnsyncedLocal(false)
        setLastSyncLabel('Sincronizado al reconectar')
      } catch {
        // Keep unsynced flag
      }
    }
  }, [isOffline, hasUnsyncedLocal])

  const commit = useCallback((updater: (prev: AppData) => AppData) => {
    if(cloud){cloud.commit(updater(cloud.data));return}
    setData((prev) => {
      const next = updater(prev)
      try {
        const serialized = JSON.stringify(next)
        localStorage.setItem(STORAGE_KEY, serialized)
        if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
          import('@tauri-apps/api/core')
            .then(({ invoke }) =>
              invoke('save_local_state', {
                payload: serialized,
                updatedAt: new Date().toISOString(),
              }),
            )
            .catch(() => {
              // Keep localStorage fallback
            })
        }
      } catch {
        // Storage quota fallback
      }
      if (isOfflineRef.current) {
        setHasUnsyncedLocal(true)
        setLastSyncLabel('Guardado solo en este equipo')
      } else {
        channelRef.current?.postMessage({
          type: 'DATA_UPDATED',
          data: next,
          senderId: tabIdRef.current,
        } satisfies BroadcastMessage)
        setHasUnsyncedLocal(false)
        setLastSyncLabel('Sincronización activa')
      }
      return next
    })
  }, [])

  const announcePresence = useCallback((consultationId: string, user: UserAccount) => {
    if(cloud){if(cloud.active!==consultationId)cloud.track(consultationId);return}
    channelRef.current?.postMessage({
      type: 'PRESENCE',
      consultationId,
      user: { id: user.id, name: user.name, initials: user.initials, role: user.role },
      tabId: tabIdRef.current,
      ts: Date.now(),
    } satisfies BroadcastMessage)
  }, [])

  const leaveConsultation = useCallback((consultationId: string) => {
    if(cloud){cloud.track('');return}
    channelRef.current?.postMessage({
      type: 'LEAVE_CONSULTATION',
      consultationId,
      tabId: tabIdRef.current,
    } satisfies BroadcastMessage)
  }, [])

  const setTheme = useCallback(
    (theme: ThemeMode) => {
      commit((prev) => ({ ...prev, theme }))
    },
    [commit],
  )

  const setPalette = useCallback(
    (palette: ColorPalette) => {
      commit((prev) => ({ ...prev, palette }))
    },
    [commit],
  )

  const togglePermission = useCallback(
    (role: Role, key: keyof Permissions) => {
      if(cloud){
        const before=cloud.data.permissions[role]
        void cloud.sync([{kind:'permissions',id:role,before,body:{...before,[key]:!before[key]}}])
        return
      }
      commit((prev) => ({
        ...prev,
        permissions: {
          ...prev.permissions,
          [role]: {
            ...prev.permissions[role],
            [key]: !prev.permissions[role][key],
          },
        },
      }))
    },
    [commit],
  )

  const upsertUser = useCallback(
    (user: Omit<UserAccount, 'id' | 'initials'> & { id?: string }) => {
      commit((prev) => {
        const initials = getInitials(user.name)
        if (user.id) {
          return {
            ...prev,
            users: prev.users.map((u) => (u.id === user.id ? { ...u, ...user, initials } : u)),
          }
        }
        const newUser: UserAccount = {
          ...user,
          id: `u-${crypto.randomUUID()}`,
          initials,
        }
        return { ...prev, users: [...prev.users, newUser] }
      })
    },
    [commit],
  )

  const upsertPatient = useCallback(
    (
      patient: Omit<
        Patient,
        'id' | 'initials' | 'recordNumber' | 'studies' | 'medications' | 'antecedents' | 'notes' | 'archived'
      > & { id?: string },
    ) => {
      let savedId = patient.id || ''
      commit((prev) => {
        const initials = getInitials(patient.name)
        if (patient.id) {
          return {
            ...prev,
            patients: prev.patients.map((p) =>
              p.id === patient.id ? { ...p, ...patient, initials } : p,
            ),
          }
        }
        savedId = `p-${crypto.randomUUID()}`
        const nextNum = cloud?String(Date.now()):String(10488 + prev.patients.length)
        const newPatient: Patient = {
          id: savedId,
          recordNumber: nextNum,
          name: patient.name,
          initials,
          dni: patient.dni,
          birthDate: patient.birthDate,
          phones: patient.phones,
          emergencyPhone: patient.emergencyPhone,
          archived: false,
          coverages: patient.coverages,
          studies: [],
          medications: [],
          antecedents: { ...EMPTY_ANTECEDENTS },
          notes: [],
        }
        return { ...prev, patients: [newPatient, ...prev.patients] }
      })
      return savedId
    },
    [commit],
  )

  const toggleArchivePatient = useCallback(
    (patientId: string) => {
      commit((prev) => ({
        ...prev,
        patients: prev.patients.map((p) =>
          p.id === patientId ? { ...p, archived: !p.archived } : p,
        ),
      }))
    },
    [commit],
  )

  const addStudyDocument = useCallback(
    (patientId: string, doc: Omit<StudyDocument, 'id'>) => {
      commit((prev) => ({
        ...prev,
        patients: prev.patients.map((p) =>
          p.id === patientId
            ? { ...p, studies: [{ ...doc, id: `s-${crypto.randomUUID()}` }, ...p.studies] }
            : p,
        ),
      }))
    },
    [commit],
  )

  const addMedication = useCallback(
    (patientId: string, med: { name: string; dose: string; frequency: string }) => {
      commit((prev) => ({
        ...prev,
        patients: prev.patients.map((p) =>
          p.id === patientId
            ? {
                ...p,
                medications: [
                  {
                    id: `m-${crypto.randomUUID()}`,
                    name: med.name,
                    dose: med.dose,
                    frequency: med.frequency,
                    since: new Date().toLocaleDateString('es-AR', {
                      month: '2-digit',
                      year: 'numeric',
                    }),
                    active: true,
                  },
                  ...p.medications,
                ],
              }
            : p,
        ),
      }))
    },
    [commit],
  )

  const updateAntecedents = useCallback(
    (patientId: string, antecedents: PatientAntecedents) => {
      commit((prev) => ({
        ...prev,
        patients: prev.patients.map((p) => (p.id === patientId ? { ...p, antecedents } : p)),
      }))
    },
    [commit],
  )

  const addPatientNote = useCallback(
    (patientId: string, note: { title: string; content: string; createdByName: string }) => {
      const ts = nowLabel()
      commit((prev) => ({
        ...prev,
        patients: prev.patients.map((p) =>
          p.id === patientId
            ? {
                ...p,
                notes: [
                  {
                    id: `n-${crypto.randomUUID()}`,
                    title: note.title.trim() || 'Nota',
                    content: note.content.trim(),
                    createdAt: ts,
                    createdByName: note.createdByName,
                  },
                  ...p.notes,
                ],
              }
            : p,
        ),
      }))
    },
    [commit],
  )

  const updatePatientNote = useCallback(
    (patientId: string, noteId: string, patch: { title: string; content: string }) => {
      commit((prev) => ({
        ...prev,
        patients: prev.patients.map((p) =>
          p.id === patientId
            ? {
                ...p,
                notes: p.notes.map((n) =>
                  n.id === noteId
                    ? { ...n, title: patch.title.trim() || 'Nota', content: patch.content.trim() }
                    : n,
                ),
              }
            : p,
        ),
      }))
    },
    [commit],
  )

  const deletePatientNote = useCallback(
    (patientId: string, noteId: string) => {
      commit((prev) => ({
        ...prev,
        patients: prev.patients.map((p) =>
          p.id === patientId ? { ...p, notes: p.notes.filter((n) => n.id !== noteId) } : p,
        ),
      }))
    },
    [commit],
  )

  const addAttentionItem = useCallback(
    (item: {
      patientId: string
      title: string
      subtitle: string
      badge: string
      badgeTone: 'error' | 'warning' | 'info'
      targetTab: PatientTab
      createdByName: string
    }) => {
      commit((prev) => ({
        ...prev,
        attentionItems: [
          {
            ...item,
            id: `att-${crypto.randomUUID()}`,
            actionLabel: item.targetTab === 'Estudios' ? 'Revisar estudio' : 'Abrir ficha',
            createdAt: nowLabel(),
          },
          ...prev.attentionItems,
        ],
      }))
    },
    [commit],
  )

  const resolveAttentionItem = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        attentionItems: prev.attentionItems.filter((a) => a.id !== id),
      }))
    },
    [commit],
  )

  const upsertAppointment = useCallback(
    (appt: Omit<Appointment, 'id'> & { id?: string }) => {
      commit((prev) => {
        if (appt.id) {
          return {
            ...prev,
            appointments: prev.appointments.map((a) => (a.id === appt.id ? { ...a, ...appt } : a)),
          }
        }
        return {
          ...prev,
          appointments: [...prev.appointments, { ...appt, id: `a-${crypto.randomUUID()}` }],
        }
      })
    },
    [commit],
  )

  const updateAppointmentStatus = useCallback(
    (appointmentId: string, status: Appointment['status']) => {
      commit((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) => (a.id === appointmentId ? { ...a, status } : a)),
      }))
    },
    [commit],
  )

  const startOrOpenConsultation = useCallback(
    async (patientId: string, user: UserAccount, appointmentId?: string) => {
      const existing = latestDataRef.current.consultations.find(
        (c) =>
          c.status === 'open' &&
          ((appointmentId && c.patientId===patientId && c.appointmentId === appointmentId) ||
            (!appointmentId && c.patientId === patientId)),
      )
      if (existing) return existing.id

      const newId = `con-${crypto.randomUUID()}`
      const today = formatTodayISO()
      const newConsult: Consultation = {
        id: newId,
        patientId,
        appointmentId,
        date: today,
        title: 'Control clínico ambulatorio',
        status: 'open',
        vitals: {
          weight: '',
          height: '',
          bloodPressure: '',
        },
        evolution: '',
        createdById: user.id,
        createdByName: user.name,
        updatedAt: nowLabel(),
        updatedByName: user.name,
      }
      const appointment=latestDataRef.current.appointments.find(a=>a.id===appointmentId)
      if(cloud&&!cloud.locked&&appointment&&navigator.onLine&&!isOfflineRef.current&&!cloud.pending.length){
        return cloud.openAppointment(appointment,newConsult)
      }
      commit((prev) => ({
        ...prev,
        consultations: [newConsult, ...prev.consultations],
        appointments: appointmentId
          ? prev.appointments.map((a) =>
              a.id === appointmentId
                ? { ...a, consultationId: newId, status: a.status === 'Atendido' ? a.status : 'En espera' }
                : a,
            )
          : prev.appointments,
      }))
      return newId
    },
    [commit],
  )

  // Always saves directly on the consultation, only editable on the same day
  const updateConsultation = useCallback(
    (
      consultationId: string,
      patch: { vitals?: Partial<Vitals>; evolution?: string; title?: string },
      user: UserAccount,
    ) => {
      commit((prev) => ({
        ...prev,
        consultations: prev.consultations.map((c) => {
          if (c.id !== consultationId || c.status!=='open' || !isEditableToday(c.date)) return c
          return {
            ...c,
            title: patch.title ?? c.title,
            vitals: patch.vitals ? {...c.vitals,...patch.vitals} : c.vitals,
            evolution: patch.evolution ?? c.evolution,
            updatedAt: nowLabel(),
            updatedByName: user.name,
          }
        }),
      }))
    },
    [commit],
  )

  const finalizeConsultation = useCallback(
    async (consultationId: string, user: UserAccount) => {
      if (cloud?.locked||isOfflineRef.current) return false
      const ts = nowLabel()
      const dateLabel = ts.split(' ')[0]
      const close=(prev:AppData):AppData=>{
        const target = prev.consultations.find((c) => c.id === consultationId)
        if (!target) return prev
        return {
          ...prev,
          consultations: prev.consultations.map((c) =>
            c.id === consultationId
              ? {
                  ...c,
                  status: 'closed',
                  finalizedById: user.id,
                  finalizedByName: user.name,
                  finalizedAt: ts,
                  updatedAt: ts,
                  updatedByName: user.name,
                }
              : c,
          ),
          appointments: target.appointmentId
            ? prev.appointments.map((a) =>
                a.id === target.appointmentId ? { ...a, status: 'Atendido' } : a,
              )
            : prev.appointments,
          patients: prev.patients.map((p) =>
            p.id === target.patientId ? { ...p, lastConsultationDate: dateLabel } : p,
          ),
        }
      }
      if(cloud){
        if(Object.keys(cloud.state.preview).length||cloud.state.collision)return false
        if(cloud.busy)return false
        if(cloud.pending.length){
          const reviewed=cloud.data.consultations.find(c=>c.id===consultationId)
          if(!await cloud.sync())return false
          const saved=cloud.data.consultations.find(c=>c.id===consultationId)
          if(!saved||!reviewed||saved.evolution!==reviewed.evolution||saved.title!==reviewed.title||
            (Object.keys(saved.vitals) as (keyof Vitals)[]).some(k=>saved.vitals[k]!==reviewed.vitals[k])){
            alert('Llegaron cambios de otro equipo. Revisá la consulta antes de finalizar.')
            return false
          }
        }
        if(!cloud.data.consultations.some(x=>x.id===consultationId&&x.status==='open'))return false
        return cloud.sync(cloud.diff(close(cloud.data)),true)
      }
      commit(close)
      return true
    },
    [commit],
  )

  return {
    data,
    isOffline,
    setIsOffline,
    hasUnsyncedLocal,
    lastSyncLabel,
    liveState,
    presenceMap,
    announcePresence,
    leaveConsultation,
    setTheme,
    setPalette,
    togglePermission,
    upsertUser,
    upsertPatient,
    toggleArchivePatient,
    addStudyDocument,
    addMedication,
    updateAntecedents,
    addPatientNote,
    updatePatientNote,
    deletePatientNote,
    addAttentionItem,
    resolveAttentionItem,
    upsertAppointment,
    updateAppointmentStatus,
    startOrOpenConsultation,
    updateConsultation,
    finalizeConsultation,
  }
}
