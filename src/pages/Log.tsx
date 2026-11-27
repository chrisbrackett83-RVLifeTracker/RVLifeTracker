import { useEffect, useState } from 'react'
import * as api from '../api'
import type { MaintenanceCompletion, CompletionPart, PartsCatalogItem } from '../types'
import { CATEGORY_LABELS, unitCost } from '../types'
import AddToExpensePrompt from '../components/AddToExpensePrompt'
import { computeCompletionCost, computeCompletionExpenseAmount, createExpenseFromCompletion } from '../utils/completionExpense'

function fmtDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function PartsList({ parts, laborCost }: { parts: CompletionPart[]; laborCost?: number | null }) {
  if (!parts.length && !laborCost) return null
  return (
    <div className="mt-2 border-t border-gray-100 pt-2">
      {parts.length > 0 && (
        <>
          <p className="text-xs font-medium text-gray-500 mb-1.5">Parts Used</p>
          <div className="space-y-1">
            {parts.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-xs text-gray-600">
                <span>{p.part_name}{p.part_number ? ` (#${p.part_number})` : ''} × {p.quantity}{p.supplier ? ` — ${p.supplier}` : ''}</span>
                {p.unit_cost != null && <span className="font-medium">${(p.unit_cost * p.quantity).toFixed(2)}</span>}
              </div>
            ))}
          </div>
        </>
      )}
      {laborCost != null && laborCost > 0 && (
        <div className="flex items-center justify-between text-xs text-gray-600 mt-1">
          <span className="font-medium text-gray-500">Labor</span>
          <span className="font-medium">${laborCost.toFixed(2)}</span>
        </div>
      )}
    </div>
  )
}

const CUSTOM_KEY = '__custom__'

interface LogPartRow {
  catalog_part_id: string
  part_name: string
  part_number: string
  quantity: string
  unit_cost: string
  supplier: string
}

interface LogFormData {
  title: string
  category: string
  completed_date: string
  notes: string
  total_cost: string
  labor_cost: string
  parts: LogPartRow[]
}

const EMPTY_PART: LogPartRow = { catalog_part_id: '', part_name: '', part_number: '', quantity: '1', unit_cost: '', supplier: '' }

const DEFAULT: LogFormData = {
  title: '', category: 'other', completed_date: new Date().toISOString().slice(0, 10),
  notes: '', total_cost: '', labor_cost: '', parts: [],
}

