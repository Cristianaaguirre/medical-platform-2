import { Plus, Trash2 } from 'lucide-react'
import { Coverage, CoverageType, PamiModality } from '../types'

interface Props {
  coverages: Coverage[]
  onChange: (next: Coverage[]) => void
}

export function CoverageEditor({ coverages, onChange }: Props) {
  const handleAdd = () => {
    onChange([
      ...coverages,
      {
        id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        type: 'Obra social',
        provider: '',
        plan: '',
        memberNumber: '',
        notes: '',
        isPrimary: coverages.length === 0,
      },
    ])
  }

  const handleUpdate = (index: number, patch: Partial<Coverage>) => {
    const next = coverages.map((c, idx) => {
      if (idx !== index) return c
      const updated: Coverage = { ...c, ...patch }
      if (patch.type === 'PAMI') {
        updated.provider = 'PAMI'
        updated.pamiModality = updated.pamiModality || 'Cápita'
        updated.plan = updated.pamiModality
      } else if (patch.type === 'Particular') {
        updated.provider = 'Particular'
        updated.plan = 'Sin obra social'
        updated.pamiModality = undefined
        updated.memberNumber = '—'
      } else if (patch.type === 'Obra social') {
        if (updated.provider === 'PAMI' || updated.provider === 'Particular') {
          updated.provider = ''
        }
        updated.pamiModality = undefined
      }
      if (patch.pamiModality && updated.type === 'PAMI') {
        updated.plan = patch.pamiModality
      }
      return updated
    })
    onChange(next)
  }

  const handleRemove = (index: number) => {
    if (coverages.length <= 1) return
    const next = coverages.filter((_, idx) => idx !== index)
    if (!next.some((c) => c.isPrimary) && next.length > 0) {
      next[0] = { ...next[0], isPrimary: true }
    }
    onChange(next)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>Coberturas médicas</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={handleAdd}>
          <Plus size={14} /> Agregar otra cobertura
        </button>
      </div>

      {coverages.map((cov, idx) => (
        <div key={cov.id} className="coverage-card" style={{ gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--on-surface-variant)' }}>
              {idx === 0 ? 'Cobertura principal' : `Cobertura adicional ${idx}`}
            </span>
            {coverages.length > 1 && (
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                style={{ width: 26, height: 26, color: 'var(--error)' }}
                onClick={() => handleRemove(idx)}
                title="Quitar cobertura"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>

          <div className="form-grid-2">
            <label className="field">
              <span className="field-label">Tipo</span>
              <select
                className="select"
                value={cov.type}
                onChange={(e) => handleUpdate(idx, { type: e.target.value as CoverageType })}
              >
                <option value="PAMI">PAMI</option>
                <option value="Obra social">Obra social</option>
                <option value="Particular">Particular</option>
              </select>
            </label>

            {cov.type === 'PAMI' && (
              <label className="field">
                <span className="field-label">Modalidad PAMI</span>
                <select
                  className="select"
                  value={cov.pamiModality || 'Cápita'}
                  onChange={(e) => handleUpdate(idx, { pamiModality: e.target.value as PamiModality })}
                >
                  <option value="Cápita">Cápita</option>
                  <option value="Extra cápita">Extra cápita</option>
                </select>
              </label>
            )}

            {cov.type === 'Obra social' && (
              <label className="field">
                <span className="field-label">Nombre de obra social</span>
                <input
                  className="input"
                  value={cov.provider}
                  placeholder="Ej. OSDE, Swiss Medical, Medifé"
                  onChange={(e) => handleUpdate(idx, { provider: e.target.value })}
                />
              </label>
            )}
          </div>

          {cov.type !== 'Particular' && (
            <div className="form-grid-2">
              {cov.type === 'Obra social' && (
                <label className="field">
                  <span className="field-label">Plan</span>
                  <input
                    className="input"
                    value={cov.plan}
                    placeholder="Ej. Plan 310"
                    onChange={(e) => handleUpdate(idx, { plan: e.target.value })}
                  />
                </label>
              )}
              <label className="field">
                <span className="field-label">N.º de afiliado</span>
                <input
                  className="input mono"
                  value={cov.memberNumber}
                  onChange={(e) => handleUpdate(idx, { memberNumber: e.target.value })}
                />
              </label>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
