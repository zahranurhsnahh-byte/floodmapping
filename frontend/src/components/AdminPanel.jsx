import { useEffect, useState } from 'react'
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { CheckCircle2, Download, LogOut, MapPinned, Save, Trash2 } from 'lucide-react'
import AdminCommandCenter from './AdminCommandCenter.jsx'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'
const today = () => new Date().toISOString().slice(0, 10)

function coordinateSource(value) {
  return String(value || '').match(/https?:\/\/[^\s]+/)?.[0]?.replace(/[),.]+$/, '') || ''
}

async function saveRequest(path, body, method = 'POST') {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Penyimpanan data gagal.')
  return result
}

function Field({ label, children, className = '' }) {
  return <label className={`block ${className}`}><span className="mb-1.5 block text-xs font-semibold text-slate-600">{label}</span>{children}</label>
}

function Input({ value, onChange, type = 'text', required = false, maxLength }) {
  return <input type={type} required={required} maxLength={maxLength} value={value ?? ''} onChange={(event) => onChange(event.target.value)} className="field-control" />
}

function TextArea({ value, onChange, required = false, rows = 3 }) {
  return <textarea required={required} rows={rows} value={value ?? ''} onChange={(event) => onChange(event.target.value)} className="field-control resize-y" />
}

function SaveForm({ title, children, busy, error, success, onSubmit, onDelete }) {
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-slate-900">{title}</h3>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {success && <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 size={16} />{success}</p>}
      {children}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"><Save size={16} />{busy ? 'Menyimpan...' : 'Simpan perubahan'}</button>
        {onDelete && <button type="button" disabled={busy} onClick={onDelete} className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-60"><Trash2 size={16} />Hapus data</button>}
      </div>
    </form>
  )
}

function EditPicker({ label, id, onChange, options, text }) {
  return (
    <Field label={label}>
      <select value={id} onChange={(event) => onChange(event.target.value)} className="field-control">
        <option value="">Tambah data baru</option>
        {options.map((item) => <option key={item.id} value={item.id}>{text(item)}</option>)}
      </select>
    </Field>
  )
}

function StatusFields({ form, setForm }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Status sumber">
        <select value={form.status_verifikasi} onChange={(event) => setForm({ ...form, status_verifikasi: event.target.value })} className="field-control">
          <option value="belum_terverifikasi">Belum terverifikasi</option>
          <option value="terverifikasi">Terverifikasi</option>
        </select>
      </Field>
      <Field label="Tanggal pemeriksaan sumber">
        <Input type="date" value={form.tanggal_verifikasi} onChange={(value) => setForm({ ...form, tanggal_verifikasi: value })} />
      </Field>
    </div>
  )
}

function Coordinates({ form, setForm }) {
  const longitude = Number(form.longitude)
  const latitude = Number(form.latitude)
  const hasPoint = form.longitude !== '' && form.latitude !== ''
    && Number.isFinite(longitude) && Number.isFinite(latitude)
    && longitude >= -180 && longitude <= 180 && latitude >= -90 && latitude <= 90
  const center = hasPoint ? [latitude, longitude] : [-2.129, 106.109]

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Longitude (X, SRID 4326)">
          <Input value={form.longitude} onChange={(value) => setForm({ ...form, longitude: value })} />
        </Field>
        <Field label="Latitude (Y, SRID 4326)">
          <Input value={form.latitude} onChange={(value) => setForm({ ...form, latitude: value })} />
        </Field>
        <Field label="Ketepatan lokasi">
          <select
            value={form.ketepatan_lokasi}
            onChange={(event) => setForm({
              ...form,
              ketepatan_lokasi: event.target.value,
              ...(event.target.value === 'perkiraan_kelurahan' || event.target.value === 'belum_berkoordinat'
                ? { longitude: '', latitude: '' }
                : {}),
            })}
            className="field-control"
          >
            <option value="titik_terverifikasi">Titik terverifikasi</option>
            <option value="perkiraan_kelurahan">Perkiraan wilayah kelurahan</option>
            <option value="belum_terverifikasi">Titik belum terverifikasi</option>
            <option value="belum_berkoordinat">Belum memiliki koordinat</option>
          </select>
        </Field>
        <Field label="Sumber koordinat (dokumen / tautan)">
          <Input value={form.sumber_koordinat} onChange={(value) => setForm({ ...form, sumber_koordinat: value })} maxLength={500} />
        </Field>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-xs font-semibold text-slate-600">
          <MapPinned size={15} /> Klik peta untuk memilih titik
        </div>
        <div className="coordinate-picker-map">
          <MapContainer center={center} zoom={hasPoint ? 15 : 12} scrollWheelZoom className="map-canvas" aria-label="Pilih titik koordinat di peta">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapClickPicker
              hasPoint={hasPoint}
              longitude={longitude}
              latitude={latitude}
              onSelect={(point) => setForm((current) => ({
              ...current,
              longitude: point.longitude,
              latitude: point.latitude,
              ketepatan_lokasi: 'belum_terverifikasi',
              }))}
            />
            {hasPoint && <CircleMarker center={center} radius={8} pathOptions={{ color: '#432f2e', fillColor: '#c4dae8', fillOpacity: 1 }} />}
          </MapContainer>
        </div>
      </div>
      <p className="text-xs leading-5 text-slate-500">Titik baru wajib memiliki sumber koordinat. Jika sumber hanya menyebut kelurahan, jangan masukkan titik; gunakan status perkiraan agar polygon batas bersumber yang tersedia dapat ditampilkan.</p>
    </div>
  )
}

