import { useEffect, useState } from 'react'
import * as api from '../api'
import type { TravelLog } from '../types'
import Modal, { Field, inputCls, btnPrimary, btnSecondary } from '../components/Modal'

const TODAY = new Date().toISOString().slice(0, 10)
const DEFAULT_FORM = { travel_date: TODAY, from_location: '', to_location: '', miles: '', fuel_gallons: '', fuel_cost: '', fuel_price_per_gal: '', odometer_start: '', odometer_end: '', drive_time_hrs: '', road_conditions: '', notes: '' }

function fmtDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function Mileage() {
  const [logs, setLogs] = useState<TravelLog[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<TravelLog | null>(null)
  const [form, setForm] = useState(DEFAULT_FORM)
  const [saving, setSaving] = useState(false)
  const [yearFilter, setYearFilter] = useState(() => new Date().getFullYear())

  async function load() {
    setLogs(await api.fetchTravelLogs()); setLoading(false)
  }
  useEffect(() => { load() }, [])

  function setF(k: string, v: string) { setForm((f) => ({ ...f, [k]: v })) }

  function openAdd() { setEditing(null); setForm(DEFAULT_FORM); setShowModal(true) }
  function openEdit(t: TravelLog) {
    setEditing(t)
    setForm({
      travel_date: t.travel_date, from_location: t.from_location ?? '', to_location: t.to_location,
      miles: t.miles != null ? String(t.miles) : '', fuel_gallons: t.fuel_gallons != null ? String(t.fuel_gallons) : '',
      fuel_cost: t.fuel_cost != null ? String(t.fuel_cost) : '', fuel_price_per_gal: t.fuel_price_per_gal != null ? String(t.fuel_price_per_gal) : '',
      odometer_start: t.odometer_start != null ? String(t.odometer_start) : '', odometer_end: t.odometer_end != null ? String(t.odometer_end) : '',
      drive_time_hrs: t.drive_time_hrs != null ? String(t.drive_time_hrs) : '', road_conditions: t.road_conditions ?? '', notes: t.notes ?? '',
    })
    setShowModal(true)
  }

  async function save() {
    if (!form.travel_date || !form.to_location.trim()) return
    setSaving(true)
    const n = (v: string) => v ? parseFloat(v) : undefined
    const payload = { travel_date: form.travel_date, to_location: form.to_location.trim(), from_location: form.from_location || undefined, miles: n(form.miles), fuel_gallons: n(form.fuel_gallons), fuel_cost: n(form.fuel_cost), fuel_price_per_gal: n(form.fuel_price_per_gal), odometer_start: n(form.odometer_start), odometer_end: n(form.odometer_end), drive_time_hrs: n(form.drive_time_hrs), road_conditions: form.road_conditions || undefined, notes: form.notes || undefined }
    if (editing) await api.updateTravelLog(editing.id, payload)
    else await api.createTravelLog(payload)
    setSaving(false); setShowModal(false); load()
  }

  async function remove(id: string) {
    if (!confirm('Delete this travel log?')) return
    await api.deleteTravelLog(id); load()
  }

  const years = [...new Set(logs.map((l) => new Date(l.travel_date).getFullYear()))].sort((a, b) => b - a)
  const filtered = logs.filter((l) => new Date(l.travel_date).getFullYear() === yearFilter)
  const totalMiles = filtered.reduce((s, l) => s + (l.miles ?? 0), 0)
  const totalFuelCost = filtered.reduce((s, l) => s + (l.fuel_cost ?? 0), 0)
  const totalGallons = filtered.reduce((s, l) => s + (l.fuel_gallons ?? 0), 0)

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">📍 Mileage & Travel Log</h1>
          <p className="text-sm text-gray-500 mt-0.5">{logs.length} trips logged</p>
        </div>
        <button onClick={openAdd} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">+ Log Trip</button>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Miles This Year', value: totalMiles.toLocaleString(undefined, { maximumFractionDigits: 0 }), unit: 'mi' },
          { label: 'Fuel Cost', value: `$${totalFuelCost.toFixed(0)}`, unit: '' },
          { label: 'Gallons', value: totalGallons.toFixed(1), unit: 'gal' },
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-xl border border-gray-200 p-4 text-center">
            <p className="text-xs text-gray-500 mb-1">{s.label}</p>
            <p className="text-xl font-bold text-gray-900">{s.value}<span className="text-sm font-normal text-gray-400 ml-1">{s.unit}</span></p>
          </div>
        ))}
      </div>

      {years.length > 1 && (
        <div className="flex gap-2">
          {years.map((y) => (
            <button key={y} onClick={() => setYearFilter(y)}
              className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${yearFilter === y ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{y}</button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg mb-1">No trips logged for {yearFilter}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => (
            <div key={t.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-gray-900">{t.from_location ? `${t.from_location} → ` : ''}{t.to_location}</p>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">{fmtDate(t.travel_date)}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1.5 text-xs text-gray-500">
                    {t.miles != null && <span className="font-medium text-gray-700">{t.miles.toLocaleString()} mi</span>}
                    {t.drive_time_hrs != null && <span>{t.drive_time_hrs}h drive</span>}
                    {t.fuel_gallons != null && <span>{t.fuel_gallons} gal</span>}
                    {t.fuel_cost != null && <span>${t.fuel_cost.toFixed(2)} fuel</span>}
                    {t.fuel_price_per_gal != null && <span>${t.fuel_price_per_gal.toFixed(3)}/gal</span>}
                    {t.odometer_start != null && t.odometer_end != null && <span>{t.odometer_start.toLocaleString()} → {t.odometer_end.toLocaleString()} mi</span>}
                  </div>
                  {t.road_conditions && <p className="text-xs text-gray-400 mt-1">Road: {t.road_conditions}</p>}
                  {t.notes && <p className="text-xs text-gray-400 italic">{t.notes}</p>}
                </div>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => openEdit(t)} className="text-xs font-medium text-gray-600 border border-gray-300 rounded-lg px-3 py-1 hover:bg-gray-50">Edit</button>
                  <button onClick={() => remove(t.id)} className="text-xs font-medium text-red-600 border border-red-300 rounded-lg px-3 py-1 hover:bg-red-50">Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <Modal title={editing ? 'Edit Trip' : 'Log Trip'} onClose={() => setShowModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowModal(false)}>Cancel</button><button className={btnPrimary} onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Trip'}</button></>}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date *"><input type="date" value={form.travel_date} onChange={(e) => setF('travel_date', e.target.value)} className={inputCls} /></Field>
            <div /> {/* spacer */}
            <Field label="From"><input value={form.from_location} onChange={(e) => setF('from_location', e.target.value)} className={inputCls} placeholder="City, State" /></Field>
            <Field label="To *"><input value={form.to_location} onChange={(e) => setF('to_location', e.target.value)} className={inputCls} placeholder="City, State" /></Field>
            <Field label="Miles"><input type="number" min="0" value={form.miles} onChange={(e) => setF('miles', e.target.value)} className={inputCls} /></Field>
            <Field label="Drive Time (hrs)"><input type="number" min="0" step="0.1" value={form.drive_time_hrs} onChange={(e) => setF('drive_time_hrs', e.target.value)} className={inputCls} /></Field>
            <Field label="Fuel (gal)"><input type="number" min="0" step="0.001" value={form.fuel_gallons} onChange={(e) => setF('fuel_gallons', e.target.value)} className={inputCls} /></Field>
            <Field label="Fuel Cost ($)"><input type="number" min="0" step="0.01" value={form.fuel_cost} onChange={(e) => setF('fuel_cost', e.target.value)} className={inputCls} /></Field>
            <Field label="Price / Gal ($)"><input type="number" min="0" step="0.001" value={form.fuel_price_per_gal} onChange={(e) => setF('fuel_price_per_gal', e.target.value)} className={inputCls} /></Field>
            <Field label="Road Conditions">
              <select value={form.road_conditions} onChange={(e) => setF('road_conditions', e.target.value)} className={inputCls}>
                <option value="">— Select —</option>
                {['Great', 'Good', 'Fair', 'Poor', 'Construction', 'Mountain', 'Mixed'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Notes"><textarea value={form.notes} onChange={(e) => setF('notes', e.target.value)} rows={2} className={inputCls + ' resize-none'} /></Field>
        </Modal>
      )}
    </div>
  )
}
