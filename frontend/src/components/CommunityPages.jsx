import { useEffect, useState } from 'react'
import { CircleMarker, MapContainer, TileLayer, useMapEvents } from 'react-leaflet'
import { BellRing, FileText, LockKeyhole, MapPinned, Send, UserRound } from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'
const localDateTime = () => {
  const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
  return date.toISOString().slice(0, 16)
}

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers: options.body instanceof FormData
      ? options.headers
      : { 'Content-Type': 'application/json', ...options.headers },
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Permintaan tidak dapat diproses.')
  return result
}

function LocationClick({ point, onPick }) {
  useMapEvents({ click({ latlng }) { onPick({ longitude: Number(latlng.lng.toFixed(6)), latitude: Number(latlng.lat.toFixed(6)) }) } })
  return point ? <CircleMarker center={[point.latitude, point.longitude]} radius={8} pathOptions={{ color: '#432f2e', fillColor: '#c4dae8', fillOpacity: 1 }} /> : null
}

function AccountForm({ onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      const body = mode === 'daftar' ? { nama: name, email, password } : { email, password }
      const user = await request(`/akun/${mode === 'daftar' ? 'daftar' : 'login'}`, { method: 'POST', body: JSON.stringify(body) })
      setPassword('')
      onAuthenticated(user)
    } catch (submitError) { setError(submitError.message) } finally { setBusy(false) }
  }
  return <form onSubmit={submit} className="space-y-3 rounded-2xl border border-[#e7e0dc] bg-white p-5">
    <div><p className="text-xs font-bold uppercase tracking-wide text-[#8b6a65]">Akun pelapor</p><h3 className="mt-1 text-lg font-bold text-[#432f2e]">{mode === 'daftar' ? 'Daftar akun masyarakat' : 'Masuk untuk mengirim laporan'}</h3><p className="mt-1 text-sm text-slate-500">Akun diperlukan agar status dan riwayat laporan hanya terlihat oleh pemiliknya.</p></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {mode === 'daftar' && <label className="block text-xs font-semibold">Nama lengkap<input required maxLength="150" className="field-control mt-1" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} /></label>}
    <label className="block text-xs font-semibold">Email<input required type="email" maxLength="191" className="field-control mt-1" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
    <label className="block text-xs font-semibold">Password<input required type="password" minLength="12" maxLength="72" className="field-control mt-1" autoComplete={mode === 'daftar' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} /><span className="mt-1 block font-normal text-slate-500">Minimal 12 karakter.</span></label>
    <button disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-[#432f2e] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><LockKeyhole size={15} />{busy ? 'Memproses...' : mode === 'daftar' ? 'Buat akun' : 'Masuk'}</button>
    <button type="button" onClick={() => { setMode(mode === 'daftar' ? 'login' : 'daftar'); setError('') }} className="ml-3 text-sm font-semibold text-[#785852] underline">{mode === 'daftar' ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar'}</button>
  </form>
}

function ReportForm({ regions, onSubmitted }) {
  const [form, setForm] = useState({ judul: '', deskripsi: '', waktu_kejadian: localDateTime(), tinggi_air_cm: '', id_wilayah: '' })
  const [point, setPoint] = useState(null)
  const [photo, setPhoto] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const region = regions.find((item) => String(item.id_wilayah) === form.id_wilayah)

  async function submit(event) {
    event.preventDefault()
    setError(''); setSuccess('')
    if (!point) { setError('Pilih titik lokasi kejadian pada peta.'); return }
    if (photo && (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 5 * 1024 * 1024)) {
      setError('Foto harus JPEG, PNG, atau WebP dan maksimal 5 MB.')
      return
    }
    setBusy(true)
    try {
      const body = new FormData()
      body.append('judul', form.judul)
      body.append('deskripsi', form.deskripsi)
      body.append('waktu_kejadian', form.waktu_kejadian)
      body.append('tinggi_air_cm', form.tinggi_air_cm)
      body.append('longitude', String(point.longitude))
      body.append('latitude', String(point.latitude))
      if (region) {
        body.append('kecamatan', region.kecamatan)
        body.append('kelurahan', region.kelurahan)
      }
      if (photo) body.append('foto', photo)
      const result = await request('/laporan', { method: 'POST', body })
      setSuccess(`Laporan ${result.kode_laporan} berhasil dikirim dan berstatus menunggu verifikasi.`)
      setForm({ judul: '', deskripsi: '', waktu_kejadian: localDateTime(), tinggi_air_cm: '', id_wilayah: '' })
      setPoint(null); setPhoto(null)
      await onSubmitted()
    } catch (submitError) { setError(submitError.message) } finally { setBusy(false) }
  }

  return <form onSubmit={submit} className="space-y-4 rounded-2xl border border-[#e7e0dc] bg-white p-5">
    <div><p className="text-xs font-bold uppercase tracking-wide text-[#8b6a65]">Formulir masyarakat</p><h3 className="mt-1 text-lg font-bold text-[#432f2e]">Kirim laporan kejadian banjir</h3></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
    <label className="block text-xs font-semibold">Judul kejadian<input required maxLength="200" className="field-control mt-1" value={form.judul} onChange={(event) => setForm((old) => ({ ...old, judul: event.target.value }))} /></label>
    <label className="block text-xs font-semibold">Deskripsi<textarea required maxLength="10000" rows="4" className="field-control mt-1" value={form.deskripsi} onChange={(event) => setForm((old) => ({ ...old, deskripsi: event.target.value }))} /></label>
    <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold">Tanggal dan waktu kejadian<input required type="datetime-local" className="field-control mt-1" value={form.waktu_kejadian} onChange={(event) => setForm((old) => ({ ...old, waktu_kejadian: event.target.value }))} /></label><label className="block text-xs font-semibold">Perkiraan ketinggian air (cm, opsional)<input type="number" min="0" max="10000" className="field-control mt-1" value={form.tinggi_air_cm} onChange={(event) => setForm((old) => ({ ...old, tinggi_air_cm: event.target.value }))} /></label></div>
    <label className="block text-xs font-semibold">Kelurahan (opsional)<select className="field-control mt-1" value={form.id_wilayah} onChange={(event) => setForm((old) => ({ ...old, id_wilayah: event.target.value }))}><option value="">Tidak dipilih</option>{regions.map((item) => <option key={item.id_wilayah} value={item.id_wilayah}>{item.kelurahan} · {item.kecamatan}</option>)}</select></label>
    <div className="overflow-hidden rounded-xl border border-slate-200"><div className="flex items-center gap-2 border-b border-slate-100 p-2 text-xs font-semibold text-slate-600"><MapPinned size={14} />Klik peta untuk memilih titik WGS84 (longitude, latitude)</div><div className="h-64"><MapContainer center={[-2.129, 106.109]} zoom={12} scrollWheelZoom className="map-canvas"><TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" /><LocationClick point={point} onPick={setPoint} /></MapContainer></div>{point && <p className="border-t border-slate-100 p-2 text-xs text-slate-600">Titik dipilih: {point.longitude}, {point.latitude}</p>}</div>
    <label className="block text-xs font-semibold">Foto bukti (opsional; JPEG/PNG/WebP, maks. 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" className="field-control mt-1" onChange={(event) => setPhoto(event.target.files?.[0] || null)} /></label>
    <button disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-[#432f2e] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Send size={15} />{busy ? 'Mengirim...' : 'Kirim laporan'}</button>
    <p className="text-xs leading-5 text-slate-500">Laporan yang dikirim belum menjadi kejadian terverifikasi dan tidak otomatis menimbulkan peringatan publik.</p>
  </form>
}

function MyReports({ reports, loading }) {
  if (loading) return <p className="rounded-xl bg-white p-5 text-sm text-slate-500">Memuat riwayat laporan...</p>
  return <section className="rounded-2xl border border-[#e7e0dc] bg-white p-5"><h3 className="flex items-center gap-2 font-bold text-[#432f2e]"><FileText size={17} />Perkembangan laporan saya</h3>{reports.length ? <ul className="mt-3 divide-y divide-slate-100">{reports.map((report) => <li key={report.id_laporan} className="py-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold text-slate-800">{report.judul}</p><p className="mt-1 text-xs text-slate-500">{report.kode_laporan} · {report.waktu_kejadian} · {report.kelurahan || 'Wilayah belum dipilih'}</p></div><span className="rounded-full bg-[#fff4c9] px-3 py-1 text-xs font-semibold text-[#65522a]">{report.status.replaceAll('_', ' ')}</span></div>{report.alasan_penolakan && <p className="mt-2 text-sm text-red-700">Alasan: {report.alasan_penolakan}</p>}{report.catatan_tindak_lanjut && <p className="mt-2 text-sm text-slate-600">Tindak lanjut: {report.catatan_tindak_lanjut}</p>}<ol className="mt-3 space-y-1 border-l-2 border-[#c4dae8] pl-3">{report.riwayat.map((item, index) => <li key={`${item.dibuat_pada}-${index}`} className="text-xs text-slate-600"><strong>{item.status_baru.replaceAll('_', ' ')}</strong><span className="ml-2 text-slate-400">{item.dibuat_pada}</span>{item.pesan_publik && <span className="ml-2">{item.pesan_publik}</span>}</li>)}</ol>{report.foto_tersedia && <a className="mt-2 inline-block text-xs font-semibold text-[#785852] underline" href={`${API_BASE}/laporan/${report.id_laporan}/foto`} target="_blank" rel="noreferrer">Lihat foto bukti</a>}</li>)}</ul> : <p className="mt-2 text-sm text-slate-500">Belum ada laporan terkirim.</p>}</section>
}

export function CommunityReportsPage({ regions }) {
  const [user, setUser] = useState(null)
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function loadReports() {
    try { setReports(await request('/laporan/saya')) } catch (loadError) { setError(loadError.message) } finally { setLoading(false) }
  }
  useEffect(() => {
    let active = true
    request('/akun/session').then((current) => {
      if (!active) return
      setUser(current)
      return request('/laporan/saya').then((rows) => { if (active) setReports(rows) })
    }).catch((sessionError) => {
      if (active && !sessionError.message.includes('masuk ke akun')) setError(sessionError.message)
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function signOut() {
    try {
      await request('/akun/logout', { method: 'POST', body: '{}' })
      setUser(null); setReports([]); setError('')
    } catch (logoutError) { setError(logoutError.message) }
  }
  return <div className="space-y-5">
    <header><p className="text-xs font-bold uppercase tracking-wide text-[#8b6a65]">Partisipasi masyarakat</p><h2 className="mt-1 text-2xl font-bold text-[#432f2e]">Pelaporan dan status kejadian</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">Kirim laporan beserta titik lokasi dan bukti foto. Laporan akan ditinjau admin; statusnya dapat dipantau melalui akun pelapor.</p></header>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {user ? <><div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#c4dae8] bg-[#f0f7fa] p-3 text-sm"><span className="flex items-center gap-2"><UserRound size={16} />Masuk sebagai <strong>{user.nama}</strong> ({user.email})</span><button type="button" onClick={signOut} className="text-xs font-semibold underline">Keluar</button></div><div className="grid gap-4 xl:grid-cols-2"><ReportForm regions={regions} onSubmitted={loadReports} /><MyReports reports={reports} loading={loading} /></div></> : <div className="grid gap-4 xl:grid-cols-2"><AccountForm onAuthenticated={(authenticated) => { setUser(authenticated); setError(''); setLoading(true); loadReports() }} /><section className="rounded-2xl border border-[#f0d98a] bg-[#fff9df] p-5"><h3 className="flex items-center gap-2 font-bold text-[#432f2e]"><LockKeyhole size={17} />Privasi laporan</h3><p className="mt-2 text-sm leading-6 text-[#594543]">Akun diperlukan agar detail dan foto laporan tidak terbuka untuk umum. Password disimpan dalam bentuk hash bcrypt. Admin dapat melihat laporan untuk proses verifikasi, bukan password.</p></section></div>}
  </div>
}

export function AnnouncementsPage({ announcements }) {
  return <div className="space-y-5"><header><p className="text-xs font-bold uppercase tracking-wide text-[#8b6a65]">Informasi resmi</p><h2 className="mt-1 text-2xl font-bold text-[#432f2e]">Pengumuman dan imbauan</h2><p className="mt-1 text-sm text-slate-600">Konten yang ditampilkan dipublikasikan admin. FloodMapping tidak menerbitkan prediksi banjir atau peringatan otomatis.</p></header>{announcements.length ? <div className="grid gap-4 md:grid-cols-2">{announcements.map((item) => <article key={item.id_pengumuman} className={`rounded-2xl border p-5 ${item.prioritas === 'tinggi' ? 'border-[#f0d98a] bg-[#fff9df]' : 'border-[#e7e0dc] bg-white'}`}><div className="flex items-center justify-between gap-3"><span className="inline-flex items-center gap-2 text-xs font-bold uppercase text-[#785852]"><BellRing size={14} />{item.kategori.replaceAll('_', ' ')}</span><span className="rounded-full bg-[#f4f0ed] px-2.5 py-1 text-xs font-semibold">Prioritas {item.prioritas}</span></div><h3 className="mt-3 text-lg font-bold text-[#432f2e]">{item.judul}</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{item.isi}</p>{item.mulai_publikasi && <p className="mt-3 text-xs text-slate-500">Dipublikasikan: {item.mulai_publikasi}</p>}</article>)}</div> : <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Belum ada pengumuman yang sedang dipublikasikan.</section>}</div>
}