function MapClickPicker({ onSelect, hasPoint, longitude, latitude }) {
  const map = useMap()
  useEffect(() => {
    if (hasPoint) map.setView([latitude, longitude], Math.max(map.getZoom(), 15))
  }, [hasPoint, latitude, longitude, map])
  useMapEvents({
    click({ latlng }) {
      onSelect({
        longitude: latlng.lng.toFixed(6),
        latitude: latlng.lat.toFixed(6),
      })
    },
  })
  return null
}

function useSave(onSaved) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  async function submit(event, action) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await action()
      setSuccess('Data tersimpan dan waktu pembaruan tercatat.')
      await onSaved()
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setBusy(false)
    }
  }
  async function remove(action) {
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await action()
      setSuccess('Data dihapus.')
      await onSaved()
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, success, submit, remove }
}

function IncidentEditor({ events, regions, onSaved }) {
  const [id, setId] = useState('')
  const empty = { tanggal_kejadian: '', jenis_kejadian: '', kecamatan: '', kelurahan: '', sumber_data: '', deskripsi: '', longitude: '', latitude: '', ketepatan_lokasi: 'belum_berkoordinat', sumber_koordinat: '', status_verifikasi: 'belum_terverifikasi', tanggal_verifikasi: '', tinggi_air_cm: '', dampak: '', status_kejadian: 'aktif', dipublikasikan: true }
  const [form, setForm] = useState(empty)
  const saver = useSave(onSaved)

  const selectEvent = (value) => {
    setId(value)
    const event = events.find((item) => String(item.id_kejadian) === value)
    setForm(event ? {
      tanggal_kejadian: event.tanggal_kejadian?.slice(0, 10) || '',
      jenis_kejadian: event.jenis_kejadian || '',
      kecamatan: event.kecamatan || '',
      kelurahan: event.kelurahan || '',
      sumber_data: event.sumber_data || '',
      deskripsi: event.deskripsi || '',
      longitude: event.longitude ?? '',
      latitude: event.latitude ?? '',
      ketepatan_lokasi: event.status_lokasi || event.ketepatan_lokasi || 'belum_terverifikasi',
      sumber_koordinat: event.sumber_koordinat || coordinateSource(event.sumber_data),
      status_verifikasi: event.status_verifikasi || 'belum_terverifikasi',
      tanggal_verifikasi: event.tanggal_verifikasi?.slice(0, 10) || '',
      tinggi_air_cm: event.tinggi_air_cm ?? '',
      dampak: event.dampak || '',
      status_kejadian: event.status_kejadian || 'aktif',
      dipublikasikan: Number(event.dipublikasikan ?? 1) === 1,
    } : empty)
  }

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const save = async (event) => saver.submit(event, async () => {
    const path = id ? `/admin/kejadian/${id}` : '/admin/kejadian'
    await saveRequest(path, form, id ? 'PUT' : 'POST')
    if (!id) { setId(''); setForm(empty) }
  })
  const remove = () => {
    if (!id || !window.confirm('Hapus kejadian ini beserta lokasi dan sumber terkait? Tindakan ini tidak dapat dibatalkan.')) return
    saver.remove(async () => {
      await saveRequest(`/admin/kejadian/${id}`, null, 'DELETE')
      setId('')
      setForm(empty)
    })
  }

  return (
    <SaveForm title="Catatan kejadian banjir" {...saver} onSubmit={save} onDelete={id ? remove : null}>
      <EditPicker label="Pilih kejadian untuk memperbarui" id={id} onChange={selectEvent} options={events.map((item) => ({ ...item, id: item.id_kejadian }))} text={(item) => `${item.tanggal_kejadian} · ${item.kelurahan}, ${item.kecamatan} · ${item.jenis_kejadian}`} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tanggal kejadian"><Input required type="date" value={form.tanggal_kejadian} onChange={(value) => set('tanggal_kejadian', value)} /></Field>
        <Field label="Jenis kejadian"><Input required maxLength={100} value={form.jenis_kejadian} onChange={(value) => set('jenis_kejadian', value)} /></Field>
        <Field label="Kecamatan"><select required value={regions.find((item) => item.kecamatan === form.kecamatan && item.kelurahan === form.kelurahan)?.id_wilayah || ''} onChange={(event) => { const region = regions.find((item) => String(item.id_wilayah) === event.target.value); setForm((old) => ({ ...old, kecamatan: region?.kecamatan || '', kelurahan: region?.kelurahan || '' })) }} className="field-control"><option value="">Pilih kelurahan</option>{regions.map((region) => <option key={region.id_wilayah} value={region.id_wilayah}>{region.kelurahan} · {region.kecamatan}</option>)}</select></Field>
        <Field label="Sumber informasi"><Input required maxLength={2000} value={form.sumber_data} onChange={(value) => set('sumber_data', value)} /></Field>
      </div>
      <Field label="Deskripsi"><TextArea value={form.deskripsi} onChange={(value) => set('deskripsi', value)} rows={4} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Perkiraan ketinggian air (cm)"><Input type="number" value={form.tinggi_air_cm} onChange={(value) => set('tinggi_air_cm', value)} /></Field>
        <Field label="Status kejadian"><select value={form.status_kejadian} onChange={(event) => set('status_kejadian', event.target.value)} className="field-control"><option value="aktif">Aktif</option><option value="selesai">Selesai</option><option value="nonaktif">Nonaktif</option></select></Field>
      </div>
      <Field label="Dampak kejadian"><TextArea value={form.dampak} onChange={(value) => set('dampak', value)} rows={3} /></Field>
      <Field label="Publikasi kejadian"><select value={form.dipublikasikan ? '1' : '0'} onChange={(event) => set('dipublikasikan', event.target.value === '1')} className="field-control"><option value="1">Tampilkan pada halaman publik</option><option value="0">Simpan sebagai non-publik</option></select></Field>
      <StatusFields form={form} setForm={setForm} />
      <Coordinates form={form} setForm={setForm} />
      <p className="text-xs text-slate-500">Wilayah terpilih: {form.kelurahan || 'belum dipilih'}, {form.kecamatan || 'belum dipilih'}.</p>
    </SaveForm>
  )
}

