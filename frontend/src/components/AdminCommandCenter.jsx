import { useEffect, useState } from 'react'
import { GeoJSON, MapContainer, Marker, Polygon, Popup, TileLayer, useMapEvents } from 'react-leaflet'
import { Check, Download, RefreshCw } from 'lucide-react'
import MapPanel from './MapPanel.jsx'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'
async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers: options.body instanceof FormData
      ? options.headers
      : { 'Content-Type': 'application/json', ...options.headers },
  })
  const type = response.headers.get('content-type') || ''
  const result = type.includes('application/json') ? await response.json() : null
  if (!response.ok) throw new Error(result?.error || 'Permintaan admin gagal.')
  return result
}

function useRemote(path, refreshKey = 0) {
  const [data, setData] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  async function reload() {
    setLoading(true)
    setError('')
    try { setData(await request(path)) } catch (loadError) { setError(loadError.message) } finally { setLoading(false) }
  }
  useEffect(() => {
    let active = true
    request(path).then((result) => { if (active) setData(result) })
      .catch((loadError) => { if (active) setError(loadError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [path, refreshKey])
  return { data, error, loading, reload }
}

function Metric({ label, value, tone = 'bg-white' }) {
  return <article className={`rounded-xl border border-[#e7e0dc] ${tone} p-4`}><p className="text-xs font-semibold text-[#6d5e5c]">{label}</p><p className="mt-1 text-2xl font-bold text-[#432f2e]">{Number(value || 0).toLocaleString('id-ID')}</p></article>
}

function DataBars({ title, rows, label = (item) => item.nama || item.periode || item.status }) {
  const max = Math.max(1, ...rows.map((row) => Number(row.jumlah)))
  return (
    <section className="rounded-2xl border border-[#e7e0dc] bg-white p-5">
      <h3 className="mb-4 font-bold text-[#432f2e]">{title}</h3>
      {rows.length ? <ul className="space-y-3">{rows.map((row, index) => <li key={`${label(row)}-${index}`}><div className="mb-1 flex justify-between gap-3 text-xs"><span className="truncate text-slate-700">{label(row)}</span><strong>{Number(row.jumlah).toLocaleString('id-ID')}</strong></div><div className="h-2 overflow-hidden rounded-full bg-[#f3efec]"><div className="h-full rounded-full bg-[#98716b]" style={{ width: `${Number(row.jumlah) / max * 100}%` }} /></div></li>)}</ul> : <p className="text-sm text-slate-500">Belum ada data pada periode ini.</p>}
    </section>
  )
}

function CommandDashboard({ events, facilities, regions, riskAreas, onSaved }) {
  const { data, error, loading, reload } = useRemote('/admin/command/dashboard')
  const [busy, setBusy] = useState(false)
  async function refresh() {
    setBusy(true)
    await onSaved()
    await reload()
    setBusy(false)
  }
  if (loading) return <p className="rounded-xl bg-white p-5 text-sm text-slate-500">Memuat ringkasan operasional dari database...</p>
  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>
  const tasks = data.pekerjaan || {}
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-[#6d5e5c]">Ringkasan ini dihitung langsung dari basis data FloodMapping.</p>
        <button type="button" onClick={refresh} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-[#d6c9c4] bg-white px-3 py-2 text-sm font-semibold text-[#432f2e] disabled:opacity-50"><RefreshCw size={15} />Perbarui</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Kejadian banjir" value={data.kejadian} tone="bg-[#fff8f4]" />
        <Metric label="Wilayah rawan berpolygon" value={data.area_rawan} tone="bg-[#fff9df]" />
        <Metric label="Laporan masyarakat" value={data.laporan} tone="bg-[#f0f7fa]" />
        <Metric label="Menunggu verifikasi" value={data.menunggu_verifikasi} tone="bg-[#fff9df]" />
        <Metric label="Terverifikasi" value={data.terverifikasi} tone="bg-[#f1f8f2]" />
        <Metric label="Ditindaklanjuti / selesai" value={data.ditindaklanjuti} />
        <Metric label="Fasilitas dan posko" value={data.fasilitas} tone="bg-[#f0f7fa]" />
        <Metric label="Notifikasi belum dibaca" value={data.notifikasi_belum_dibaca} tone="bg-[#fff8f4]" />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <section className="overflow-hidden rounded-2xl border border-[#e7e0dc] bg-white">
          <div className="border-b border-[#eee8e4] p-4"><h3 className="font-bold text-[#432f2e]">Peta pemantauan</h3><p className="mt-1 text-xs text-slate-500">Menampilkan catatan kejadian, fasilitas, polygon batas, dan area rawan yang memiliki geometri bersumber.</p></div>
          <MapPanel events={events} facilities={facilities} regions={regions} riskAreas={riskAreas} />
        </section>
        <div className="space-y-4">
          <DataBars title="Perkembangan kejadian per bulan" rows={data.per_bulan || []} label={(row) => row.periode} />
          <section className="rounded-2xl border border-[#f0d98a] bg-[#fff9df] p-5">
            <h3 className="font-bold text-[#432f2e]">Pekerjaan yang perlu ditindaklanjuti</h3>
            <ul className="mt-3 space-y-2 text-sm text-[#594543]">
              <li className="flex justify-between gap-2"><span>Verifikasi laporan masyarakat</span><strong>{tasks.verifikasi_laporan || 0}</strong></li>
              <li className="flex justify-between gap-2"><span>Lokasi kejadian perlu diperiksa</span><strong>{tasks.lokasi_perlu_diperiksa || 0}</strong></li>
              <li className="flex justify-between gap-2"><span>Fasilitas tanpa koordinat valid</span><strong>{tasks.fasilitas_tanpa_koordinat || 0}</strong></li>
            </ul>
            <p className="mt-3 text-xs leading-5 text-[#6d5e5c]">Angka ini menunjukkan kondisi data, bukan ramalan atau peringatan otomatis.</p>
          </section>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#e7e0dc] bg-white p-5">
          <h3 className="font-bold text-[#432f2e]">Laporan terbaru</h3>
          {data.laporan_terbaru?.length ? <ul className="mt-3 divide-y divide-slate-100">{data.laporan_terbaru.map((report) => <li className="py-2.5" key={report.id_laporan}><p className="text-sm font-semibold text-slate-800">{report.judul}</p><p className="mt-0.5 text-xs text-slate-500">{report.kode_laporan} · {report.kelurahan || 'Wilayah belum dipilih'} · {report.status.replaceAll('_', ' ')}</p></li>)}</ul> : <p className="mt-2 text-sm text-slate-500">Belum ada laporan masyarakat.</p>}
        </section>
        <section className="rounded-2xl border border-[#e7e0dc] bg-white p-5">
          <h3 className="font-bold text-[#432f2e]">Aktivitas admin terbaru</h3>
          {data.aktivitas_terbaru?.length ? <ul className="mt-3 divide-y divide-slate-100">{data.aktivitas_terbaru.map((activity, index) => <li className="py-2.5 text-sm text-slate-700" key={`${activity.dibuat_pada}-${index}`}><p>{activity.ringkasan}</p><p className="mt-0.5 text-xs text-slate-400">{activity.dibuat_pada}</p></li>)}</ul> : <p className="mt-2 text-sm text-slate-500">Aktivitas admin akan tercatat setelah perubahan dilakukan.</p>}
        </section>
      </div>
    </div>
  )
}

function ReportManager() {
  const [statusFilter, setStatusFilter] = useState('')
  const [reports, setReports] = useState([])
  const [selected, setSelected] = useState(null)
  const [status, setStatus] = useState('')
  const [publicMessage, setPublicMessage] = useState('')
  const [internalNote, setInternalNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  async function loadReports() {
    try {
      const data = await request(`/admin/command/laporan${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`)
      setReports(data)
      if (selected) {
        const fresh = await request(`/admin/command/laporan/${selected.id_laporan}`)
        setSelected(fresh)
        setStatus(fresh.status)
      }
      setError('')
    } catch (loadError) { setError(loadError.message) }
  }
  useEffect(() => {
    let active = true
    request(`/admin/command/laporan${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`)
      .then((data) => { if (active) setReports(data) })
      .catch((loadError) => { if (active) setError(loadError.message) })
    return () => { active = false }
  }, [statusFilter])

  async function selectReport(report) {
    setError('')
    try {
      const detail = await request(`/admin/command/laporan/${report.id_laporan}`)
      setSelected(detail)
      setStatus(detail.status)
      setPublicMessage(detail.alasan_penolakan || detail.catatan_tindak_lanjut || '')
      setInternalNote(detail.catatan_internal || '')
    } catch (loadError) {
      setError(loadError.message)
    }
  }

  async function updateStatus(event) {
    event.preventDefault()
    if (!selected) return
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await request(`/admin/command/laporan/${selected.id_laporan}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, pesan_publik: publicMessage, catatan_internal: internalNote }),
      })
      setSuccess('Status laporan dan riwayat tindak lanjut tersimpan.')
      await loadReports()
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setBusy(false)
    }
  }

  async function promoteReport() {
    if (!selected || !window.confirm('Buat catatan kejadian baru dari laporan terverifikasi ini? Data laporan asli akan tetap tersimpan dan ditautkan.')) return
    setBusy(true)
    setError('')
    try {
      await request(`/admin/command/laporan/${selected.id_laporan}/kejadian`, { method: 'POST', body: '{}' })
      setSuccess('Kejadian baru dibuat dan ditautkan ke laporan masyarakat.')
      await loadReports()
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <section className="flex flex-col gap-3 rounded-2xl border border-[#e7e0dc] bg-white p-4 sm:flex-row sm:items-end sm:justify-between">
        <div><h3 className="font-bold text-[#432f2e]">Laporan masyarakat</h3><p className="mt-1 text-sm text-slate-500">Tinjau detail, foto, lokasi, status, dan riwayat sebelum mempublikasikan informasi.</p></div>
        <label className="min-w-52 text-xs font-semibold text-slate-600">Filter status<select className="field-control mt-1" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">Semua status</option><option value="menunggu_verifikasi">Menunggu verifikasi</option><option value="terverifikasi">Terverifikasi</option><option value="ditolak">Ditolak</option><option value="ditindaklanjuti">Ditindaklanjuti</option><option value="selesai">Selesai</option></select></label>
      </section>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
      <div className="grid gap-4 xl:grid-cols-[0.8fr_1.2fr]">
        <section className="max-h-[720px] overflow-auto rounded-2xl border border-[#e7e0dc] bg-white">
          {reports.map((report) => <button type="button" key={report.id_laporan} onClick={() => selectReport(report)} className={`block w-full border-b border-slate-100 p-4 text-left hover:bg-[#f8f5f2] ${selected?.id_laporan === report.id_laporan ? 'bg-[#f8f5f2]' : ''}`}><span className="flex items-start justify-between gap-2"><strong className="text-sm text-[#432f2e]">{report.judul}</strong><span className="rounded-full bg-[#fff4c9] px-2 py-1 text-[10px] font-semibold text-[#65522a]">{report.status.replaceAll('_', ' ')}</span></span><span className="mt-1 block text-xs text-slate-500">{report.kode_laporan} · {report.kelurahan || 'Lokasi tanpa wilayah'} · {report.dibuat_pada}</span></button>)}
          {!reports.length && <p className="p-5 text-sm text-slate-500">Belum ada laporan pada filter ini.</p>}
        </section>
        {selected ? <section className="space-y-4 rounded-2xl border border-[#e7e0dc] bg-white p-5">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-[#8b6a65]">{selected.kode_laporan} · {selected.waktu_kejadian}</p><h3 className="mt-1 text-xl font-bold text-[#432f2e]">{selected.judul}</h3><p className="mt-1 text-sm text-slate-500">{selected.nama_pelapor} · {selected.email_pelapor} · {selected.kelurahan || 'Kelurahan belum dipilih'}{selected.kecamatan ? `, ${selected.kecamatan}` : ''}</p></div>
          <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{selected.deskripsi}</p>
          {selected.tinggi_air_cm !== null && <p className="text-sm text-slate-600">Perkiraan ketinggian: {selected.tinggi_air_cm} cm</p>}
          {selected.foto_tersedia && <img className="max-h-72 rounded-xl border border-slate-200 object-contain" src={`${API_BASE}/admin/command/laporan/${selected.id_laporan}/foto`} alt={`Foto bukti ${selected.kode_laporan}`} />}
          {selected.latitude !== null && selected.longitude !== null && <div className="overflow-hidden rounded-xl border border-slate-200"><div className="h-56"><MapContainer center={[Number(selected.latitude), Number(selected.longitude)]} zoom={15} scrollWheelZoom className="map-canvas"><TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" /><Marker position={[Number(selected.latitude), Number(selected.longitude)]}><Popup>{selected.judul}</Popup></Marker></MapContainer></div><p className="p-2 text-xs text-slate-500">WGS84: {selected.longitude}, {selected.latitude}</p></div>}
          <form onSubmit={updateStatus} className="space-y-3 border-t border-slate-100 pt-4">
            <label className="block text-xs font-semibold text-slate-600">Status<select className="field-control mt-1" value={status} onChange={(event) => setStatus(event.target.value)}>{['menunggu_verifikasi', 'terverifikasi', 'ditolak', 'ditindaklanjuti', 'selesai'].map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>
            <label className="block text-xs font-semibold text-slate-600">Pesan untuk pelapor / alasan penolakan<textarea className="field-control mt-1" rows="2" maxLength="1000" value={publicMessage} onChange={(event) => setPublicMessage(event.target.value)} /></label>
            <label className="block text-xs font-semibold text-slate-600">Catatan tindak lanjut internal<textarea className="field-control mt-1" rows="2" maxLength="5000" value={internalNote} onChange={(event) => setInternalNote(event.target.value)} /></label>
            <div className="flex flex-wrap gap-2"><button disabled={busy} className="rounded-lg bg-[#432f2e] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Menyimpan...' : 'Simpan status'}</button>{selected.status === 'terverifikasi' && !selected.id_kejadian_terkait && <button type="button" disabled={busy} onClick={promoteReport} className="rounded-lg border border-[#c4dae8] bg-[#f0f7fa] px-4 py-2 text-sm font-semibold text-[#432f2e]">Buat kejadian tertaut</button>}</div>
          </form>
          <div><h4 className="font-semibold text-[#432f2e]">Riwayat status</h4><ol className="mt-2 space-y-2">{selected.riwayat?.map((item, index) => <li key={`${item.dibuat_pada}-${index}`} className="border-l-2 border-[#c4dae8] pl-3 text-xs"><strong>{item.status_baru.replaceAll('_', ' ')}</strong><span className="ml-2 text-slate-400">{item.dibuat_pada}</span>{item.pesan_publik && <p className="mt-1 text-slate-600">{item.pesan_publik}</p>}{item.catatan_internal && <p className="mt-1 text-slate-500">Internal: {item.catatan_internal}</p>}</li>)}</ol></div>
        </section> : <div className="flex min-h-56 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">Pilih laporan untuk meninjau detail dan memperbarui status.</div>}
      </div>
    </div>
  )
}

const emptyAnnouncement = { kategori: 'umum', prioritas: 'sedang', judul: '', isi: '', status: 'draf', mulai_publikasi: '', akhir_publikasi: '' }
function AnnouncementManager() {
  const [items, setItems] = useState([])
  const [form, setForm] = useState(emptyAnnouncement)
  const [id, setId] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)
  async function load() {
    try { setItems(await request('/admin/command/pengumuman')) } catch (loadError) { setError(loadError.message) }
  }
  useEffect(() => {
    let active = true
    request('/admin/command/pengumuman').then((rows) => { if (active) setItems(rows) })
      .catch((loadError) => { if (active) setError(loadError.message) })
    return () => { active = false }
  }, [])
  function edit(item) {
    setId(String(item.id_pengumuman))
    setForm({ kategori: item.kategori, prioritas: item.prioritas, judul: item.judul, isi: item.isi, status: item.status, mulai_publikasi: item.mulai_publikasi?.replace(' ', 'T').slice(0, 16) || '', akhir_publikasi: item.akhir_publikasi?.replace(' ', 'T').slice(0, 16) || '' })
    setSuccess('')
  }
  async function save(event) {
    event.preventDefault()
    setBusy(true); setError(''); setSuccess('')
    try {
      await request(`/admin/command/pengumuman${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(form) })
      setForm(emptyAnnouncement); setId('')
      setSuccess('Pengumuman tersimpan.')
      await load()
    } catch (saveError) { setError(saveError.message) } finally { setBusy(false) }
  }
  async function remove() {
    if (!id || !window.confirm('Hapus pengumuman ini?')) return
    setBusy(true); setError('')
    try { await request(`/admin/command/pengumuman/${id}`, { method: 'DELETE' }); setForm(emptyAnnouncement); setId(''); await load() } catch (removeError) { setError(removeError.message) } finally { setBusy(false) }
  }
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  return <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
    <form onSubmit={save} className="space-y-3 rounded-2xl border border-[#e7e0dc] bg-white p-5">
      <h3 className="font-bold text-[#432f2e]">{id ? 'Edit pengumuman' : 'Buat pengumuman'}</h3>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}{success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
      <label className="block text-xs font-semibold">Kategori<select className="field-control mt-1" value={form.kategori} onChange={(event) => set('kategori', event.target.value)}>{[['informasi_banjir','Informasi banjir'],['peringatan_dini','Peringatan dini (manual)'],['imbauan','Imbauan masyarakat'],['evakuasi','Informasi evakuasi'],['umum','Informasi umum']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold">Prioritas<select className="field-control mt-1" value={form.prioritas} onChange={(event) => set('prioritas', event.target.value)}><option value="rendah">Rendah</option><option value="sedang">Sedang</option><option value="tinggi">Tinggi</option></select></label><label className="block text-xs font-semibold">Publikasi<select className="field-control mt-1" value={form.status} onChange={(event) => set('status', event.target.value)}><option value="draf">Draf</option><option value="terbit">Terbit</option><option value="ditarik">Ditarik</option></select></label></div>
      <label className="block text-xs font-semibold">Judul<input required maxLength="200" className="field-control mt-1" value={form.judul} onChange={(event) => set('judul', event.target.value)} /></label>
      <label className="block text-xs font-semibold">Isi pengumuman<textarea required maxLength="10000" rows="5" className="field-control mt-1" value={form.isi} onChange={(event) => set('isi', event.target.value)} /></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold">Mulai publikasi<input type="datetime-local" className="field-control mt-1" value={form.mulai_publikasi} onChange={(event) => set('mulai_publikasi', event.target.value)} /></label><label className="block text-xs font-semibold">Akhir publikasi<input type="datetime-local" className="field-control mt-1" value={form.akhir_publikasi} onChange={(event) => set('akhir_publikasi', event.target.value)} /></label></div>
      <div className="flex gap-2"><button disabled={busy} className="rounded-lg bg-[#432f2e] px-4 py-2 text-sm font-semibold text-white">{busy ? 'Menyimpan...' : 'Simpan'}</button>{id && <button type="button" disabled={busy} onClick={remove} className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700">Hapus</button>}</div>
      <p className="text-xs leading-5 text-slate-500">Pengumuman “peringatan dini” ditulis admin secara manual; sistem ini tidak membuat prediksi atau peringatan otomatis.</p>
    </form>
    <section className="rounded-2xl border border-[#e7e0dc] bg-white p-5"><h3 className="font-bold text-[#432f2e]">Daftar pengumuman</h3><ul className="mt-3 divide-y divide-slate-100">{items.map((item) => <li key={item.id_pengumuman} className="flex items-start justify-between gap-3 py-3"><div><p className="font-semibold text-slate-800">{item.judul}</p><p className="mt-1 text-xs text-slate-500">{item.kategori.replaceAll('_', ' ')} · {item.status} · prioritas {item.prioritas}</p></div><button type="button" onClick={() => edit(item)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">Edit</button></li>)}</ul>{!items.length && <p className="mt-3 text-sm text-slate-500">Belum ada pengumuman.</p>}</section>
  </div>
}

function UserManager() {
  const [query, setQuery] = useState('')
  const [users, setUsers] = useState([])
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState('')
  async function load() {
    try { setUsers(await request(`/admin/command/pengguna${query ? `?q=${encodeURIComponent(query)}` : ''}`)) } catch (loadError) { setError(loadError.message) }
  }
  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      request(`/admin/command/pengguna${query ? `?q=${encodeURIComponent(query)}` : ''}`)
        .then((rows) => { if (active) setUsers(rows) })
        .catch((loadError) => { if (active) setError(loadError.message) })
    }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [query])
  async function openUser(user) {
    try { setSelected(await request(`/admin/command/pengguna/${user.id_pengguna}`)) } catch (loadError) { setError(loadError.message) }
  }
  async function toggle(user) {
    const status = user.status === 'aktif' ? 'nonaktif' : 'aktif'
    if (!window.confirm(`Ubah status akun ${user.email} menjadi ${status}?`)) return
    try {
      await request(`/admin/command/pengguna/${user.id_pengguna}/status`, { method: 'PATCH', body: JSON.stringify({ status }) })
      await load()
      if (selected?.id_pengguna === user.id_pengguna) await openUser({ ...user, status })
    } catch (saveError) { setError(saveError.message) }
  }
  return <div className="space-y-4">
    <section className="rounded-2xl border border-[#e7e0dc] bg-white p-4"><label className="block max-w-lg text-xs font-semibold">Cari nama atau email<input className="field-control mt-1" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nama atau email" /></label></section>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
      <section className="overflow-x-auto rounded-2xl border border-[#e7e0dc] bg-white"><table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-[#f6f2ef] text-xs uppercase text-slate-500"><tr><th className="p-3">Nama / email</th><th className="p-3">Status</th><th className="p-3">Laporan</th><th className="p-3">Tindakan</th></tr></thead><tbody className="divide-y divide-slate-100">{users.map((user) => <tr key={user.id_pengguna}><td className="p-3"><button type="button" onClick={() => openUser(user)} className="text-left"><strong>{user.nama}</strong><span className="block text-xs text-slate-500">{user.email}</span></button></td><td className="p-3">{user.status}</td><td className="p-3">{user.jumlah_laporan}</td><td className="p-3"><button type="button" onClick={() => toggle(user)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold">{user.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}</button></td></tr>)}</tbody></table>{!users.length && <p className="p-5 text-sm text-slate-500">Belum ada pengguna terdaftar.</p>}</section>
      <section className="rounded-2xl border border-[#e7e0dc] bg-white p-5"><h3 className="font-bold text-[#432f2e]">Detail dan riwayat laporan</h3>{selected ? <><p className="mt-2 font-semibold">{selected.nama}</p><p className="text-sm text-slate-500">{selected.email} · akun {selected.status}</p><ul className="mt-4 divide-y divide-slate-100">{selected.laporan.map((report) => <li className="py-3" key={report.id_laporan}><strong className="text-sm">{report.judul}</strong><p className="mt-1 text-xs text-slate-500">{report.kode_laporan} · {report.status} · {report.waktu_kejadian}</p></li>)}</ul>{!selected.laporan.length && <p className="mt-3 text-sm text-slate-500">Pengguna belum mengirim laporan.</p>}</> : <p className="mt-2 text-sm text-slate-500">Pilih pengguna. Password dan hash tidak pernah dikirim ke halaman admin.</p>}</section>
    </div>
  </div>
}

function NotificationsActivity() {
  const [notifications, setNotifications] = useState([])
  const [activities, setActivities] = useState([])
  const [error, setError] = useState('')
  async function load() {
    try {
      const [noticeRows, activityRows] = await Promise.all([request('/admin/command/notifikasi'), request('/admin/command/aktivitas')])
      setNotifications(noticeRows); setActivities(activityRows)
    } catch (loadError) { setError(loadError.message) }
  }
  useEffect(() => {
    let active = true
    Promise.all([request('/admin/command/notifikasi'), request('/admin/command/aktivitas')])
      .then(([noticeRows, activityRows]) => {
        if (active) { setNotifications(noticeRows); setActivities(activityRows) }
      })
      .catch((loadError) => { if (active) setError(loadError.message) })
    return () => { active = false }
  }, [])
  async function markRead(id) {
    try { await request(`/admin/command/notifikasi/${id}/dibaca`, { method: 'PATCH', body: '{}' }); await load() } catch (readError) { setError(readError.message) }
  }
  async function readAll() {
    try { await request('/admin/command/notifikasi/baca-semua', { method: 'POST', body: '{}' }); await load() } catch (readError) { setError(readError.message) }
  }
  return <div className="grid gap-4 xl:grid-cols-2">
    {error && <p role="alert" className="xl:col-span-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <section className="rounded-2xl border border-[#e7e0dc] bg-white p-5"><div className="flex items-center justify-between gap-2"><h3 className="font-bold text-[#432f2e]">Notifikasi admin</h3><button type="button" onClick={readAll} className="text-xs font-semibold text-[#785852]">Tandai semua dibaca</button></div><ul className="mt-3 divide-y divide-slate-100">{notifications.map((item) => <li key={item.id_notifikasi} className="flex items-start justify-between gap-3 py-3"><div><p className="text-sm font-semibold text-slate-800">{item.judul}</p><p className="mt-1 text-xs text-slate-500">{item.isi} · {item.dibuat_pada}</p></div>{!item.dibaca_pada && <button type="button" aria-label="Tandai dibaca" onClick={() => markRead(item.id_notifikasi)} className="rounded-full bg-[#f0f7fa] p-2 text-[#432f2e]"><Check size={14} /></button>}</li>)}</ul>{!notifications.length && <p className="mt-3 text-sm text-slate-500">Belum ada notifikasi admin.</p>}</section>
    <section className="rounded-2xl border border-[#e7e0dc] bg-white p-5"><h3 className="font-bold text-[#432f2e]">Riwayat aktivitas</h3><ul className="mt-3 divide-y divide-slate-100">{activities.map((item) => <li key={item.id_aktivitas} className="py-3"><p className="text-sm font-semibold text-slate-800">{item.ringkasan}</p><p className="mt-1 text-xs text-slate-500">{item.username || 'Admin tidak tersedia'} · {item.dibuat_pada}</p></li>)}</ul>{!activities.length && <p className="mt-3 text-sm text-slate-500">Belum ada aktivitas.</p>}</section>
  </div>
}

function AnalyticsAndExport({ regions }) {
  const [filter, setFilter] = useState({ mulai: '', sampai: '', kecamatan: '' })
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const query = new URLSearchParams(Object.fromEntries(Object.entries(filter).filter(([, value]) => value)))
    request(`/admin/command/analisis?${query}`).then((result) => { if (active) setData(result) }).catch((loadError) => { if (active) setError(loadError.message) })
    return () => { active = false }
  }, [filter])
  const exports = [
    ['kejadian', 'Kejadian banjir'], ['laporan', 'Laporan masyarakat'],
    ['kerawanan', 'Wilayah rawan'], ['fasilitas', 'Fasilitas'],
  ]
  return <div className="space-y-4">
    <section className="flex flex-col gap-3 rounded-2xl border border-[#e7e0dc] bg-white p-4 sm:flex-row sm:flex-wrap sm:items-end">
      <label className="text-xs font-semibold">Dari<input type="date" className="field-control mt-1" value={filter.mulai} onChange={(event) => setFilter((old) => ({ ...old, mulai: event.target.value }))} /></label>
      <label className="text-xs font-semibold">Sampai<input type="date" className="field-control mt-1" value={filter.sampai} onChange={(event) => setFilter((old) => ({ ...old, sampai: event.target.value }))} /></label>
      <label className="min-w-48 text-xs font-semibold">Kecamatan<select className="field-control mt-1" value={filter.kecamatan} onChange={(event) => setFilter((old) => ({ ...old, kecamatan: event.target.value }))}><option value="">Semua kecamatan</option>{[...new Set(regions.map((region) => region.kecamatan))].map((district) => <option key={district}>{district}</option>)}</select></label>
      <button type="button" onClick={() => setFilter({ mulai: '', sampai: '', kecamatan: '' })} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">Reset filter</button>
    </section>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <div className="grid gap-4 lg:grid-cols-2"><DataBars title="Kejadian per bulan" rows={data?.kejadian_per_bulan || []} label={(item) => item.periode} /><DataBars title="Wilayah kejadian tertinggi" rows={data?.kejadian_per_kecamatan || []} /><DataBars title="Status laporan masyarakat" rows={data?.laporan_per_status || []} /><DataBars title="Laporan per kecamatan" rows={data?.laporan_per_kecamatan || []} /><DataBars title="Area rawan berdasarkan kategori tersimpan" rows={data?.wilayah_per_kerawanan || []} /></div>
    <section className="rounded-2xl border border-[#e7e0dc] bg-white p-5"><h3 className="font-bold text-[#432f2e]">Ekspor laporan</h3><p className="mt-1 text-xs text-slate-500">Ekspor menggunakan data tersimpan; rentang tanggal yang dipilih diterapkan pada kejadian/laporan/kerawanan.</p><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{exports.map(([type, label]) => <div key={type} className="rounded-xl border border-slate-100 p-3"><p className="mb-2 text-sm font-semibold">{label}</p><div className="flex flex-wrap gap-2">{['csv', 'xlsx', 'pdf'].map((format) => <a key={format} href={`${API_BASE}/admin/command/ekspor/${type}/${format}?${new URLSearchParams(Object.fromEntries(Object.entries(filter).filter(([, value]) => value)))}`} className="inline-flex items-center gap-1 rounded-lg bg-[#f4f0ed] px-2.5 py-1.5 text-xs font-semibold text-[#432f2e]"><Download size={13} />{format.toUpperCase()}</a>)}</div></div>)}</div></section>
  </div>
}

function RiskMapClick({ drawing, onPoint }) {
  useMapEvents({ click({ latlng }) { if (drawing) onPoint([Number(latlng.lng.toFixed(6)), Number(latlng.lat.toFixed(6))]) } })
  return null
}

function GeometryMap({ value, drawing, onPoint }) {
  let geometry = null
  try { geometry = value ? JSON.parse(value) : null } catch {}
  const selectedRegion = geometry?.type === 'Feature' ? geometry.geometry : geometry
  const points = selectedRegion?.type === 'Polygon' ? selectedRegion.coordinates?.[0] || [] : []
  const preview = points.length > 3 ? points.slice(0, -1).map(([longitude, latitude]) => [latitude, longitude]) : []
  return <div className="overflow-hidden rounded-xl border border-slate-200"><div className="h-64"><MapContainer center={[-2.129, 106.109]} zoom={12} scrollWheelZoom className="map-canvas"><TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" /><RiskMapClick drawing={drawing} onPoint={onPoint} />{selectedRegion && <GeoJSON key={value} data={selectedRegion} style={{ color: '#b45309', fillColor: '#f59e0b', fillOpacity: 0.25, weight: 2 }} />}{preview.length >= 3 && <Polygon positions={preview} pathOptions={{ color: '#b45309', fillColor: '#f59e0b', fillOpacity: 0.25 }} />}</MapContainer></div><div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 p-2 text-xs text-slate-500"><span>{drawing ? 'Klik peta untuk menambah titik polygon.' : 'Polygon tersimpan ditampilkan sebagai pratinjau.'}</span><button type="button" disabled={drawing} onClick={() => onPoint('reset')} className="rounded border border-slate-200 px-2 py-1 font-semibold text-[#432f2e]">Gambar ulang</button></div></div>
}

function RiskAreaManager({ regions }) {
  const [items, setItems] = useState([])
  const empty = { id_wilayah: '', tingkat_kerawanan: 'sedang', deskripsi: '', sumber_nama: '', sumber_url: '', tanggal_data: '', dipublikasikan: false, geometri: '' }
  const [form, setForm] = useState(empty)
  const [id, setId] = useState('')
  const [drawing, setDrawing] = useState(false)
  const [points, setPoints] = useState([])
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)
  async function load() {
    try { setItems(await request('/admin/command/risiko')) } catch (loadError) { setError(loadError.message) }
  }
  useEffect(() => {
    let active = true
    request('/admin/command/risiko').then((rows) => { if (active) setItems(rows) })
      .catch((loadError) => { if (active) setError(loadError.message) })
    return () => { active = false }
  }, [])
  function edit(item) {
    const region = regions.find((candidate) => Number(candidate.id_wilayah) === Number(item.id_wilayah))
    setId(String(item.id_area))
    setForm({ id_wilayah: String(item.id_wilayah || ''), tingkat_kerawanan: item.tingkat_kerawanan, deskripsi: item.deskripsi || '', sumber_nama: item.sumber_nama, sumber_url: item.sumber_url, tanggal_data: item.tanggal_data?.slice(0, 10) || '', dipublikasikan: Number(item.dipublikasikan) === 1, geometri: item.geometri_geojson || '', kecamatan: region?.kecamatan || item.kecamatan, kelurahan: region?.kelurahan || item.kelurahan })
    setPoints([]); setDrawing(false); setSuccess('')
  }
  function resetDrawing() {
    setPoints([]); setForm((old) => ({ ...old, geometri: '' })); setDrawing(true)
  }
  function addPoint(point) {
    if (point === 'reset') { resetDrawing(); return }
    const next = [...points, point]
    setPoints(next)
    if (next.length >= 3) {
      const ring = [...next, next[0]]
      setForm((old) => ({ ...old, geometri: JSON.stringify({ type: 'Polygon', coordinates: [ring] }) }))
    }
  }
  async function save(event) {
    event.preventDefault()
    const region = regions.find((item) => String(item.id_wilayah) === String(form.id_wilayah))
    if (!region) { setError('Pilih kecamatan dan kelurahan yang terdaftar.'); return }
    setBusy(true); setError(''); setSuccess('')
    try {
      const payload = { ...form, kecamatan: region.kecamatan, kelurahan: region.kelurahan, geometri: JSON.parse(form.geometri || 'null') }
      await request(`/admin/command/risiko${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) })
      setForm(empty); setId(''); setPoints([]); setDrawing(false); setSuccess('Area rawan dan sumber geospasial tersimpan.')
      await load()
    } catch (saveError) { setError(saveError.message) } finally { setBusy(false) }
  }
  async function remove() {
    if (!id || !window.confirm('Hapus polygon area rawan ini?')) return
    setBusy(true); setError('')
    try { await request(`/admin/command/risiko/${id}`, { method: 'DELETE' }); setId(''); setForm(empty); await load() } catch (removeError) { setError(removeError.message) } finally { setBusy(false) }
  }
  const set = (key, value) => setForm((old) => ({ ...old, [key]: value }))
  return <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
    <form onSubmit={save} className="space-y-3 rounded-2xl border border-[#e7e0dc] bg-white p-5">
      <h3 className="font-bold text-[#432f2e]">{id ? 'Edit area rawan' : 'Tambah polygon wilayah rawan'}</h3>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}{success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
      <label className="block text-xs font-semibold">Wilayah<select required className="field-control mt-1" value={form.id_wilayah} onChange={(event) => set('id_wilayah', event.target.value)}><option value="">Pilih kelurahan</option>{regions.map((region) => <option key={region.id_wilayah} value={region.id_wilayah}>{region.kelurahan} · {region.kecamatan}</option>)}</select></label>
      <label className="block text-xs font-semibold">Tingkat kerawanan<select className="field-control mt-1" value={form.tingkat_kerawanan} onChange={(event) => set('tingkat_kerawanan', event.target.value)}><option value="rendah">Rendah</option><option value="sedang">Sedang</option><option value="tinggi">Tinggi</option></select></label>
      <label className="block text-xs font-semibold">Deskripsi<textarea rows="2" className="field-control mt-1" value={form.deskripsi} onChange={(event) => set('deskripsi', event.target.value)} /></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold">Sumber data<input required className="field-control mt-1" maxLength="150" value={form.sumber_nama} onChange={(event) => set('sumber_nama', event.target.value)} /></label><label className="block text-xs font-semibold">Tanggal sumber<input type="date" className="field-control mt-1" value={form.tanggal_data} onChange={(event) => set('tanggal_data', event.target.value)} /></label></div>
      <label className="block text-xs font-semibold">URL sumber yang dapat diverifikasi<input required type="url" className="field-control mt-1" maxLength="500" value={form.sumber_url} onChange={(event) => set('sumber_url', event.target.value)} /></label>
      <GeometryMap value={form.geometri} drawing={drawing} onPoint={addPoint} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.dipublikasikan} onChange={(event) => set('dipublikasikan', event.target.checked)} />Publikasikan area ini pada peta masyarakat</label>
      <div className="flex gap-2"><button disabled={busy} className="rounded-lg bg-[#432f2e] px-4 py-2 text-sm font-semibold text-white">{busy ? 'Menyimpan...' : 'Simpan area rawan'}</button>{id && <button type="button" disabled={busy} onClick={remove} className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700">Hapus</button>}</div>
      <p className="text-xs leading-5 text-slate-500">Polygon wajib berasal dari data/kajian yang sumbernya dicantumkan. Data kejadian banjir tidak digunakan untuk menyimpulkan tingkat kerawanan.</p>
    </form>
    <section className="rounded-2xl border border-[#e7e0dc] bg-white p-5"><h3 className="font-bold text-[#432f2e]">Polygon yang tersimpan</h3><ul className="mt-3 divide-y divide-slate-100">{items.map((item) => <li key={item.id_area} className="flex items-start justify-between gap-3 py-3"><div><p className="text-sm font-semibold">{item.kelurahan}, {item.kecamatan}</p><p className="mt-1 text-xs text-slate-500">Kerawanan {item.tingkat_kerawanan} · {Number(item.dipublikasikan) ? 'Dipublikasikan' : 'Draf'} · {item.sumber_nama}</p></div><button type="button" onClick={() => edit(item)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">Edit</button></li>)}</ul>{!items.length && <p className="mt-3 text-sm text-slate-500">Belum ada polygon risiko; sistem tidak membuat area palsu.</p>}</section>
  </div>
}

export default function AdminCommandCenter({ section, events, facilities, regions, riskAreas, onSaved }) {
  if (section === 'ringkasan') return <CommandDashboard events={events} facilities={facilities} regions={regions} riskAreas={riskAreas} onSaved={onSaved} />
  if (section === 'laporan') return <ReportManager />
  if (section === 'pengumuman') return <AnnouncementManager />
  if (section === 'pengguna') return <UserManager />
  if (section === 'aktivitas') return <NotificationsActivity />
  if (section === 'analisis') return <AnalyticsAndExport regions={regions} />
  if (section === 'polygon-rawan') return <RiskAreaManager regions={regions} />
  return null
}
