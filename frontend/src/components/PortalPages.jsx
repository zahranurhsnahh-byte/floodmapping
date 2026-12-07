import { AlertTriangle, ArrowUpRight, CalendarDays, Newspaper, ShieldAlert } from 'lucide-react'
import MapPanel from './MapPanel.jsx'

function displayDate(value) {
  if (!value) return 'Belum dicantumkan'
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
    .format(new Date(`${value.slice(0, 10)}T00:00:00`))
}

function Heading({ eyebrow, title, description }) {
  return (
    <div className="mb-6">
      <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{eyebrow}</p>
      <h2 className="text-2xl font-bold tracking-tight text-slate-950">{title}</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">{description}</p>
    </div>
  )
}

function SourceLink({ href, children = 'Buka sumber' }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:text-blue-900">
      {children} <ArrowUpRight size={14} />
    </a>
  )
}

export function RiskAreas({ areas, polygonAreas = [], events, facilities, regions, onNavigate }) {
  const districts = [...new Set(areas.map((area) => area.kecamatan_sumber))]
  const unmatched = areas.filter((area) => !Number(area.cocok_dengan_wilayah)).length
  const sourceUrl = areas[0]?.sumber_url
  const allMapAreas = [...areas, ...polygonAreas]

  return (
    <div className="space-y-5">
      <Heading
        eyebrow="Pemetaan kerawanan"
        title="Wilayah yang diberitakan rawan banjir"
        description="Daftar sumber informasi kerawanan dan polygon kajian yang dimasukkan admin ditampilkan terpisah dari catatan kejadian banjir."
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs font-medium text-slate-500">Kelurahan dalam sumber</p><p className="mt-1 text-2xl font-bold text-slate-900">{areas.length}</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs font-medium text-slate-500">Kecamatan yang disebut</p><p className="mt-1 text-2xl font-bold text-slate-900">{districts.length}</p></div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><p className="text-xs font-medium text-amber-800">Nama belum dipadankan</p><p className="mt-1 text-2xl font-bold text-amber-950">{unmatched}</p></div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><p className="text-xs font-medium text-amber-800">Polygon kajian yang dipublikasikan</p><p className="mt-1 text-2xl font-bold text-amber-950">{polygonAreas.length}</p></div>
      </div>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 shrink-0 text-amber-600" size={20} />
            <div>
              <h3 className="font-bold text-slate-900">{polygonAreas.length ? 'Layer area rawan dari polygon bersumber' : 'Layer polygon rawan belum tersedia'}</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">{polygonAreas.length ? 'Polygon yang ditampilkan berasal dari sumber yang dicatat admin. Daftar pemberitaan lama tidak diubah menjadi geometri.' : 'Daftar pemberitaan lama tidak menyediakan geometri. Karena itu peta tidak menggambar area, titik pusat, atau batas perkiraan.'} Lihat sumber pada setiap area.</p>
            </div>
          </div>
        </div>
        <MapPanel events={events} facilities={facilities} riskAreas={allMapAreas} regions={regions} onViewRisks={() => document.getElementById('daftar-wilayah-rawan')?.scrollIntoView({ behavior: 'smooth' })} />
      </section>
      {polygonAreas.length > 0 && <section className="rounded-2xl border border-amber-200 bg-white p-5"><h3 className="font-bold text-slate-900">Area polygon berdasarkan kajian</h3><div className="mt-3 grid gap-3 md:grid-cols-2">{polygonAreas.map((area) => <article key={area.id_rawan} className="rounded-xl border border-slate-100 p-4"><p className="font-semibold text-slate-800">{area.kelurahan_sumber}, {area.kecamatan_sumber}</p><p className="mt-1 text-sm text-amber-800">Kerawanan {String(area.kategori || '').replace('Tingkat kerawanan ', '')}</p>{area.catatan_pemetaan && <p className="mt-2 text-sm text-slate-600">{area.catatan_pemetaan}</p>}<p className="mt-2 text-xs text-slate-500">Sumber: {area.geometri_risiko_sumber_nama}</p><SourceLink href={area.geometri_risiko_sumber_url} /></article>)}</div></section>}
      <section id="daftar-wilayah-rawan" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center">
          <div><h3 className="font-bold text-slate-900">Daftar kelurahan menurut sumber</h3><p className="mt-1 text-xs text-slate-500">Status “diberitakan” berarti klasifikasi mengikuti laporan media yang mengutip BPBD, belum disertai geometri resmi.</p></div>
          {sourceUrl && <SourceLink href={sourceUrl}>Lihat artikel 18 Nov 2026</SourceLink>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Kecamatan (sumber)</th><th className="px-5 py-3">Kelurahan (sumber)</th><th className="px-5 py-3">Kesesuaian data wilayah</th><th className="px-5 py-3">Verifikasi</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {areas.map((area) => (
                <tr key={area.id_rawan} className="hover:bg-slate-50">
                  <td className="px-5 py-3.5 font-medium text-slate-700">{area.kecamatan_sumber}</td>
                  <td className="px-5 py-3.5 text-slate-700">{area.kelurahan_sumber}</td>
                  <td className="px-5 py-3.5 text-slate-500">{Number(area.cocok_dengan_wilayah) ? `Dipadankan: ${area.kelurahan}` : area.catatan_pemetaan}</td>
                  <td className="px-5 py-3.5"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${area.status_verifikasi === 'terverifikasi' ? 'bg-emerald-100 text-emerald-900' : area.status_verifikasi === 'belum_terverifikasi' ? 'bg-slate-100 text-slate-700' : 'bg-amber-100 text-amber-900'}`}>{area.status_verifikasi === 'terverifikasi' ? 'Terverifikasi' : area.status_verifikasi === 'belum_terverifikasi' ? 'Belum terverifikasi' : 'Diberitakan'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Nama yang belum cocok tidak dipaksa ditautkan ke kelurahan lain. Tidak ada koordinat atau batas wilayah yang dibuat.</div>
      </section>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><CalendarDays size={14} /> Publikasi: {areas[0] ? displayDate(areas[0].tanggal_publikasi) : 'belum tersedia'} · Sumber: Jurnal Indonesia · <button onClick={onNavigate} className="font-semibold text-blue-700 hover:underline">Kembali ke ringkasan</button></div>
      {!areas.length && <div role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle size={17} className="mr-2 inline" />Data wilayah rawan belum dimigrasikan.</div>}
    </div>
  )
}

export function InformationPage({ information }) {
  const categories = [
    { id: 'potensi', title: 'Potensi dan kerawanan', description: 'Informasi potensi tidak dihitung sebagai kejadian aktual.' },
    { id: 'kesiapsiagaan', title: 'Berita kesiapsiagaan', description: 'Kegiatan pencegahan dan kesiapsiagaan, bukan laporan banjir.' },
  ]

  return (
    <div className="space-y-8">
      <Heading eyebrow="Informasi kebencanaan" title="Berita & kesiapsiagaan" description="Setiap informasi menyertakan tanggal publikasi, ringkasan, status pemeriksaan, dan tautan ke sumber." />
      {categories.map((category) => {
        const items = information.filter((item) => item.kategori === category.id)
        return (
          <section key={category.id}>
            <div className="mb-3"><h3 className="font-bold text-slate-900">{category.title}</h3><p className="text-sm text-slate-500">{category.description}</p></div>
            {items.length ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {items.map((item) => (
                  <article key={item.id_informasi} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <span className={`rounded-lg p-2 ${item.kategori === 'potensi' ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-700'}`}>
                        {item.kategori === 'potensi' ? <AlertTriangle size={19} /> : <Newspaper size={19} />}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{item.status_verifikasi === 'terverifikasi' ? 'Sumber diperiksa' : 'Diberitakan'}</span>
                    </div>
                    <p className="mt-4 text-xs font-semibold text-slate-500">Publikasi {displayDate(item.tanggal_publikasi)}</p>
                    <h4 className="mt-1 text-lg font-bold text-slate-900">{item.judul}</h4>
                    <p className="mt-2 text-sm leading-6 text-slate-600">{item.ringkasan}</p>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                      <span className="text-xs text-slate-500">Sumber: {item.sumber_nama}</span>
                      <SourceLink href={item.sumber_url} />
                    </div>
                  </article>
                ))}
              </div>
            ) : <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Belum ada informasi pada kategori ini.</div>}
          </section>
        )
      })}
    </div>
  )
}