function FacilityEditor({ facilities, onSaved }) {
  const [id, setId] = useState('')
  const empty = { nama_fasilitas: '', jenis_fasilitas: '', sumber_data: '', alamat: '', longitude: '', latitude: '', ketepatan_lokasi: 'belum_berkoordinat', sumber_koordinat: '', kontak: '', kapasitas: '', status_ketersediaan: 'belum_diketahui', deskripsi_fasilitas: '' }
  const [form, setForm] = useState(empty)
  const saver = useSave(onSaved)

  const selectFacility = (value) => {
    setId(value)
    const facility = facilities.find((item) => String(item.id_fasilitas) === value)
    setForm(facility ? {
      nama_fasilitas: facility.nama_fasilitas || '',
      jenis_fasilitas: facility.jenis_fasilitas || '',
      sumber_data: facility.sumber_data || '',
      alamat: facility.alamat || '',
      longitude: facility.longitude ?? '',
      latitude: facility.latitude ?? '',
      ketepatan_lokasi: facility.status_lokasi || facility.ketepatan_lokasi || 'belum_terverifikasi',
      sumber_koordinat: facility.sumber_koordinat || coordinateSource(facility.sumber_data),
      kontak: facility.kontak || '',
      kapasitas: facility.kapasitas ?? '',
      status_ketersediaan: facility.status_ketersediaan || 'belum_diketahui',
      deskripsi_fasilitas: facility.deskripsi_fasilitas || '',
    } : empty)
  }

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const save = async (event) => saver.submit(event, async () => {
    const saved = await saveRequest(id ? `/admin/fasilitas/${id}` : '/admin/fasilitas', form, id ? 'PUT' : 'POST')
    const facilityId = id || saved.id_fasilitas
    await saveRequest(`/admin/command/fasilitas/${facilityId}`, {
      kontak: form.kontak,
      kapasitas: form.kapasitas,
      status_ketersediaan: form.status_ketersediaan,
      deskripsi: form.deskripsi_fasilitas,
    }, 'PUT')
    if (!id) { setId(''); setForm(empty) }
  })
  const remove = () => {
    if (!id || !window.confirm('Hapus fasilitas ini? Tindakan ini tidak dapat dibatalkan.')) return
    saver.remove(async () => {
      await saveRequest(`/admin/fasilitas/${id}`, null, 'DELETE')
      setId('')
      setForm(empty)
    })
  }

  return (
    <SaveForm title="Fasilitas bencana" {...saver} onSubmit={save} onDelete={id ? remove : null}>
      <EditPicker label="Pilih fasilitas untuk memperbarui" id={id} onChange={selectFacility} options={facilities.map((item) => ({ ...item, id: item.id_fasilitas }))} text={(item) => item.nama_fasilitas} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama fasilitas"><Input required maxLength={150} value={form.nama_fasilitas} onChange={(value) => set('nama_fasilitas', value)} /></Field>
        <Field label="Jenis fasilitas"><Input required maxLength={100} value={form.jenis_fasilitas} onChange={(value) => set('jenis_fasilitas', value)} /></Field>
        <Field label="Alamat"><Input maxLength={500} value={form.alamat} onChange={(value) => set('alamat', value)} /></Field>
      </div>
      <Field label="Sumber data (tautan/dokumen)"><TextArea required value={form.sumber_data} onChange={(value) => set('sumber_data', value)} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kontak"><Input maxLength={100} value={form.kontak} onChange={(value) => set('kontak', value)} /></Field>
        <Field label="Kapasitas (jika relevan)"><Input type="number" value={form.kapasitas} onChange={(value) => set('kapasitas', value)} /></Field>
        <Field label="Status ketersediaan"><select value={form.status_ketersediaan} onChange={(event) => set('status_ketersediaan', event.target.value)} className="field-control"><option value="belum_diketahui">Belum diketahui</option><option value="tersedia">Tersedia</option><option value="terbatas">Terbatas</option><option value="tidak_tersedia">Tidak tersedia</option></select></Field>
      </div>
      <Field label="Deskripsi fasilitas"><TextArea value={form.deskripsi_fasilitas} onChange={(value) => set('deskripsi_fasilitas', value)} rows={3} /></Field>
      <Coordinates form={form} setForm={setForm} />
    </SaveForm>
  )
}

