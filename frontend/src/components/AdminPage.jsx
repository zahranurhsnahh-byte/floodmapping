import { useEffect, useState } from 'react'
import { ArrowRight, Droplets, Eye, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react'
import AdminPanel from './AdminPanel.jsx'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

async function request(path, body) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Permintaan autentikasi gagal.')
  return result
}

function LoginForm({ onLogin, busy, disabled }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [validationError, setValidationError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setValidationError('')
    if (!username.trim() || !password) {
      setValidationError('Username atau email dan password wajib diisi.')
      return
    }
    await onLogin(username.trim(), password)
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8">
      <div>
        <p className="text-sm font-semibold text-blue-800">Area terbatas</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">Login Administrator</h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">Masuk untuk mengelola informasi FloodMapping.</p>
      </div>
      {validationError && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {validationError}
        </p>
      )}
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Username atau email</span>
        <input
          autoComplete="username"
          autoCapitalize="none"
          aria-required="true"
          maxLength={100}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className="field-control"
          placeholder="Masukkan username atau email"
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Password</span>
        <span className="relative block">
          <input
            autoComplete="current-password"
            aria-required="true"
            maxLength={1024}
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="field-control pr-12"
            placeholder="Masukkan password"
          />
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
            aria-pressed={showPassword}
            className="absolute inset-y-0 right-0 inline-flex items-center px-3 text-slate-500 hover:text-blue-900"
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </span>
      </label>
      <button
        disabled={busy || disabled}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 focus:outline-none focus:ring-4 focus:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? 'Memeriksa akun...' : 'Login'}
        {!busy && <ArrowRight size={17} />}
      </button>
      <p className="flex items-start gap-2 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">
        <LockKeyhole size={15} className="mt-0.5 shrink-0 text-blue-800" />
        Sesi admin dilindungi cookie HttpOnly dan akan berakhir otomatis.
      </p>
    </form>
  )
}

export default function AdminPage({ events, facilities, regions, information, riskAreas, riskPolygons = [], onSaved }) {
  const [session, setSession] = useState(null)
  const [checking, setChecking] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [configurationError, setConfigurationError] = useState('')

  useEffect(() => {
    let active = true
    request('/admin/session').then((result) => {
      if (active) setSession(result)
    }).catch((sessionError) => {
      if (!active) return
      if (sessionError.message.includes('belum dikonfigurasi')) {
        setConfigurationError(sessionError.message)
      } else if (!sessionError.message.includes('tidak valid atau telah berakhir')) {
        setError(sessionError.message)
      }
    }).finally(() => {
      if (active) setChecking(false)
    })
    return () => { active = false }
  }, [])

  async function signIn(username, password) {
    setBusy(true)
    setError('')
    try {
      setSession(await request('/admin/login', { username, password }))
    } catch (loginError) {
      setError(loginError.message)
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setError('')
    try {
      await request('/admin/logout', {})
      setSession(null)
    } catch (logoutError) {
      setError(logoutError.message)
    }
  }

  if (checking) {
    return <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Memeriksa sesi administrator...</div>
  }

  if (session) {
    return (
      <div className="space-y-4">
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        <AdminPanel
          username={session.username}
          onLogout={signOut}
          events={events}
          facilities={facilities}
          regions={regions}
          information={information}
          riskAreas={riskAreas}
          riskPolygons={riskPolygons}
          onSaved={onSaved}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto grid max-w-5xl items-center gap-8 py-4 lg:grid-cols-[1fr_0.9fr] lg:gap-12">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blue-950 via-blue-900 to-cyan-800 p-7 text-white shadow-xl shadow-blue-950/15 sm:p-10">
        <div className="absolute -right-12 -top-14 h-52 w-52 rounded-full border-[28px] border-white/5" aria-hidden="true" />
        <div className="relative">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20"><Droplets size={24} /></span>
            <div><p className="text-lg font-bold tracking-tight">FloodMapping</p><p className="text-xs text-blue-100">Kota Pangkalpinang</p></div>
          </div>
          <p className="mt-12 text-xs font-bold uppercase tracking-[0.18em] text-cyan-200">Portal informasi kebencanaan</p>
          <h1 className="mt-3 max-w-lg text-3xl font-bold leading-tight tracking-tight sm:text-4xl">Kelola data dengan sumber yang jelas dan terverifikasi.</h1>
          <p className="mt-4 max-w-lg text-sm leading-7 text-blue-100">Akses administrator digunakan untuk memperbarui catatan kejadian, wilayah, fasilitas, dan informasi kesiapsiagaan. Data publik tetap dapat diakses tanpa login.</p>
          <div className="mt-8 flex items-center gap-2 text-sm font-semibold text-cyan-100"><ShieldCheck size={18} /> Akses admin terlindungi</div>
        </div>
      </section>
      <div>
        {configurationError && <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">{configurationError} Siapkan akun melalui perintah <code className="font-semibold">npm run create-admin</code> di folder backend.</p>}
        {error && !configurationError && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        <LoginForm
          onLogin={signIn}
          busy={busy}
          disabled={Boolean(configurationError)}
        />
      </div>
    </div>
  )
}
