import { useEffect, useState } from 'react'
import * as api from '../api'
import type { CampgroundLog } from '../types'
import Modal, { Field, inputCls, btnPrimary, btnSecondary } from '../components/Modal'

const TODAY = new Date().toISOString().slice(0, 10)
const SITE_TYPES = ['Full Hookup', 'Partial Hookup', 'Electric Only', 'Dry Camping', 'Boondocking', 'Other']
const HOOKUP_OPTIONS = ['Water', 'Electric 30A', 'Electric 50A', 'Sewer', 'Cable', 'WiFi']

function Stars({ rating, max = 5 }: { rating: number | null; max?: number }) {
  if (rating == null) return <span className="text-gray-300 text-xs">—</span>
  return <span className="text-amber-400 text-sm">{'★'.repeat(rating)}{'☆'.repeat(max - rating)}</span>
}

function fmtDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function nights(arrived: string, departed: string | null) {
  if (!departed) return null
  const diff = Math.round((new Date(departed + 'T12:00:00').getTime() - new Date(arrived + 'T12:00:00').getTime()) / 86400000)
  return diff > 0 ? diff : null
}

type CampForm = { name: string; city: string; state: string; site_number: string; site_type: string; hookups: string[]; arrived_date: string; departed_date: string; nightly_rate: string; total_cost: string; overall_rating: string; wifi_rating: string; amenities: string; notes: string }

const DEFAULT_FORM: CampForm = { name: '', city: '', state: '', site_number: '', site_type: '', hookups: [], arrived_date: TODAY, departed_date: '', nightly_rate: '', total_cost: '', overall_rating: '', wifi_rating: '', amenities: '', notes: '' }