function RegionEditor({ regions, onSaved }) {
  const [id, setId] = useState('')
  const empty = { kecamatan: '', kelurahan: '', sumber_data: '' }
  const [form, setForm] = useState(empty)
  const saver = useSave(onSaved)

  const selectRegion = (value) => {
    setId(value)
    const region = regions.find((item) => String(item.id_wilayah) === value)
    setForm(region ? { kecamatan: region.kecamatan, kelurahan: region.kelurahan, sumber_data: region.sumber_data || '' } : empty)
  }

  const save = async (event) => saver.submit(event, async () => {
    if (!id) throw new Error('Pilih wilayah yang sudah ada untuk memperbarui.')
    await saveRequest(`/admin/wilayah/${id}`, form, 'PUT')
  })

  return (
    <SaveForm title="Informasi wilayah (perbarui wilayah yang ada)" {...saver} onSubmit={save}>
      <EditPicker label="Wilayah" id={id} onChange={selectRegion} options={regions.map((item) => ({ ...item, id: item.id_wilayah }))} text={(item) => `${item.kelurahan} · ${item.kecamatan}`} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kecamatan"><Input required maxLength={100} value={form.kecamatan} onChange={(value) => setForm({ ...form, kecamatan: value })} /></Field>
        <Field label="Kelurahan"><Input required maxLength={100} value={form.kelurahan} onChange={(value) => setForm({ ...form, kelurahan: value })} /></Field>
      </div>
      <Field label="Sumber / catatan pembaruan"><TextArea value={form.sumber_data} onChange={(value) => setForm({ ...form, sumber_data: value })} /></Field>
    </SaveForm>
  )
}

