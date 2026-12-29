import { useState } from 'react'
import { CheckCircle2, LogOut, Moon, Sun, UserPlus, X } from 'lucide-react'
import {
  ColorPalette,
  PERMISSION_LABELS,
  Permissions,
  Role,
  ThemeMode,
  UserAccount,
} from '../types'

const PALETTE_OPTIONS: Array<{ id: ColorPalette; label: string; color: string }> = [
  { id: 'petroleo', label: 'Petróleo', color: '#0F5C66' },
  { id: 'morado', label: 'Lavanda', color: '#6E56A8' },
  { id: 'verde', label: 'Salvia', color: '#3B7A5E' },
  { id: 'rosa', label: 'Malva', color: '#A34D6D' },
]

interface Props {
  connected:boolean
  theme: ThemeMode
  palette: ColorPalette
  users: UserAccount[]
  currentUser: UserAccount
  permissions: Record<Role, Permissions>
  onSetTheme: (theme: ThemeMode) => void
  onSetPalette: (palette: ColorPalette) => void
  onTogglePermission: (role: Role, key: keyof Permissions) => void
  onSaveUser: (user: Omit<UserAccount, 'id' | 'initials'> & { id?: string }) => void | Promise<boolean>
  onLogout: () => void
}

export function SettingsScreen({
  connected,
  theme,
  palette,
  users,
  currentUser,
  permissions,
  onSetTheme,
  onSetPalette,
  onTogglePermission,
  onSaveUser,
  onLogout,
}: Props) {
  const [showUserModal, setShowUserModal] = useState(false)
  const [editing, setEditing] = useState<UserAccount | null>(null)
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('123')
  const [role, setRole] = useState<Role>('secretaria')
  const [license, setLicense] = useState('')
  const [active, setActive] = useState(true)

  const openNewUser = () => {
    setEditing(null)
    setName('')
    setUsername('')
    setPassword('123')
    setRole('secretaria')
    setLicense('')
    setActive(true)
    setShowUserModal(true)
  }

  const openEditUser = (u: UserAccount) => {
    setEditing(u)
    setName(u.name)
    setUsername(u.username)
    setPassword(u.password)
    setRole(u.role)
    setLicense(u.license || '')
    setActive(u.active)
    setShowUserModal(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !username.trim()) return
    const saved=await onSaveUser({
      id: editing?.id,
      name: name.trim(),
      username: username.trim(),
      password: password || '123',
      role,
      subtitle: role === 'medica' ? 'Médica clínica' : 'Secretaría',
      license: role === 'medica' ? license.trim() : undefined,
      active,
    })
    if(saved!==false)setShowUserModal(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1 className="page-title">Ajustes y usuarios</h1>
          <p className="page-subtitle">Preferencias visuales del consultorio, cuentas activas y permisos editables por rol.</p>
        </div>
      </div>

      <section className="card card-pad">
        <h2 className="card-title">Apariencia</h2>
        <p style={{ fontSize: 13, color: 'var(--on-surface-variant)', margin: '4px 0 14px' }}>
          Elegí entre apariencia clara para consultorio iluminado o apariencia oscura.
        </p>
        <div className="theme-grid">
          <button
            type="button"
            className={`theme-option ${theme === 'light' ? 'active' : ''}`}
            onClick={() => onSetTheme('light')}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Sun size={18} />
              <div>
                <div style={{ fontWeight: 600 }}>Clara</div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>Fondo luminoso de alto contraste</div>
              </div>
            </div>
            {theme === 'light' && <CheckCircle2 size={18} color="var(--primary)" />}
          </button>

          <button
            type="button"
            className={`theme-option ${theme === 'dark' ? 'active' : ''}`}
            onClick={() => onSetTheme('dark')}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Moon size={18} />
              <div>
                <div style={{ fontWeight: 600 }}>Oscura</div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>Menor brillo para jornadas extensas</div>
              </div>
            </div>
            {theme === 'dark' && <CheckCircle2 size={18} color="var(--primary)" />}
          </button>
        </div>

        <div style={{ marginTop: 18 }}>
          <h3 style={{ fontSize: 14, marginBottom: 10 }}>Paleta de colores</h3>
          <div className="palette-grid">
            {PALETTE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`palette-card ${palette === opt.id ? 'active' : ''}`}
                onClick={() => onSetPalette(opt.id)}
              >
                <span className="palette-swatch" style={{ background: opt.color }} />
                <span style={{ fontSize: 13, fontWeight: 600 }}>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Cuentas del equipo</h2>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              {connected?'Vinculá el correo de una cuenta registrada y confirmada en Supabase.':'Usuarios habilitados para operar en este consultorio.'}
            </p>
          </div>
          <button type="button" className="btn btn-secondary" disabled={connected&&!permissions[currentUser.role].manageUsers} onClick={openNewUser}>
            <UserPlus size={15} /> Agregar usuario
          </button>
        </div>
        <div>
          {users.map((u) => (
            <div key={u.id} className="list-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className={`avatar ${u.role === 'medica' ? 'avatar-doctor' : 'avatar-secretary'}`}>
                  {u.initials}
                </div>
                <div>
                  <div style={{ fontWeight: 600 }}>{u.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                    Usuario: <span className="mono">{u.username}</span>
                    {u.license ? ` · ${u.license}` : ''}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className={`pill ${u.role === 'medica' ? 'pill-info' : 'pill-tertiary'}`}>
                  {u.role === 'medica' ? 'Médica' : 'Secretaría'} · {u.id === currentUser.id ? 'Sesión actual' : u.active ? 'Activa' : 'Inactiva'}
                </span>
                <button type="button" className="btn btn-secondary btn-sm" disabled={connected&&(!permissions[currentUser.role].manageUsers||currentUser.id===u.id)} onClick={() => openEditUser(u)}>
                  Editar
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card table-wrap">
        <div className="card-header">
          <div>
            <h2 className="card-title">Permisos por rol</h2>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              Todos los permisos son editables. Los cambios se aplican de inmediato.
            </p>
          </div>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Acción</th>
              <th>Médica</th>
              <th>Secretaría</th>
            </tr>
          </thead>
          <tbody>
            {PERMISSION_LABELS.map(({ key, label }) => (
              <tr key={key}>
                <td style={{ fontWeight: 500 }}>{label}</td>
                <td>
                  <label className="toggle">
                    <input
                      type="checkbox"
                      disabled={connected&&!permissions[currentUser.role].manageUsers} checked={permissions.medica[key]}
                      onChange={() => onTogglePermission('medica', key)}
                    />
                    <span className="toggle-track" />
                    <span style={{ color: permissions.medica[key] ? 'var(--success)' : 'var(--on-surface-variant)' }}>
                      {permissions.medica[key] ? 'Permitido' : 'Deshabilitado'}
                    </span>
                  </label>
                </td>
                <td>
                  <label className="toggle">
                    <input
                      type="checkbox"
                      disabled={connected&&!permissions[currentUser.role].manageUsers} checked={permissions.secretaria[key]}
                      onChange={() => onTogglePermission('secretaria', key)}
                    />
                    <span className="toggle-track" />
                    <span style={{ color: permissions.secretaria[key] ? 'var(--success)' : 'var(--on-surface-variant)' }}>
                      {permissions.secretaria[key] ? 'Permitido' : 'Deshabilitado'}
                    </span>
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card card-pad" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 className="card-title">Sesión activa</h2>
          <p style={{ fontSize: 13, color: 'var(--on-surface-variant)', marginTop: 2 }}>
            Cerrá tu sesión al finalizar la jornada en este equipo.
          </p>
        </div>
        <button type="button" className="btn btn-danger-outline" onClick={onLogout}>
          <LogOut size={15} /> Cerrar sesión
        </button>
      </section>

      {showUserModal && (
        <div className="modal-backdrop" onClick={() => setShowUserModal(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSave}>
            <div className="card-header">
              <h2 className="card-title">{editing ? 'Editar usuario' : 'Agregar usuario'}</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShowUserModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <label className="field">
                <span className="field-label">Nombre completo *</span>
                <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">{connected?'Correo confirmado *':'Usuario *'}</span>
                  <input className="input mono" type={connected?'email':'text'} disabled={connected&&!!editing} required value={username} onChange={(e) => setUsername(e.target.value)} />
                </label>
                {!connected&&<label className="field">
                  <span className="field-label">Contraseña</span>
                  <input className="input mono" value={password} onChange={(e) => setPassword(e.target.value)} />
                </label>}
              </div>
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Rol</span>
                  <select className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                    <option value="medica">Médica</option>
                    <option value="secretaria">Secretaría</option>
                  </select>
                </label>
                {role === 'medica' && (
                  <label className="field">
                    <span className="field-label">Matrícula</span>
                    <input className="input mono" value={license} onChange={(e) => setLicense(e.target.value)} placeholder="MN 142.890" />
                  </label>
                )}
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                Cuenta activa
              </label>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowUserModal(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar usuario
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
