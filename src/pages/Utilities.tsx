import { useEffect, useState } from 'react'
import * as api from '../api'
import type { UtilityLog, UtilityType } from '../types'
import { UTILITY_LABELS, UTILITY_UNITS } from '../types'
import Modal, { Field, inputCls, btnPrimary, btnSecondary } from '../components/Modal'

const TODAY = new Date().toISOString().slice(0, 10)
const TYPES: UtilityType[] = ['propane', 'electric', 'water', 'diesel', 'sewer', 'internet', 'tv_streaming', 'other']
const ICONS: Record<UtilityType, string> = { propane: '🔥', electric: '⚡', water: '💧', diesel: '⛽', gasoline: '⛽', sewer: '🪣', internet: '📶', tv_streaming: '📺', other: '📦' }

const DEFAULT_FORM = { log_date: TODAY, util_type: 'propane' as UtilityType, amount: '', unit: '', cost: '', location: '', notes: '' }

function fmtDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function Utilities() {
  const [logs, setLogs] = useState<UtilityLog[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<UtilityLog | null>(null)
  const [form, setForm] = useState(DEFAULT_FORM)
  const [saving, setSaving] = useState(false)
  const [typeFilter, setTypeFilter] = useState<UtilityType | 'all'>('all')

  async function load() { setLogs(await api.fetchUtilityLogs()); setLoading(false) }
  useEffect(() => { load() }, [])

  function setF(k: string, v: string) {
    setForm((f) => {
      const next = { ...f, [k]: v }
      if (k === 'util_type') next.unit = UTILITY_UNITS[v as UtilityType] ?? ''
      return next
    })
  }

  function openAdd() { setEditing(null); setForm({ ...DEFAULT_FORM, unit: UTILITY_UNITS['propane'] }); setShowModal(true) }
  function openEdit(u: UtilityLog) {
    setEditing(u)
    setForm({ log_date: u.log_date, util_type: u.util_type, amount: String(u.amount), unit: u.unit ?? '', cost: u.cost != null ? String(u.cost) : '', location: u.location ?? '', notes: u.notes ?? '' })
    setShowModal(true)
  }

  async function save() {
    if (!form.amount || !form.util_type) return
    setSaving(true)
    const payload = { log_date: form.log_date, util_type: form.util_type, amount: parseFloat(form.amount), unit: form.unit || undefined, cost: form.cost ? parseFloat(form.cost) : undefined, location: form.location || undefined, notes: form.notes || undefined }
    if (editing) await api.updateUtilityLog(editing.id, payload)
    else await api.createUtilityLog(payload)
    setSaving(false); setShowModal(false); load()
  }

  async function remove(id: string) {
    if (!confirm('Delete this log?')) return
    await api.deleteUtilityLog(id); load()
  }

  const filtered = typeFilter === 'all' ? logs : logs.filter((l) => l.util_type === typeFilter)

  // Stats per type (this month)
  const thisMonth = TODAY.slice(0, 7)
  const monthlyStats = TYPES.map((t) => {
    const entries = logs.filter((l) => l.util_type === t && l.log_date.startsWith(thisMonth))
    const totalAmt = entries.reduce((s, e) => s + e.amount, 0)
    const totalCost = entries.reduce((s, e) => s + (e.cost ?? 0), 0)
    return { type: t, entries: entries.length, totalAmt, totalCost }
  }).filter((s) => s.entries > 0)

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">⚡ Utilities Tracker</h1>
          <p className="text-sm text-gray-500 mt-0.5">Track propane, electric, water, fuel, internet, streaming and more</p>
        </div>
        <button onClick={openAdd} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">+ Log Usage</button>
      </div>

      {/* Monthly summary cards */}
      {monthlyStats.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-3">This Month</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {monthlyStats.map((s) => (
              <div key={s.type} className="bg-white rounded-xl border border-gray-200 p-3 text-center">
                <p className="text-2xl mb-1">{ICONS[s.type]}</p>
                <p className="text-xs font-medium text-gray-600">{UTILITY_LABELS[s.type]}</p>
                <p className="text-sm font-bold text-gray-900 mt-1">{s.totalAmt.toFixed(1)} {UTILITY_UNITS[s.type]}</p>
                {s.totalCost > 0 && <p className="text-xs text-gray-500">${s.totalCost.toFixed(2)}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex gap-2 flex-wrap">
        {(['all', ...TYPES] as const).map((t) => (
          <button key={t} onClick={() => setTypeFilter(t)}
            className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${typeFilter === t ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            {t === 'all' ? 'All' : `${ICONS[t]} ${UTILITY_LABELS[t]}`}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg mb-1">No entries yet</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((u) => (
            <div key={u.id} className="bg-white rounded-xl border border-gray-200 px-4 py-3 shadow-sm">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="text-xl shrink-0">{ICONS[u.util_type]}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-gray-900 text-sm">{UTILITY_LABELS[u.util_type]}</span>
                      <span className="font-bold text-gray-900">{u.amount} {u.unit}</span>
                      {u.cost != null && <span className="text-sm text-gray-600">${u.cost.toFixed(2)}</span>}
                    </div>
                    <p className="text-xs text-gray-500">{fmtDate(u.log_date)}{u.location ? ` · ${u.location}` : ''}</p>
                    {u.notes && <p className="text-xs text-gray-400 italic">{u.notes}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {u.cost != null && u.cost > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">✓ In Expenses</span>
                  )}
                  <button onClick={() => openEdit(u)} className="text-xs font-medium text-gray-600 border border-gray-300 rounded-lg px-3 py-1 hover:bg-gray-50">Edit</button>
                  <button onClick={() => remove(u.id)} className="text-xs font-medium text-red-600 border border-red-300 rounded-lg px-3 py-1 hover:bg-red-50">Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <Modal title={editing ? 'Edit Utility Log' : 'Log Utility Usage'} onClose={() => setShowModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowModal(false)}>Cancel</button><button className={btnPrimary} onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></>}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date *"><input type="date" value={form.log_date} onChange={(e) => setF('log_date', e.target.value)} className={inputCls} /></Field>
            <Field label="Type *">
              <select value={form.util_type} onChange={(e) => setF('util_type', e.target.value)} className={inputCls}>
                {TYPES.map((t) => <option key={t} value={t}>{UTILITY_LABELS[t]}</option>)}
              </select>
            </Field>
            <Field label="Amount *"><input type="number" min="0" step="any" value={form.amount} onChange={(e) => setF('amount', e.target.value)} className={inputCls} /></Field>
            <Field label="Unit"><input value={form.unit} onChange={(e) => setF('unit', e.target.value)} className={inputCls} placeholder={UTILITY_UNITS[form.util_type]} /></Field>
            <Field label="Cost ($)"><input type="number" min="0" step="0.01" value={form.cost} onChange={(e) => setF('cost', e.target.value)} className={inputCls} /></Field>
            <Field label="Location"><input value={form.location} onChange={(e) => setF('location', e.target.value)} className={inputCls} placeholder="City or campground" /></Field>
          </div>
          <Field label="Notes"><textarea value={form.notes} onChange={(e) => setF('notes', e.target.value)} rows={2} className={inputCls + ' resize-none'} /></Field>
        </Modal>
      )}
    </div>
  )
}