function InformationEditor({ information, onSaved }) {
  const [id, setId] = useState('')
  const empty = { kategori: 'kesiapsiagaan', judul: '', ringkasan: '', tanggal_publikasi: '', sumber_nama: '', sumber_url: '', status_verifikasi: 'belum_terverifikasi', diperiksa_pada: '' }
  const [form, setForm] = useState(empty)
  const saver = useSave(onSaved)

  const selectInformation = (value) => {
    setId(value)
    const item = information.find((entry) => String(entry.id_informasi) === value)
    setForm(item ? {
      kategori: item.kategori,
      judul: item.judul,
      ringkasan: item.ringkasan,
      tanggal_publikasi: item.tanggal_publikasi?.slice(0, 10) || '',
      sumber_nama: item.sumber_nama,
      sumber_url: item.sumber_url,
      status_verifikasi: item.status_verifikasi,
      diperiksa_pada: item.diperiksa_pada?.slice(0, 10) || '',
    } : empty)
  }

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const save = async (event) => saver.submit(event, async () => {
    await saveRequest(id ? `/admin/informasi/${id}` : '/admin/informasi', form, id ? 'PUT' : 'POST')
    if (!id) { setId(''); setForm(empty) }
  })

  return (
    <SaveForm title="Berita, potensi, dan kesiapsiagaan" {...saver} onSubmit={save}>
      <EditPicker label="Pilih informasi untuk memperbarui" id={id} onChange={selectInformation} options={information.map((item) => ({ ...item, id: item.id_informasi }))} text={(item) => `${item.tanggal_publikasi} · ${item.judul}`} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kategori"><select value={form.kategori} onChange={(event) => set('kategori', event.target.value)} className="field-control"><option value="potensi">Potensi / kerawanan</option><option value="kesiapsiagaan">Kesiapsiagaan</option></select></Field>
        <Field label="Tanggal publikasi"><Input required type="date" value={form.tanggal_publikasi} onChange={(value) => set('tanggal_publikasi', value)} /></Field>
      </div>
      <Field label="Judul"><Input required maxLength={255} value={form.judul} onChange={(value) => set('judul', value)} /></Field>
      <Field label="Ringkasan"><TextArea required value={form.ringkasan} onChange={(value) => set('ringkasan', value)} rows={4} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama sumber"><Input required maxLength={150} value={form.sumber_nama} onChange={(value) => set('sumber_nama', value)} /></Field>
        <Field label="URL sumber"><Input required maxLength={500} value={form.sumber_url} onChange={(value) => set('sumber_url', value)} /></Field>
      </div>
      <Field label="Status pemeriksaan">
        <select value={form.status_verifikasi} onChange={(event) => set('status_verifikasi', event.target.value)} className="field-control">
          <option value="belum_terverifikasi">Belum terverifikasi</option>
          <option value="diberitakan">Diberitakan (klaim sumber media)</option>
          <option value="terverifikasi">Sumber diperiksa</option>
        </select>
      </Field>
      <Field label="Tanggal pemeriksaan sumber"><Input type="date" value={form.diperiksa_pada} onChange={(value) => set('diperiksa_pada', value)} /></Field>
    </SaveForm>
  )
}

function RiskEditor({ areas, onSaved }) {
  const [id, setId] = useState('')
  const [status, setStatus] = useState('diberitakan')
  const [note, setNote] = useState('')
  const saver = useSave(onSaved)

  const selectArea = (value) => {
    setId(value)
    const area = areas.find((item) => String(item.id_rawan) === value)
    setStatus(area?.status_verifikasi || 'diberitakan')
    setNote(area?.catatan_pemetaan || '')
  }

  const save = async (event) => saver.submit(event, async () => {
    if (!id) throw new Error('Pilih wilayah rawan yang ingin diperbarui.')
    await saveRequest(`/admin/wilayah-rawan/${id}`, {
      status_verifikasi: status,
      catatan_pemetaan: note,
      diperiksa_pada: status === 'terverifikasi' ? today() : '',
    }, 'PUT')
  })

  return (
    <SaveForm title="Klasifikasi wilayah rawan (tanpa geometri)" {...saver} onSubmit={save}>
      <EditPicker label="Wilayah pada sumber" id={id} onChange={selectArea} options={areas.map((item) => ({ ...item, id: item.id_rawan }))} text={(item) => `${item.kelurahan_sumber} · ${item.kecamatan_sumber}`} />
      <Field label="Status"><select value={status} onChange={(event) => setStatus(event.target.value)} className="field-control"><option value="diberitakan">Diberitakan</option><option value="belum_terverifikasi">Belum terverifikasi</option><option value="terverifikasi">Terverifikasi</option></select></Field>
      <Field label="Catatan verifikasi / pemadanan"><TextArea value={note} onChange={setNote} /></Field>
      <p className="text-xs text-slate-500">Pembaruan ini hanya mengubah keterangan sumber. Tidak membuat poligon atau koordinat.</p>
    </SaveForm>
  )
}

