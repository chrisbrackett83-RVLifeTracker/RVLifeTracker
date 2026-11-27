import { useEffect, useState } from 'react'
import * as api from '../api'
import type { RVAppliance } from '../types'
import Modal, { Field, inputCls, btnPrimary, btnSecondary } from '../components/Modal'

const RV_TYPES = ['Fifth Wheel', 'Fifth Wheel Toy Hauler', 'Travel Trailer', 'Travel Trailer Toy Hauler', 'Class A', 'Class B', 'Class C', 'Pop-up', 'Teardrop', 'Other']
const FUEL_TYPES = ['Diesel', 'Gasoline', 'Propane', 'Electric', 'N/A']
const HITCH_TYPES = ['Fifth Wheel', 'Gooseneck', 'Weight Distribution', 'Ball Hitch', 'N/A']

// Convert decimal feet → { ft, inches } strings for display
function decimalToFtIn(val: string): { ft: string; inches: string } {
  const n = parseFloat(val)
  if (isNaN(n)) return { ft: '', inches: '' }
  const ft = Math.floor(n)
  const inches = Math.round((n - ft) * 12)
  return { ft: String(ft), inches: inches > 0 ? String(inches) : '' }
}

// Convert ft + inches strings → decimal feet for storage
function ftInToDecimal(ft: string, inches: string): string {
  const f = parseFloat(ft) || 0
  const i = parseFloat(inches) || 0
  if (!f && !i) return ''
  return String(Math.round((f + i / 12) * 1000) / 1000)
}

