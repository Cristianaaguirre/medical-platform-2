import { useMemo, useState } from 'react'
import { Search, UserPlus, X } from 'lucide-react'
import {
  Coverage,
  CoverageType,
  PamiModality,
  Patient,
  formatCoverageLabel,
  getAgeFromBirthDate,
} from '../types'
import { CoverageEditor } from '../components/CoverageEditor'

interface Props {
  patients: Patient[]
  onOpenPatient: (patientId: string) => void
  onSavePatient: (patient: {
    name: string
    dni: string
    birthDate: string
    phones: string
    emergencyPhone: string
    coverages: Coverage[]
  }) => string
}

export function PatientsScreen({ patients, onOpenPatient, onSavePatient }: Props) {
  const [query, setQuery] = useState('')
  const [coverageFilter, setCoverageFilter] = useState<'all' | CoverageType>('all')
  const [pamiSubFilter, setPamiSubFilter] = useState<'all' | PamiModality>('all')
  const [sortBy, setSortBy] = useState<'name' | 'dni'>('name')
  const [showArchived, setShowArchived] = useState(false)
  const [showNewModal, setShowNewModal] = useState(false)

  // New patient form state
  const [name, setName] = useState('')
  const [dni, setDni] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [phones, setPhones] = useState('')
  const [emergencyPhone, setEmergencyPhone] = useState('')
  const [coverages, setCoverages] = useState<Coverage[]>([
    {
      id: 'c-new-1',
      type: 'PAMI',
      provider: 'PAMI',
      plan: 'Cápita',
      pamiModality: 'Cápita',
      memberNumber: '',
      notes: '',
      isPrimary: true,
    },
  ])

  const activeCount = patients.filter((p) => !p.archived).length
  const archivedCount = patients.filter((p) => p.archived).length

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return patients
      .filter((p) => p.archived === showArchived)
      .filter((p) => {
        if (!q) return true
        return (
          p.name.toLowerCase().includes(q) ||
          p.dni.replace(/\./g, '').includes(q.replace(/\./g, ''))
        )
      })
      .filter((p) => {
        if (coverageFilter === 'all') return true
        if (coverageFilter === 'PAMI') {
          return p.coverages.some((c) => {
            if (c.type !== 'PAMI') return false
            if (pamiSubFilter === 'all') return true
            return (c.pamiModality || 'Cápita') === pamiSubFilter
          })
        }
        return p.coverages.some((c) => c.type === coverageFilter)
      })
      .sort((a, b) => (sortBy === 'name' ? a.name.localeCompare(b.name) : a.dni.localeCompare(b.dni)))
  }, [patients, showArchived, query, coverageFilter, pamiSubFilter, sortBy])

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !dni.trim()) return
    const savedId = onSavePatient({
      name: name.trim(),
      dni: dni.trim(),
      birthDate: birthDate.trim() || '01/01/1990',
      phones: phones.trim() || '—',
      emergencyPhone: emergencyPhone.trim() || '—',
      coverages: coverages.map((c, idx) => ({
        ...c,
        isPrimary: idx === 0,
        provider: c.type === 'PAMI' ? 'PAMI' : c.type === 'Particular' ? 'Particular' : c.provider.trim() || 'Obra social',
      })),
    })
    setShowNewModal(false)
    setName('')
    setDni('')
    setBirthDate('')
    setPhones('')
    setEmergencyPhone('')
    setCoverages([
      {
        id: `c-new-${Date.now()}`,
        type: 'PAMI',
        provider: 'PAMI',
        plan: 'Cápita',
        pamiModality: 'Cápita',
        memberNumber: '',
        notes: '',
        isPrimary: true,
      },
    ])
    if (savedId) onOpenPatient(savedId)
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pacientes</h1>
          <p className="page-subtitle">Padrón de pacientes del consultorio y acceso rápido a cada historia clínica.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowNewModal(true)}>
          <UserPlus size={16} /> Nuevo paciente
        </button>
      </div>

      <div className="toolbar">
        <div className="input-with-icon" style={{ flex: '1 1 220px', maxWidth: 290 }}>
          <Search size={15} className="icon-left" />
          <input
            className="input"
            placeholder="Buscar por nombre o DNI..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <select
          className="select"
          style={{ width: 'auto', minWidth: 170 }}
          value={coverageFilter}
          onChange={(e) => {
            const val = e.target.value as 'all' | CoverageType
            setCoverageFilter(val)
            if (val !== 'PAMI') setPamiSubFilter('all')
          }}
        >
          <option value="all">Todas las coberturas</option>
          <option value="PAMI">PAMI</option>
          <option value="Obra social">Obra social</option>
          <option value="Particular">Particular</option>
        </select>

        {coverageFilter === 'PAMI' && (
          <div className="segmented">
            <button
              type="button"
              className={pamiSubFilter === 'all' ? 'active' : ''}
              onClick={() => setPamiSubFilter('all')}
            >
              Todo
            </button>
            <button
              type="button"
              className={pamiSubFilter === 'Cápita' ? 'active' : ''}
              onClick={() => setPamiSubFilter('Cápita')}
            >
              Cápita
            </button>
            <button
              type="button"
              className={pamiSubFilter === 'Extra cápita' ? 'active' : ''}
              onClick={() => setPamiSubFilter('Extra cápita')}
            >
              Extracápita
            </button>
          </div>
        )}

        <select
          className="select"
          style={{ width: 'auto', minWidth: 165 }}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'name' | 'dni')}
        >
          <option value="name">Ordenar: Nombre (A–Z)</option>
          <option value="dni">Ordenar: DNI</option>
        </select>

        <div className="segmented" style={{ marginLeft: 'auto' }}>
          <button type="button" className={!showArchived ? 'active' : ''} onClick={() => setShowArchived(false)}>
            Activos ({activeCount})
          </button>
          <button type="button" className={showArchived ? 'active' : ''} onClick={() => setShowArchived(true)}>
            Archivados ({archivedCount})
          </button>
        </div>
      </div>

      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>DNI</th>
              <th>Edad</th>
              <th>Coberturas</th>
              <th>Última consulta</th>
              <th style={{ textAlign: 'right' }}>Acción</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', color: 'var(--on-surface-variant)', padding: 28 }}>
                  No se encontraron pacientes con esos filtros.
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 600 }}>{p.name}</td>
                  <td className="mono">{p.dni}</td>
                  <td className="tabular">{getAgeFromBirthDate(p.birthDate)} años</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {p.coverages.map((c) => (
                        <span key={c.id} className="pill pill-info">
                          {formatCoverageLabel(c)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="tabular">{p.lastConsultationDate || '—'}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenPatient(p.id)}>
                      Abrir ficha
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showNewModal && (
        <div className="modal-backdrop" onClick={() => setShowNewModal(false)}>
          <form className="modal-card" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()} onSubmit={handleCreate}>
            <div className="card-header">
              <h2 className="card-title">Nuevo paciente</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShowNewModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Nombre completo *</span>
                  <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field-label">DNI *</span>
                  <input className="input mono" required value={dni} onChange={(e) => setDni(e.target.value)} placeholder="34.812.405" />
                </label>
              </div>
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Fecha de nacimiento</span>
                  <input className="input mono" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} placeholder="dd/mm/aaaa" />
                </label>
                <label className="field">
                  <span className="field-label">Teléfonos</span>
                  <input className="input" value={phones} onChange={(e) => setPhones(e.target.value)} />
                </label>
              </div>
              <label className="field">
                <span className="field-label">Teléfono de emergencia</span>
                <input className="input" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} placeholder="Nombre, vínculo y número" />
              </label>

              <div style={{ borderTop: '1px solid var(--outline-variant)', paddingTop: 12 }}>
                <CoverageEditor coverages={coverages} onChange={setCoverages} />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowNewModal(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Registrar paciente
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