function BoundaryImportEditor({ onSaved }) {
  const [form, setForm] = useState({
    sumber_nama: '',
    sumber_url: '',
    tanggal_data: '',
    properti_kecamatan: 'kecamatan',
    properti_kelurahan: 'kelurahan',
  })
  const [geojson, setGeojson] = useState(null)
  const [fileName, setFileName] = useState('')
  const [importResult, setImportResult] = useState(null)
  const saver = useSave(onSaved)

  const chooseFile = async (event) => {
    const [file] = event.target.files || []
    setGeojson(null)
    setFileName(file?.name || '')
    setImportResult(null)
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text())
      if (parsed.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
        throw new Error('Berkas harus berupa GeoJSON FeatureCollection.')
      }
      setGeojson(parsed)
    } catch (error) {
      setFileName('')
      setGeojson(null)
      setImportResult({ error: error.message || 'Berkas GeoJSON tidak dapat dibaca.' })
    }
  }

  const submit = async (event) => saver.submit(event, async () => {
    if (!geojson) throw new Error('Pilih berkas GeoJSON FeatureCollection yang valid.')
    const result = await saveRequest('/admin/wilayah-geometri/impor', {
      ...form,
      geojson,
    })
    setImportResult(result)
  })

  return (
    <SaveForm title="Impor batas administrasi dari GeoJSON" {...saver} onSubmit={submit}>
      <p className="text-sm leading-6 text-slate-600">Batas yang berhasil dipadankan akan dipakai untuk area perkiraan kejadian dan layer wilayah rawan. Setiap impor membuat versi aktif baru; versi lama tetap tersimpan dan fitur yang tidak cocok dilewati tanpa menghapus data.</p>
      <Field label="GeoJSON (FeatureCollection; Polygon/MultiPolygon)">
        <input type="file" accept=".geojson,.json,application/geo+json,application/json" onChange={chooseFile} className="field-control file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-blue-800" />
        {fileName && <span className="mt-1 block text-xs text-slate-500">{fileName}{geojson ? ` · ${geojson.features.length} fitur terbaca` : ''}</span>}
      </Field>
      {importResult?.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{importResult.error}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama sumber resmi / kajian">
          <Input required maxLength={150} value={form.sumber_nama} onChange={(value) => setForm({ ...form, sumber_nama: value })} />
        </Field>
        <Field label="URL halaman / dataset sumber">
          <Input required maxLength={500} value={form.sumber_url} onChange={(value) => setForm({ ...form, sumber_url: value })} />
        </Field>
        <Field label="Tanggal data batas (jika tercantum)">
          <Input type="date" value={form.tanggal_data} onChange={(value) => setForm({ ...form, tanggal_data: value })} />
        </Field>
        <Field label="Nama properti kecamatan pada GeoJSON">
          <Input required maxLength={100} value={form.properti_kecamatan} onChange={(value) => setForm({ ...form, properti_kecamatan: value })} />
        </Field>
        <Field label="Nama properti kelurahan pada GeoJSON">
          <Input required maxLength={100} value={form.properti_kelurahan} onChange={(value) => setForm({ ...form, properti_kelurahan: value })} />
        </Field>
      </div>
      <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">Gunakan data batas yang sumbernya dapat diperiksa dan koordinat GeoJSON berurutan longitude, latitude (EPSG:4326). Nama kecamatan dan kelurahan harus cocok persis dengan data wilayah FloodMapping. Jangan unggah titik pusat atau batas hasil perkiraan.</p>
      {importResult?.ok && (
        <div role="status" className="space-y-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          <p><strong>{importResult.tersimpan}</strong> polygon disimpan; <strong>{importResult.tidak_cocok}</strong> fitur tidak dipadankan. Versi lama dipertahankan.</p>
          {importResult.fitur_dilewati?.length > 0 && (
            <ul className="list-inside list-disc text-xs">
              {importResult.fitur_dilewati.slice(0, 10).map((item) => <li key={`${item.fitur}-${item.alasan}`}>Fitur {item.fitur}: {item.kelurahan ? `${item.kelurahan}, ${item.kecamatan} — ` : ''}{item.alasan}</li>)}
              {importResult.fitur_dilewati.length > 10 && <li>{importResult.fitur_dilewati.length - 10} fitur lain tidak ditampilkan.</li>}
            </ul>
          )}
        </div>
      )}
    </SaveForm>
  )
}

