import { useState } from 'react'
import { Eye, EyeOff, Plus } from 'lucide-react'
import { UserAccount } from '../types'

interface Props {
  users: UserAccount[]
  onLogin: (user: UserAccount) => void
}

export function LoginScreen({ users, onLogin }: Props) {
  const [username, setUsername] = useState('dra.martinez')
  const [password, setPassword] = useState('123')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const match = users.find(
      (u) => u.active && u.username.toLowerCase() === username.trim().toLowerCase() && u.password === password,
    )
    if (!match) {
      setError('Usuario o contraseña incorrectos.')
      return
    }
    setError('')
    onLogin(match)
  }

  return (
    <div className="login-page">
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <div className="login-brand-mark">
          <Plus size={24} strokeWidth={2.4} />
        </div>
        <h1 style={{ fontSize: 28, lineHeight: '34px' }}>Gestión Médica</h1>
        <p style={{ color: 'var(--on-surface-variant)', marginTop: 4 }}>
          Acceso al sistema clínico de consultorio
        </p>
      </div>

      <form className="card login-card" onSubmit={handleSubmit}>
        <label className="field">
          <span className="field-label">Usuario</span>
          <input
            className="input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
          />
        </label>

        <label className="field">
          <span className="field-label">Contraseña</span>
          <div style={{ position: 'relative' }}>
            <input
              className="input"
              style={{ paddingRight: 38 }}
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label="Mostrar contraseña"
              style={{
                position: 'absolute',
                right: 8,
                top: '50%',
                transform: 'translateY(-50%)',
                border: 'none',
                background: 'transparent',
                color: 'var(--on-surface-variant)',
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--on-surface-variant)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={showPassword}
            onChange={(e) => setShowPassword(e.target.checked)}
          />
          Mostrar contraseña
        </label>

        {error && (
          <div className="pill pill-error" style={{ justifyContent: 'center', borderRadius: 8, padding: '8px 10px' }}>
            {error}
          </div>
        )}

        <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '11px 16px' }}>
          Ingresar
        </button>

        <div style={{ borderTop: '1px solid var(--outline-variant)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 11, color: 'var(--on-surface-variant)', textAlign: 'center' }}>
            Acceso rápido de prueba (clave: <span className="mono">123</span>)
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            {users.filter((u) => u.active).slice(0, 2).map((u) => (
              <button
                key={u.id}
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1 }}
                onClick={() => onLogin(u)}
              >
                {u.role === 'medica' ? 'Entrar como Médica' : 'Entrar como Secretaría'}
              </button>
            ))}
          </div>
        </div>
      </form>

      <p style={{ marginTop: 18, fontSize: 12, color: 'var(--on-surface-variant)' }}>
        Uso exclusivo para personal médico y secretaría autorizada.
      </p>
    </div>
  )
}