function LogModal({
  initial, catalogParts, onClose, onSave,
}: {
  initial?: Partial<LogFormData>
  catalogParts: PartsCatalogItem[]
  onClose: () => void
  onSave: (f: LogFormData) => Promise<void>
}) {
  const [form, setForm] = useState<LogFormData>({ ...DEFAULT, ...initial })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  function addPart() {
    setForm((f) => ({ ...f, parts: [...f.parts, { ...EMPTY_PART }] }))
  }
  function removePart(i: number) {
    setForm((f) => ({ ...f, parts: f.parts.filter((_, idx) => idx !== i) }))
  }
  function setPart(i: number, k: keyof LogPartRow, v: string) {
    setForm((f) => ({
      ...f,
      parts: f.parts.map((p, idx) => {
        if (idx !== i) return p
        const updated = { ...p, [k]: v }
        if (k === 'catalog_part_id') {
          if (v && v !== CUSTOM_KEY) {
            const cp = catalogParts.find((c) => c.id === v)
            if (cp) {
              updated.part_name = cp.name
              updated.part_number = cp.part_number ?? ''
              updated.supplier = cp.supplier ?? ''
              const uc = unitCost(cp)
              updated.unit_cost = uc != null ? String(uc.toFixed(4)) : (cp.last_purchase_price ? String(cp.last_purchase_price) : '')
            }
          } else if (v === CUSTOM_KEY) {
            updated.part_name = ''; updated.part_number = ''; updated.supplier = ''; updated.unit_cost = ''
          }
        }
        return updated
      }),
    }))
  }

  async function submit() {
    if (!form.title.trim()) { setErr('Title required'); return }
    setSaving(true); setErr('')
    try { await onSave(form) } catch (e) { setErr(e instanceof Error ? e.message : 'Error') }
    setSaving(false)
  }

  const categories = Object.entries(CATEGORY_LABELS)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">{initial?.title ? 'Edit Log Entry' : 'Log Maintenance Activity'}</h2>
        </div>
        <div className="p-5 space-y-4">
          {/* Running cost summary */}
          {(() => {
            const partsTotal = form.parts.reduce((s, p) => s + (parseFloat(p.unit_cost) || 0) * (parseFloat(p.quantity) || 1), 0)
            const labor = parseFloat(form.labor_cost) || 0
            const grand = partsTotal + labor
            if (grand <= 0) return null
            return (
              <div className="flex items-center justify-between bg-brand-50 rounded-lg px-3 py-2 text-sm">
                <div className="text-brand-700 space-x-3">
                  {partsTotal > 0 && <span>Parts: <strong>${partsTotal.toFixed(2)}</strong></span>}
                  {labor > 0 && <span>Labor: <strong>${labor.toFixed(2)}</strong></span>}
                </div>
                <span className="font-bold text-brand-800">Total: ${grand.toFixed(2)}</span>
              </div>
            )
          })()}
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Activity Title *</label>
              <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                placeholder="e.g. Roof sealant reapplied" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
              <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white">
                {categories.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
              <input type="date" value={form.completed_date}
                onChange={(e) => setForm((f) => ({ ...f, completed_date: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Labor Cost ($)</label>
              <input type="number" min="0" step="0.01" value={form.labor_cost}
                onChange={(e) => setForm((f) => ({ ...f, labor_cost: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                placeholder="0.00" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Total Override ($)
                <span className="ml-1 text-xs font-normal text-gray-400">(optional)</span>
              </label>
              <input type="number" min="0" step="0.01" value={form.total_cost}
                onChange={(e) => setForm((f) => ({ ...f, total_cost: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                placeholder="0.00" />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
              <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 resize-none"
                placeholder="What was done, any observations…" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-gray-700">Parts Used</span>
              <button type="button" onClick={addPart} className="text-xs text-brand-600 hover:text-brand-700 font-medium">+ Add Part</button>
            </div>
            {form.parts.length === 0 && (
              <p className="text-xs text-gray-400 italic">No parts added yet.</p>
            )}
            <div className="space-y-2">
              {form.parts.map((p, i) => {
                const linked = p.catalog_part_id && p.catalog_part_id !== CUSTOM_KEY
                  ? catalogParts.find((c) => c.id === p.catalog_part_id)
                  : null
                const isCustom = p.catalog_part_id === CUSTOM_KEY
                return (
                  <div key={i} className="bg-gray-50 rounded-lg p-3 space-y-2">
                    {/* Catalog selector */}
                    <select value={p.catalog_part_id} onChange={(e) => setPart(i, 'catalog_part_id', e.target.value)}
                      className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white">
                      <option value="">— Select from Parts Catalog —</option>
                      {catalogParts.map((cp) => (
                        <option key={cp.id} value={cp.id}>{cp.name}{cp.part_number ? ` · #${cp.part_number}` : ''}{cp.supplier ? ` · ${cp.supplier}` : ''}</option>
                      ))}
                      <option disabled>──────────</option>
                      <option value={CUSTOM_KEY}>✏️ Enter manually (not in catalog)</option>
                    </select>

                    {/* Linked catalog badge */}
                    {linked && (
                      <div className="flex items-center gap-2 bg-brand-50 rounded-md px-2 py-1.5 text-xs text-brand-700">
                        <span className="font-medium">🔗 {linked.name}</span>
                        {linked.part_number && <span className="text-brand-500">#{linked.part_number}</span>}
                        {linked.supplier && <span className="text-brand-500">· {linked.supplier}</span>}
                        {linked.purchase_unit && linked.purchase_unit !== 'each' && unitCost(linked) != null && (
                          <span className="ml-auto text-brand-600">${unitCost(linked)!.toFixed(4)}/{linked.purchase_unit}</span>
                        )}
                      </div>
                    )}

                    {/* Custom part name */}
                    {isCustom && (
                      <input value={p.part_name} onChange={(e) => setPart(i, 'part_name', e.target.value)}
                        placeholder="Part name *"
                        className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                    )}

                    {/* Qty + cost row */}
                    {(linked || isCustom) && (
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 flex-1">
                          <input type="number" min="0.001" step="any" value={p.quantity}
                            onChange={(e) => setPart(i, 'quantity', e.target.value)}
                            placeholder="Qty"
                            className="w-20 border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                          {linked?.purchase_unit && linked.purchase_unit !== 'each' && (
                            <span className="text-xs text-gray-500 shrink-0">{linked.purchase_unit}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 flex-1">
                          <span className="text-xs text-gray-500 shrink-0">$</span>
                          <input type="number" min="0" step="0.0001" value={p.unit_cost}
                            onChange={(e) => setPart(i, 'unit_cost', e.target.value)}
                            placeholder="Cost per unit"
                            className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                          {linked?.purchase_unit && linked.purchase_unit !== 'each' && (
                            <span className="text-xs text-gray-500 shrink-0">/{linked.purchase_unit}</span>
                          )}
                        </div>
                        {p.quantity && p.unit_cost && (
                          <span className="text-xs font-medium text-brand-700 shrink-0">
                            = ${(parseFloat(p.quantity) * parseFloat(p.unit_cost)).toFixed(2)}
                          </span>
                        )}
                        <button type="button" onClick={() => removePart(i)}
                          className="text-xs text-red-600 hover:text-red-700 font-medium px-2 py-1.5 border border-red-300 rounded-md hover:bg-red-50 shrink-0">
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
        <div className="p-5 border-t border-gray-100 flex justify-end gap-3">
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Cancel</button>
          <button type="button" onClick={submit} disabled={saving}
            className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60">
            {saving ? 'Saving…' : 'Save Entry'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Log() {
  const [completions, setCompletions] = useState<MaintenanceCompletion[]>([])
  const [catalogParts, setCatalogParts] = useState<PartsCatalogItem[]>([])
  const [linkedCompletionIds, setLinkedCompletionIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<MaintenanceCompletion | null>(null)
  const [expensePrompt, setExpensePrompt] = useState<MaintenanceCompletion | null>(null)

  async function load() {
    try {
      const [c, p, expenses] = await Promise.all([
        api.fetchCompletions({ limit: 200 }),
        api.fetchParts(),
        api.fetchExpenses({ limit: 500 }),
      ])
      setCompletions(c)
      setCatalogParts(p)
      setLinkedCompletionIds(new Set(
        expenses
          .filter((e) => e.completion_id != null)
          .map((e) => e.completion_id as string)
      ))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  async function handleSave(form: LogFormData) {
    const payload = {
      title: form.title,
      category: form.category,
      completed_date: form.completed_date,
      notes: form.notes || undefined,
      total_cost: form.total_cost ? parseFloat(form.total_cost) : undefined,
      labor_cost: form.labor_cost ? parseFloat(form.labor_cost) : undefined,
      parts: form.parts
        .filter((p) => p.catalog_part_id && p.catalog_part_id !== CUSTOM_KEY ? true : p.part_name.trim())
        .map((p) => {
          const isCustom = !p.catalog_part_id || p.catalog_part_id === CUSTOM_KEY
          const catalogItem = !isCustom ? catalogParts.find((c) => c.id === p.catalog_part_id) : null
          return {
            part_name: catalogItem ? catalogItem.name : p.part_name,
            part_number: p.part_number || undefined,
            catalog_part_id: !isCustom && p.catalog_part_id ? p.catalog_part_id : undefined,
            quantity: parseFloat(p.quantity) || 1,
            unit_cost: p.unit_cost ? parseFloat(p.unit_cost) : undefined,
            supplier: p.supplier || catalogItem?.supplier || undefined,
          }
        }),
    }
    if (editing) {
      await api.updateCompletion(editing.id, payload)
      setShowModal(false)
      setEditing(null)
      load()
    } else {
      const created = await api.createCompletion(payload)
      setShowModal(false)
      setEditing(null)
      if (computeCompletionExpenseAmount(created) > 0) {
        setExpensePrompt(created)
      } else {
        load()
      }
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this log entry?')) return
    await api.deleteCompletion(id)
    load()
  }

  async function addToExpenses(c: MaintenanceCompletion) {
    if (!computeCompletionCost(c)) return
    await createExpenseFromCompletion(c)
    setLinkedCompletionIds((s) => new Set([...s, c.id]))
  }

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>
  if (error) return <div className="text-center py-16 text-red-500">{error}</div>


  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Activity Log</h1>
          <p className="text-sm text-gray-500 mt-0.5">All completed maintenance — {completions.length} entries</p>
        </div>
        <button type="button" onClick={() => { setShowModal(true); setEditing(null) }}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">
          + Log Activity
        </button>
      </div>

      {completions.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg mb-1">No activity logged yet</p>
          <p className="text-sm">Complete a task or log an activity to get started.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {completions.map((c) => {
            const partsSum = c.parts.reduce((s, p) => s + (p.unit_cost ?? 0) * p.quantity, 0)
            const labor = c.labor_cost ?? 0
            const effectiveCost = c.total_cost ?? (partsSum + labor > 0 ? partsSum + labor : null)
            const costFromParts = c.total_cost == null && (partsSum + labor) > 0
            return (
              <div key={c.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex gap-2 flex-wrap items-center">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">
                      {fmtDate(c.completed_date)}
                    </span>
                    {c.category && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                        {CATEGORY_LABELS[c.category as keyof typeof CATEGORY_LABELS] ?? c.category}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {effectiveCost != null && (
                      <div className="text-right">
                        <span className="text-sm font-bold text-brand-700">${effectiveCost.toFixed(2)}</span>
                        {costFromParts && (
                          <p className="text-xs text-gray-400 leading-none">from parts</p>
                        )}
                      </div>
                    )}
                    {effectiveCost != null && (
                      linkedCompletionIds.has(c.id)
                        ? <span className="px-3 py-1 rounded-lg text-xs font-medium text-green-700 border border-green-300 bg-green-50">✓ In Expenses</span>
                        : <button type="button" onClick={() => addToExpenses(c)}
                            className="px-3 py-1 rounded-lg text-xs font-medium text-brand-700 border border-brand-300 hover:bg-brand-50">
                            + Expense
                          </button>
                    )}
                    <button type="button" onClick={() => { setEditing(c); setShowModal(true) }}
                      className="px-3 py-1 rounded-lg text-xs font-medium text-gray-600 border border-gray-300 hover:bg-gray-50">Edit</button>
                    <button type="button" onClick={() => handleDelete(c.id)}
                      className="px-3 py-1 rounded-lg text-xs font-medium text-red-600 border border-red-300 hover:bg-red-50">Delete</button>
                  </div>
                </div>
                <p className="font-semibold text-gray-900 mt-2">{c.title}</p>
                {c.notes && <p className="text-sm text-gray-500 mt-0.5">{c.notes}</p>}
                <PartsList parts={c.parts} laborCost={c.labor_cost} />
              </div>
            )
          })}
        </div>
      )}

      {(showModal || editing) && (
        <LogModal
          initial={editing ? {
            title: editing.title, category: editing.category ?? 'other',
            completed_date: editing.completed_date, notes: editing.notes ?? '',
            total_cost: editing.total_cost ? String(editing.total_cost) : '',
            labor_cost: editing.labor_cost ? String(editing.labor_cost) : '',
            parts: editing.parts.map((p) => ({
              catalog_part_id: p.catalog_part_id ?? CUSTOM_KEY,
              part_name: p.part_name, part_number: p.part_number ?? '',
              quantity: String(p.quantity), unit_cost: p.unit_cost ? String(p.unit_cost) : '',
              supplier: p.supplier ?? '',
            })),
          } : undefined}
          catalogParts={catalogParts}
          onClose={() => { setShowModal(false); setEditing(null) }}
          onSave={handleSave}
        />
      )}

      {expensePrompt && (
        <AddToExpensePrompt
          completion={expensePrompt}
          onDone={() => { setExpensePrompt(null); load() }}
        />
      )}
    </div>
  )
}