function AdminMetric({ label, value, tone = 'bg-slate-50' }) {
  return (
    <article className={`rounded-xl border border-slate-200 ${tone} p-4`}>
      <p className="text-xs font-semibold text-slate-600">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{Number(value ?? 0).toLocaleString('id-ID')}</p>
    </article>
  )
}

function AdminBreakdown({ title, rows, label }) {
  const maximum = Math.max(...rows.map((row) => Number(row.jumlah)), 1)
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="mb-4 font-bold text-slate-900">{title}</h3>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={label(row)} className="space-y-1">
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-slate-700">{label(row)}</span>
                <strong className="text-slate-800">{Number(row.jumlah).toLocaleString('id-ID')}</strong>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-blue-600" style={{ width: `${Number(row.jumlah) / maximum * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">Belum ada data.</p>}
    </section>
  )
}

export default function AdminPanel({ username, onLogout, events, facilities, regions, information, riskAreas, riskPolygons = [], onSaved }) {
  const [section, setSection] = useState('kejadian')
  const [dashboard, setDashboard] = useState(null)
  const [verificationRows, setVerificationRows] = useState([])
  const [adminEvents, setAdminEvents] = useState(events)
  const [dataError, setDataError] = useState('')
  const [dashboardLoading, setDashboardLoading] = useState(true)

  async function requestAdminData() {
    const [summaryResponse, verificationResponse, eventResponse] = await Promise.all([
      fetch(`${API_BASE}/admin/dashboard`, { credentials: 'include' }),
      fetch(`${API_BASE}/admin/verifikasi`, { credentials: 'include' }),
      fetch(`${API_BASE}/admin/command/kejadian`, { credentials: 'include' }),
    ])
    const [summary, pending, allEvents] = await Promise.all([
      summaryResponse.json(), verificationResponse.json(), eventResponse.json(),
    ])
    if (!summaryResponse.ok) throw new Error(summary.error || 'Ringkasan admin tidak dapat dimuat.')
    if (!verificationResponse.ok) throw new Error(pending.error || 'Daftar verifikasi tidak dapat dimuat.')
    if (!eventResponse.ok) throw new Error(allEvents.error || 'Daftar seluruh kejadian admin tidak dapat dimuat.')
    return { summary, pending, allEvents }
  }

  async function loadAdminData(refreshing = false) {
    if (refreshing) {
      setDataError('')
      setDashboardLoading(true)
    }
    try {
      const { summary, pending, allEvents } = await requestAdminData()
      setDashboard(summary)
      setVerificationRows(pending)
      setAdminEvents(allEvents)
    } catch (error) {
      setDataError(error.message)
    } finally {
      setDashboardLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    requestAdminData().then(({ summary, pending, allEvents }) => {
      if (!active) return
      setDashboard(summary)
      setVerificationRows(pending)
      setAdminEvents(allEvents)
    }).catch((error) => {
      if (active) setDataError(error.message)
    }).finally(() => {
      if (active) setDashboardLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  async function refreshData() {
    await onSaved()
    await loadAdminData(true)
  }

  async function downloadReport() {
    try {
      const response = await fetch(`${API_BASE}/admin/laporan/kejadian.csv`, { credentials: 'include' })
      if (!response.ok) {
        const result = await response.json()
        throw new Error(result.error || 'Laporan tidak dapat diunduh.')
      }
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = 'laporan-kejadian-banjir.csv'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setDataError(error.message)
    }
  }

  const tabs = [
    ['ringkasan', 'Ringkasan'], ['kejadian', 'Kejadian'], ['fasilitas', 'Fasilitas'],
    ['wilayah', 'Wilayah'], ['informasi', 'Berita'], ['rawan', 'Verifikasi'],
    ['geometri', 'Batas GeoJSON'], ['laporan', 'Laporan masyarakat'],
    ['polygon-rawan', 'Polygon rawan'], ['pengumuman', 'Pengumuman'],
    ['analisis', 'Analisis & ekspor'], ['pengguna', 'Pengguna'],
    ['aktivitas', 'Notifikasi & aktivitas'],
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div><p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Dashboard administrator</p><h2 className="text-2xl font-bold text-slate-950">Kelola data portal</h2><p className="mt-1 text-sm text-slate-500">Masuk sebagai {username}. Penghapusan memerlukan konfirmasi; sumber dan ketepatan lokasi dicatat.</p></div>
        <button onClick={onLogout} className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"><LogOut size={15} />Keluar</button>
      </div>
      {dataError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{dataError}</p>}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Jenis data yang dikelola">
        {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={section === id} onClick={() => setSection(id)} className={`rounded-full px-4 py-2 text-sm font-semibold ${section === id ? 'bg-blue-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>{label}</button>)}
      </div>
      {section === 'ringkasan' && (
        <div className="space-y-4">
          <AdminCommandCenter
            section={section}
            events={adminEvents}
            facilities={facilities}
            regions={regions}
            riskAreas={[...riskAreas, ...riskPolygons]}
            onSaved={refreshData}
          />
          <div className="flex justify-end">
            <button type="button" onClick={downloadReport} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <Download size={16} /> Ekspor kejadian CSV
            </button>
          </div>
          {dashboardLoading ? <p className="text-sm text-slate-500">Memuat ringkasan database...</p> : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <AdminMetric label="Total kejadian banjir" value={dashboard?.kejadian} tone="bg-red-50" />
                <AdminMetric label="Kecamatan" value={dashboard?.kecamatan} />
                <AdminMetric label="Kelurahan" value={dashboard?.kelurahan} />
                <AdminMetric label="Fasilitas bencana / kesehatan" value={dashboard?.fasilitas} tone="bg-blue-50" />
                <AdminMetric label="Kelurahan dengan polygon bersumber" value={dashboard?.wilayah_berbatas} tone="bg-blue-50" />
                <AdminMetric label="Kelurahan tanpa polygon" value={dashboard?.wilayah_tanpa_poligon} tone="bg-amber-50" />
                <AdminMetric label="Titik dengan SRID 4326" value={dashboard?.koordinat_valid} tone="bg-emerald-50" />
                <AdminMetric label="Kejadian/lokasi/fasilitas tanpa titik valid" value={dashboard?.belum_berkoordinat} tone="bg-amber-50" />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <AdminBreakdown title="Kejadian berdasarkan tahun" rows={dashboard?.per_tahun || []} label={(row) => String(row.tahun)} />
                <AdminBreakdown title="Kejadian berdasarkan kecamatan" rows={dashboard?.per_kecamatan || []} label={(row) => row.kecamatan} />
              </div>
            </>
          )}
        </div>
      )}
      {section === 'kejadian' && <IncidentEditor events={adminEvents} regions={regions} onSaved={refreshData} />}
      {section === 'fasilitas' && <FacilityEditor facilities={facilities} onSaved={refreshData} />}
      {section === 'wilayah' && <RegionEditor regions={regions} onSaved={refreshData} />}
      {section === 'informasi' && <InformationEditor information={information} onSaved={refreshData} />}
      {section === 'rawan' && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="font-bold text-slate-900">Data lokasi yang perlu diperiksa</h3>
            <p className="mt-1 text-sm text-slate-500">Titik tanpa sumber atau status terverifikasi tidak dinyatakan presisi; data tanpa koordinat tetap disimpan.</p>
            {verificationRows.length ? (
              <ul className="mt-4 divide-y divide-slate-100">
                {verificationRows.map((row) => (
                  <li key={`${row.jenis_data}-${row.id_data}`} className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center">
                    <span className="text-sm font-medium text-slate-800">{row.nama} <span className="font-normal text-slate-500">· {row.jenis_data}</span></span>
                    <span className="text-xs text-amber-800">{row.status_lokasi.replaceAll('_', ' ')}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-4 text-sm text-emerald-800">Tidak ada catatan lokasi yang memerlukan verifikasi.</p>}
          </section>
          <RiskEditor areas={riskAreas} onSaved={refreshData} />
        </div>
      )}
      {section === 'geometri' && <BoundaryImportEditor onSaved={refreshData} />}
      {['laporan', 'polygon-rawan', 'pengumuman', 'analisis', 'pengguna', 'aktivitas'].includes(section) && (
        <AdminCommandCenter
          section={section}
          events={adminEvents}
          facilities={facilities}
          regions={regions}
          riskAreas={[...riskAreas, ...riskPolygons]}
          onSaved={refreshData}
        />
      )}
    </div>
  )
}