export default function RVProfile() {
  const [appliances, setAppliances] = useState<RVAppliance[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [showAppliance, setShowAppliance] = useState(false)
  const [editAppliance, setEditAppliance] = useState<RVAppliance | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [lengthFt, setLengthFt] = useState('')
  const [lengthIn, setLengthIn] = useState('')
  const [heightFt, setHeightFt] = useState('')
  const [heightIn, setHeightIn] = useState('')
  const [appForm, setAppForm] = useState({ name: '', make: '', model: '', serial_num: '', installed: '', notes: '' })

  async function load() {
    const { profile: p, appliances: a } = await api.fetchRVProfile()
    setAppliances(a)
    if (p) {
      const entries = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v != null ? String(v) : '']))
      setForm(entries)
      const { ft, inches } = decimalToFtIn(p.length_ft != null ? String(p.length_ft) : '')
      setLengthFt(ft)
      setLengthIn(inches)
      const { ft: hft, inches: hin } = decimalToFtIn(p.height_ft != null ? String(p.height_ft) : '')
      setHeightFt(hft)
      setHeightIn(hin)
    }
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  function setF(k: string, v: string) { setForm((f) => ({ ...f, [k]: v })) }

  async function saveProfile() {
    setSaving(true); setSaveMsg('')
    try {
      const payload: Record<string, string | number | null> = {}
      const numFields = ['year', 'gvwr_lbs', 'slide_count', 'axle_count']
      for (const [k, v] of Object.entries(form)) {
        if (k === 'length_ft') continue
        if (!v.trim()) { payload[k] = null; continue }
        payload[k] = numFields.includes(k) ? parseFloat(v) : v.trim()
      }
      const decLen = ftInToDecimal(lengthFt, lengthIn)
      payload.length_ft = decLen ? parseFloat(decLen) : null
      const decHeight = ftInToDecimal(heightFt, heightIn)
      payload.height_ft = decHeight ? parseFloat(decHeight) : null
      await api.saveRVProfile(payload)
      setSaveMsg('✓ Saved')
      setTimeout(() => setSaveMsg(''), 3000)
      load()
    } catch (e) {
      setSaveMsg('Error saving — please try again')
    } finally {
      setSaving(false)
    }
  }

  async function saveAppliance() {
    if (!appForm.name.trim()) return
    if (editAppliance) {
      await api.updateAppliance(editAppliance.id, { ...appForm, name: appForm.name.trim() })
    } else {
      await api.createAppliance({ ...appForm, name: appForm.name.trim() })
    }
    setShowAppliance(false); setEditAppliance(null)
    setAppForm({ name: '', make: '', model: '', serial_num: '', installed: '', notes: '' })
    load()
  }

  async function removeAppliance(id: string) {
    if (!confirm('Remove this appliance?')) return
    await api.deleteAppliance(id); load()
  }

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-gray-900">🚐 RV Profile</h1>

      {/* Profile form */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="font-semibold text-gray-800 mb-5">RV Details</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { k: 'nickname', l: 'Nickname / Name' },
            { k: 'manufacturer', l: 'Manufacturer' },
            { k: 'make', l: 'Make' },
            { k: 'model', l: 'Model' }, { k: 'year', l: 'Year', t: 'number' },
            { k: 'vin', l: 'VIN' },
          ].map(({ k, l, t }) => (
            <div key={k}>
              <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">{l}</label>
              <input type={t ?? 'text'} value={form[k] ?? ''} onChange={(e) => setF(k, e.target.value)}
                className={inputCls} placeholder={
                  k === 'manufacturer' ? 'e.g. Winnebago, Forest River, Thor'
                  : k === 'make' ? 'e.g. Rockwood, Montana, Jay Flight'
                  : l
                } />
            </div>
          ))}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">RV Type</label>
            <select value={form.rv_type ?? ''} onChange={(e) => setF('rv_type', e.target.value)} className={inputCls}>
              <option value="">— Select —</option>
              {RV_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">Length</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input type="number" min="0" value={lengthFt} onChange={(e) => setLengthFt(e.target.value)}
                  className={inputCls + ' pr-7'} placeholder="43" />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none">ft</span>
              </div>
              <div className="relative w-24">
                <input type="number" min="0" max="11" value={lengthIn} onChange={(e) => setLengthIn(e.target.value)}
                  className={inputCls + ' pr-7'} placeholder="9" />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none">in</span>
              </div>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">Max Height</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input type="number" min="0" value={heightFt} onChange={(e) => setHeightFt(e.target.value)}
                  className={inputCls + ' pr-7'} placeholder="13" />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none">ft</span>
              </div>
              <div className="relative w-24">
                <input type="number" min="0" max="11" value={heightIn} onChange={(e) => setHeightIn(e.target.value)}
                  className={inputCls + ' pr-7'} placeholder="6" />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none">in</span>
              </div>
            </div>
          </div>
          {[
            { k: 'gvwr_lbs', l: 'GVWR (lbs)', t: 'number', min: '0' },
            { k: 'slide_count', l: 'Slide Count', t: 'number', min: '0' },
            { k: 'axle_count', l: 'Axles', t: 'number', min: '0' },
            { k: 'tire_size', l: 'Tire Size', t: 'text', min: undefined },
          ].map(({ k, l, t, min }) => (
            <div key={k}>
              <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">{l}</label>
              <input type={t} min={min} value={form[k] ?? ''} onChange={(e) => setF(k, e.target.value)}
                className={inputCls} placeholder={l} />
            </div>
          ))}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">Fuel Type</label>
            <select value={form.fuel_type ?? ''} onChange={(e) => setF('fuel_type', e.target.value)} className={inputCls}>
              <option value="">— Select —</option>
              {FUEL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">Hitch Type</label>
            <select value={form.hitch_type ?? ''} onChange={(e) => setF('hitch_type', e.target.value)} className={inputCls}>
              <option value="">— Select —</option>
              {HITCH_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        </div>

        <h3 className="font-semibold text-gray-700 mt-6 mb-4">Insurance</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[{ k: 'insurance_co', l: 'Insurance Company' }, { k: 'policy_number', l: 'Policy Number' }, { k: 'policy_expiry', l: 'Expiry Date', t: 'date' }].map(({ k, l, t }) => (
            <div key={k}>
              <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">{l}</label>
              <input type={t ?? 'text'} value={form[k] ?? ''} onChange={(e) => setF(k, e.target.value)} className={inputCls} />
            </div>
          ))}
        </div>

        <div className="mt-4">
          <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">Notes</label>
          <textarea value={form.notes ?? ''} onChange={(e) => setF('notes', e.target.value)} rows={2}
            className={inputCls + ' resize-none'} />
        </div>

        <div className="mt-5 flex items-center justify-end gap-3">
          {saveMsg && (
            <span className={`text-sm font-medium ${saveMsg.startsWith('✓') ? 'text-green-600' : 'text-red-600'}`}>{saveMsg}</span>
          )}
          <button type="button" onClick={saveProfile} disabled={saving} className={btnPrimary}>
            {saving ? 'Saving…' : 'Save RV Profile'}
          </button>
        </div>
      </div>

      {/* Appliances */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-gray-800">Appliances & Equipment</h2>
          <button type="button" onClick={() => { setEditAppliance(null); setAppForm({ name: '', make: '', model: '', serial_num: '', installed: '', notes: '' }); setShowAppliance(true) }}
            className="text-sm font-medium text-brand-600 hover:text-brand-700">+ Add</button>
        </div>
        {appliances.length === 0 ? (
          <p className="text-sm text-gray-400">No appliances added yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {appliances.map((a) => (
              <div key={a.id} className="border border-gray-200 rounded-lg p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-gray-900 text-sm">{a.name}</p>
                  <div className="flex gap-1.5 shrink-0">
                    <button type="button" onClick={() => { setEditAppliance(a); setAppForm({ name: a.name, make: a.make ?? '', model: a.model ?? '', serial_num: a.serial_num ?? '', installed: a.installed ?? '', notes: a.notes ?? '' }); setShowAppliance(true) }}
                      className="text-xs text-brand-600 hover:text-brand-700">Edit</button>
                    <button type="button" onClick={() => removeAppliance(a.id)}
                      className="text-xs text-red-500 hover:text-red-700">Del</button>
                  </div>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">{[a.make, a.model].filter(Boolean).join(' ')}{a.serial_num ? ` · S/N: ${a.serial_num}` : ''}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {showAppliance && (
        <Modal title={editAppliance ? 'Edit Appliance' : 'Add Appliance'} onClose={() => setShowAppliance(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowAppliance(false)}>Cancel</button><button className={btnPrimary} onClick={saveAppliance}>Save</button></>}>
          {(['name', 'make', 'model', 'serial_num', 'installed', 'notes'] as const).map((k) => (
            <Field key={k} label={k === 'serial_num' ? 'Serial Number' : k === 'installed' ? 'Install Date' : k.charAt(0).toUpperCase() + k.slice(1)}>
              <input value={appForm[k]} onChange={(e) => setAppForm((f) => ({ ...f, [k]: e.target.value }))}
                type={k === 'installed' ? 'date' : 'text'} className={inputCls} placeholder={k === 'name' ? 'e.g. Refrigerator, AC unit…' : ''} />
            </Field>
          ))}
        </Modal>
      )}
    </div>
  )
}