export default function Campgrounds() {
  const [camps, setCamps] = useState<CampgroundLog[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<CampgroundLog | null>(null)
  const [form, setForm] = useState<CampForm>(DEFAULT_FORM)
  const [saving, setSaving] = useState(false)

  async function load() {
    setCamps(await api.fetchCampgrounds())
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  function setF(k: keyof CampForm, v: string | string[]) { setForm((f) => ({ ...f, [k]: v })) }

  function openAdd() { setEditing(null); setForm(DEFAULT_FORM); setShowModal(true) }
  function openEdit(c: CampgroundLog) {
    setEditing(c)
    setForm({
      name: c.name, city: c.city ?? '', state: c.state ?? '', site_number: c.site_number ?? '',
      site_type: c.site_type ?? '', hookups: c.hookups ? c.hookups.split(',') : [],
      arrived_date: c.arrived_date, departed_date: c.departed_date ?? '',
      nightly_rate: c.nightly_rate != null ? String(c.nightly_rate) : '',
      total_cost: c.total_cost != null ? String(c.total_cost) : '',
      overall_rating: c.overall_rating != null ? String(c.overall_rating) : '',
      wifi_rating: c.wifi_rating != null ? String(c.wifi_rating) : '',
      amenities: c.amenities ?? '', notes: c.notes ?? '',
    })
    setShowModal(true)
  }

  async function save() {
    if (!form.name.trim() || !form.arrived_date) return
    setSaving(true)
    const payload = {
      name: form.name.trim(), city: form.city || undefined, state: form.state || undefined,
      site_number: form.site_number || undefined, site_type: form.site_type || undefined,
      hookups: form.hookups.join(',') || undefined,
      arrived_date: form.arrived_date, departed_date: form.departed_date || undefined,
      nightly_rate: form.nightly_rate ? parseFloat(form.nightly_rate) : undefined,
      total_cost: form.total_cost ? parseFloat(form.total_cost) : undefined,
      overall_rating: form.overall_rating ? parseInt(form.overall_rating) : undefined,
      wifi_rating: form.wifi_rating ? parseInt(form.wifi_rating) : undefined,
      amenities: form.amenities || undefined, notes: form.notes || undefined,
    }
    if (editing) { await api.updateCampground(editing.id, payload) }
    else { await api.createCampground(payload) }
    setSaving(false); setShowModal(false); load()
  }

  async function remove(id: string) {
    if (!confirm('Delete this campground entry?')) return
    await api.deleteCampground(id); load()
  }

  const totalNights = camps.reduce((s, c) => s + (nights(c.arrived_date, c.departed_date) ?? 0), 0)
  const totalSpent = camps.reduce((s, c) => s + (c.total_cost ?? 0), 0)
  const current = camps.find((c) => !c.departed_date)

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">🏕️ Campground Log</h1>
          <p className="text-sm text-gray-500 mt-0.5">{camps.length} stays · {totalNights} nights · ${totalSpent.toFixed(2)} total</p>
        </div>
        <button onClick={openAdd} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">+ Log Stay</button>
      </div>

      {current && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-blue-600 mb-1">📍 Currently Here</p>
          <p className="font-semibold text-gray-900">{current.name}</p>
          <p className="text-sm text-gray-600">{[current.city, current.state].filter(Boolean).join(', ')} · Arrived {fmtDate(current.arrived_date)}</p>
        </div>
      )}

      {camps.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg mb-1">No stays logged yet</p>
          <p className="text-sm">Log your first campground stay above.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {camps.map((c) => {
            const n = nights(c.arrived_date, c.departed_date)
            return (
              <div key={c.id} className={`bg-white rounded-xl border p-4 shadow-sm ${!c.departed_date ? 'border-blue-300' : 'border-gray-200'}`}>
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-gray-900">{c.name}</p>
                      {!c.departed_date && <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">Here now</span>}
                      {c.site_type && <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{c.site_type}</span>}
                    </div>
                    <p className="text-sm text-gray-600 mt-0.5">{[c.city, c.state].filter(Boolean).join(', ')}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1.5 text-xs text-gray-500">
                      <span>{fmtDate(c.arrived_date)}{c.departed_date ? ` → ${fmtDate(c.departed_date)}` : ' → present'}</span>
                      {n != null && <span>{n} night{n !== 1 ? 's' : ''}</span>}
                      {c.nightly_rate != null && <span>${c.nightly_rate.toFixed(2)}/night</span>}
                      {c.total_cost != null && <span className="font-medium text-gray-700">${c.total_cost.toFixed(2)} total</span>}
                    </div>
                    <div className="flex gap-4 mt-1.5 text-xs">
                      <span>Overall: <Stars rating={c.overall_rating} /></span>
                      <span>WiFi: <Stars rating={c.wifi_rating} /></span>
                    </div>
                    {c.notes && <p className="text-xs text-gray-400 mt-1 italic">{c.notes}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {(c.total_cost != null || c.nightly_rate != null) && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">✓ In Expenses</span>
                    )}
                    <button onClick={() => openEdit(c)} className="text-xs font-medium text-gray-600 border border-gray-300 rounded-lg px-3 py-1 hover:bg-gray-50">Edit</button>
                    <button onClick={() => remove(c.id)} className="text-xs font-medium text-red-600 border border-red-300 rounded-lg px-3 py-1 hover:bg-red-50">Delete</button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {showModal && (
        <Modal title={editing ? 'Edit Stay' : 'Log Campground Stay'} onClose={() => setShowModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowModal(false)}>Cancel</button><button className={btnPrimary} onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Stay'}</button></>}>
          <Field label="Campground Name *">
            <input value={form.name} onChange={(e) => setF('name', e.target.value)} className={inputCls} placeholder="e.g. Jellystone Park" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="City"><input value={form.city} onChange={(e) => setF('city', e.target.value)} className={inputCls} /></Field>
            <Field label="State"><input value={form.state} onChange={(e) => setF('state', e.target.value)} className={inputCls} placeholder="TX" /></Field>
            <Field label="Arrived *"><input type="date" value={form.arrived_date} onChange={(e) => setF('arrived_date', e.target.value)} className={inputCls} /></Field>
            <Field label="Departed"><input type="date" value={form.departed_date} onChange={(e) => setF('departed_date', e.target.value)} className={inputCls} /></Field>
            <Field label="Site #"><input value={form.site_number} onChange={(e) => setF('site_number', e.target.value)} className={inputCls} /></Field>
            <Field label="Site Type">
              <select value={form.site_type} onChange={(e) => setF('site_type', e.target.value)} className={inputCls}>
                <option value="">— Select —</option>
                {SITE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Nightly Rate ($)"><input type="number" min="0" step="0.01" value={form.nightly_rate} onChange={(e) => setF('nightly_rate', e.target.value)} className={inputCls} /></Field>
            <Field label="Total Cost ($)"><input type="number" min="0" step="0.01" value={form.total_cost} onChange={(e) => setF('total_cost', e.target.value)} className={inputCls} /></Field>
            <Field label="Overall Rating (1–5)"><input type="number" min="1" max="5" value={form.overall_rating} onChange={(e) => setF('overall_rating', e.target.value)} className={inputCls} /></Field>
            <Field label="WiFi Rating (1–5)"><input type="number" min="1" max="5" value={form.wifi_rating} onChange={(e) => setF('wifi_rating', e.target.value)} className={inputCls} /></Field>
          </div>
          <Field label="Hookups">
            <div className="flex flex-wrap gap-2 mt-1">
              {HOOKUP_OPTIONS.map((h) => (
                <label key={h} className="flex items-center gap-1.5 text-sm cursor-pointer">
                  <input type="checkbox" checked={form.hookups.includes(h)} onChange={(e) => setF('hookups', e.target.checked ? [...form.hookups, h] : form.hookups.filter((x) => x !== h))} className="rounded" />
                  {h}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Notes"><textarea value={form.notes} onChange={(e) => setF('notes', e.target.value)} rows={2} className={inputCls + ' resize-none'} /></Field>
        </Modal>
      )}
    </div>
  )
}
