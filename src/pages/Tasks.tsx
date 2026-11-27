import { useEffect, useState, useMemo } from 'react'
import * as api from '../api'
import type { MaintenanceTask, MaintenanceCompletion, TaskPart, TaskCategory, Cadence, Category } from '../types'
import { CADENCE_LABELS, CADENCE_DAYS, CATEGORY_LABELS, unitCost } from '../types'
import type { PartsCatalogItem } from '../types'
import AddToExpensePrompt from '../components/AddToExpensePrompt'
import { computeCompletionExpenseAmount } from '../utils/completionExpense'

const TODAY = new Date().toISOString().slice(0, 10)

function addDays(iso: string, n: number) {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

function daysDiff(iso: string) {
  return Math.round((new Date(iso + 'T12:00:00').getTime() - new Date(TODAY + 'T12:00:00').getTime()) / 86400000)
}

function fmtDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function StatusBadge({ dueDate }: { dueDate: string | null }) {
  if (!dueDate) return <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">No date</span>
  const diff = daysDiff(dueDate)
  if (diff < 0) return <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-medium">Overdue {Math.abs(diff)}d</span>
  if (diff === 0) return <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">Due Today</span>
  if (diff <= 7) return <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700">In {diff} days</span>
  return <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{fmtDate(dueDate)}</span>
}

const CADENCES: Cadence[] = ['daily', 'weekly', 'monthly', 'yearly', 'custom']
const BUILTIN_TASK_CATEGORIES = Object.entries(CATEGORY_LABELS) as [string, string][]

interface TaskFormData {
  title: string
  description: string
  category: Category
  cadence: Cadence
  custom_days: string
  schedule_type: 'recurring' | 'one_time'
  next_due_date: string
  labor_cost: string
  notes: string
}

interface TaskPartRow {
  catalog_part_id: string
  part_name: string
  part_number: string
  quantity: string
  unit_cost: string
  supplier: string
}

const DEFAULT_FORM: TaskFormData = {
  title: '', description: '', category: 'other', cadence: 'monthly',
  custom_days: '', schedule_type: 'recurring', next_due_date: TODAY,
  labor_cost: '', notes: '',
}

const EMPTY_PART: TaskPartRow = { catalog_part_id: '', part_name: '', part_number: '', quantity: '1', unit_cost: '', supplier: '' }

interface CompleteFormData {
  completed_date: string
  notes: string
  total_cost: string
  labor_cost: string
  parts: { catalog_part_id: string; part_name: string; part_number: string; quantity: string; unit_cost: string; supplier: string }[]
}

function TaskForm({
  initial, initialParts, catalogParts, allCategories, onSave, onCancel,
}: {
  initial: TaskFormData
  initialParts: TaskPartRow[]
  catalogParts: PartsCatalogItem[]
  allCategories: { value: string; label: string }[]
  onSave: (d: TaskFormData, parts: TaskPartRow[]) => Promise<void>
  onCancel: () => void
}) {
  const [form, setForm] = useState(initial)
  const [parts, setParts] = useState<TaskPartRow[]>(initialParts)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const fieldCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white'

  function set(k: keyof TaskFormData, v: string) {
    setForm((f) => {
      const next = { ...f, [k]: v }
      if (k === 'cadence' && v !== 'custom') {
        const days = CADENCE_DAYS[v as Cadence]
        next.next_due_date = addDays(TODAY, days)
      }
      if (k === 'custom_days' && v) {
        const days = parseInt(v)
        if (days > 0) next.next_due_date = addDays(TODAY, days)
      }
      return next
    })
  }

  const CUSTOM_KEY = '__custom__'

  function addPart() { setParts((p) => [...p, { ...EMPTY_PART }]) }
  function removePart(i: number) { setParts((p) => p.filter((_, idx) => idx !== i)) }
  function setPart(i: number, k: keyof TaskPartRow, v: string) {
    setParts((p) => p.map((row, idx) => {
      if (idx !== i) return row
      const updated = { ...row, [k]: v }
      if (k === 'catalog_part_id') {
        if (v && v !== CUSTOM_KEY) {
          const cp = catalogParts.find((c) => c.id === v)
          if (cp) {
            updated.part_name = cp.name
            updated.part_number = cp.part_number ?? ''
            updated.supplier = cp.supplier ?? ''
            // Use per-unit cost when a qty/unit is configured, otherwise fall back to total price
            const uc = unitCost(cp)
            updated.unit_cost = uc != null ? String(uc.toFixed(4)) : (cp.last_purchase_price ? String(cp.last_purchase_price) : '')
          }
        } else if (v === CUSTOM_KEY) {
          updated.part_name = ''
          updated.part_number = ''
          updated.supplier = ''
          updated.unit_cost = ''
        }
      }
      return updated
    }))
  }

  function catalogLabel(p: TaskPartRow) {
    if (!p.catalog_part_id || p.catalog_part_id === CUSTOM_KEY) return null
    return catalogParts.find((c) => c.id === p.catalog_part_id)
  }

  const partsTotal = parts.reduce((sum, p) => {
    const qty = parseFloat(p.quantity) || 1
    const cost = parseFloat(p.unit_cost) || 0
    return sum + qty * cost
  }, 0)
  const totalEstimated = partsTotal + (parseFloat(form.labor_cost) || 0)

  async function submit() {
    if (!form.title.trim()) { setErr('Title is required'); return }
    setSaving(true); setErr('')
    try { await onSave(form, parts) } catch (e) { setErr(e instanceof Error ? e.message : 'Error') }
    setSaving(false)
  }

  return (
    <div className="space-y-5">
      {/* Schedule type toggle — asked first */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Task Type *</label>
        <div className="flex gap-3">
          {(['one_time', 'recurring'] as const).map((t) => (
            <button key={t} type="button"
              onClick={() => set('schedule_type', t)}
              className={`flex-1 py-2.5 rounded-lg text-sm font-medium border transition-colors ${
                form.schedule_type === t
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'bg-white text-gray-700 border-gray-300 hover:border-brand-400'
              }`}>
              {t === 'one_time' ? '📌 One-Time' : '🔁 Recurring'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
          <input value={form.title} onChange={(e) => set('title', e.target.value)} className={fieldCls}
            placeholder="e.g. Roof sealant inspection" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
          <select value={form.category} onChange={(e) => set('category', e.target.value)} className={fieldCls}>
            {allCategories.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {form.schedule_type === 'recurring' ? 'First Due Date' : 'Due Date'}
          </label>
          <input type="date" value={form.next_due_date} onChange={(e) => set('next_due_date', e.target.value)} className={fieldCls} />
        </div>

        {/* Frequency — only for recurring */}
        {form.schedule_type === 'recurring' && (
          <>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Frequency</label>
              <select value={form.cadence} onChange={(e) => set('cadence', e.target.value)} className={fieldCls}>
                <option value="daily">Daily (every 1 day)</option>
                <option value="weekly">Weekly (every 7 days)</option>
                <option value="monthly">Monthly (every 30 days)</option>
                <option value="yearly">Yearly (every 365 days)</option>
                <option value="custom">Custom interval…</option>
              </select>
            </div>
            {form.cadence === 'custom' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Every how many days? *</label>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500 shrink-0">Every</span>
                  <input type="number" min="1" value={form.custom_days} onChange={(e) => set('custom_days', e.target.value)}
                    className="w-24 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                    placeholder="e.g. 5" />
                  <span className="text-sm text-gray-500 shrink-0">days</span>
                </div>
              </div>
            )}
          </>
        )}

        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
          <textarea value={form.description} onChange={(e) => set('description', e.target.value)} rows={2}
            className={fieldCls + ' resize-none'} placeholder="What needs to be done…" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Estimated Labor Cost ($)</label>
          <input type="number" min="0" step="0.01" value={form.labor_cost}
            onChange={(e) => set('labor_cost', e.target.value)}
            className={fieldCls} placeholder="0.00" />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
          <textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} rows={2}
            className={fieldCls + ' resize-none'} placeholder="Reminders, manual references…" />
        </div>
      </div>

      {/* Parts section */}
      <div className="border-t border-gray-100 pt-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-sm font-semibold text-gray-700">Parts Needed</p>
            {totalEstimated > 0 && (
              <p className="text-xs text-gray-500">
                Estimated cost: <span className="font-medium text-gray-700">${totalEstimated.toFixed(2)}</span>
                {partsTotal > 0 && parseFloat(form.labor_cost) > 0 && (
                  <span className="text-gray-400"> (parts ${partsTotal.toFixed(2)} + labor ${parseFloat(form.labor_cost).toFixed(2)})</span>
                )}
              </p>
            )}
          </div>
          <button type="button" onClick={addPart}
            className="text-xs font-medium text-brand-600 hover:text-brand-700">+ Add Part</button>
        </div>
        {catalogParts.length === 0 && (
          <p className="text-xs text-amber-600 mb-2">💡 Add parts to your <strong>Parts Catalog</strong> first so you can link them here.</p>
        )}
        {parts.length === 0 ? (
          <p className="text-xs text-gray-400 italic">No parts added yet.</p>
        ) : (
          <div className="space-y-2">
            {parts.map((p, i) => {
              const linked = catalogLabel(p)
              const isCustom = p.catalog_part_id === CUSTOM_KEY
              return (
                <div key={i} className="bg-gray-50 rounded-lg p-3 space-y-2">
                  {/* Step 1: pick from catalog */}
                  <select value={p.catalog_part_id} onChange={(e) => setPart(i, 'catalog_part_id', e.target.value)}
                    className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white">
                    <option value="">— Select from Parts Catalog —</option>
                    {catalogParts.map((cp) => (
                      <option key={cp.id} value={cp.id}>{cp.name}{cp.part_number ? ` · #${cp.part_number}` : ''}{cp.supplier ? ` · ${cp.supplier}` : ''}</option>
                    ))}
                    <option disabled>──────────</option>
                    <option value={CUSTOM_KEY}>✏️ Enter manually (not in catalog)</option>
                  </select>

                  {/* Linked catalog part info badge */}
                  {linked && (
                    <div className="flex items-center gap-2 bg-brand-50 rounded-md px-2 py-1.5 text-xs text-brand-700">
                      <span className="font-medium">🔗 {linked.name}</span>
                      {linked.part_number && <span className="text-brand-500">#{linked.part_number}</span>}
                      {linked.supplier && <span className="text-brand-500">· {linked.supplier}</span>}
                      {linked.purchase_unit && linked.purchase_unit !== 'each' && (
                        <span className="ml-auto text-brand-600">
                          {unitCost(linked) != null
                            ? `$${unitCost(linked)!.toFixed(4)}/${linked.purchase_unit}`
                            : linked.last_purchase_price != null ? `$${linked.last_purchase_price.toFixed(2)} total` : ''}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Manual name only shown for custom parts */}
                  {isCustom && (
                    <input value={p.part_name} onChange={(e) => setPart(i, 'part_name', e.target.value)}
                      placeholder="Part name *"
                      className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                  )}

                  {/* Qty + cost always editable */}
                  {(linked || isCustom) && (
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1 flex-1">
                        <input type="number" min="0.001" step="any" value={p.quantity} onChange={(e) => setPart(i, 'quantity', e.target.value)}
                          placeholder="Qty"
                          className="w-20 border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                        {linked?.purchase_unit && linked.purchase_unit !== 'each' && (
                          <span className="text-xs text-gray-500 shrink-0">{linked.purchase_unit}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 flex-1">
                        <span className="text-xs text-gray-500 shrink-0">$</span>
                        <input type="number" min="0" step="0.0001" value={p.unit_cost} onChange={(e) => setPart(i, 'unit_cost', e.target.value)}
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
        )}
      </div>

      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Cancel</button>
        <button type="button" onClick={submit} disabled={saving}
          className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60">
          {saving ? 'Saving…' : 'Save Task'}
        </button>
      </div>
    </div>
  )
}

function CompleteModal({
  task, initialParts, onClose, onDone,
}: {
  task: MaintenanceTask
  initialParts: { catalog_part_id: string; part_name: string; part_number: string; quantity: string; unit_cost: string; supplier: string }[]
  onClose: () => void
  onDone: () => void
}) {
  const [form, setForm] = useState<CompleteFormData>({
    completed_date: TODAY,
    notes: '',
    total_cost: '',
    labor_cost: task.labor_cost != null ? String(task.labor_cost) : '',
    parts: initialParts,
  })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [expensePrompt, setExpensePrompt] = useState<MaintenanceCompletion | null>(null)

  function addPart() {
    setForm((f) => ({ ...f, parts: [...f.parts, { catalog_part_id: '', part_name: '', part_number: '', quantity: '1', unit_cost: '', supplier: '' }] }))
  }
  function removePart(i: number) {
    setForm((f) => ({ ...f, parts: f.parts.filter((_, idx) => idx !== i) }))
  }
  function setPart(i: number, k: string, v: string) {
    setForm((f) => ({ ...f, parts: f.parts.map((p, idx) => idx === i ? { ...p, [k]: v } : p) }))
  }

  async function submit() {
    setSaving(true); setErr('')
    try {
      const completion = await api.completeTask(task.id, {
        completed_date: form.completed_date,
        notes: form.notes.trim() || undefined,
        total_cost: form.total_cost ? parseFloat(form.total_cost) : undefined,
        labor_cost: form.labor_cost ? parseFloat(form.labor_cost) : undefined,
        parts: form.parts
          .filter((p) => p.part_name.trim())
          .map((p) => ({
            catalog_part_id: p.catalog_part_id || undefined,
            part_name: p.part_name.trim(),
            part_number: p.part_number.trim() || undefined,
            quantity: parseInt(p.quantity) || 1,
            unit_cost: p.unit_cost ? parseFloat(p.unit_cost) : undefined,
            supplier: p.supplier.trim() || undefined,
          })),
      })
      if (computeCompletionExpenseAmount(completion) > 0) {
        setExpensePrompt(completion)
      } else {
        onDone()
      }
    } catch (e) { setErr(e instanceof Error ? e.message : 'Error') }
    setSaving(false)
  }

  if (expensePrompt) {
    return (
      <AddToExpensePrompt
        completion={expensePrompt}
        onDone={() => { setExpensePrompt(null); onDone() }}
      />
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Complete: {task.title}</h2>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Completion Date</label>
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
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Total Cost Override ($)
                <span className="ml-1 text-xs font-normal text-gray-400">(leave blank to use parts + labor)</span>
              </label>
              <input type="number" min="0" step="0.01" value={form.total_cost}
                onChange={(e) => setForm((f) => ({ ...f, total_cost: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                placeholder="0.00" />
            </div>
          </div>
          {/* Running cost summary */}
          {(() => {
            const partsSum = form.parts.reduce((s, p) => s + (parseFloat(p.unit_cost) || 0) * (parseFloat(p.quantity) || 1), 0)
            const labor = parseFloat(form.labor_cost) || 0
            const override = parseFloat(form.total_cost)
            const grand = !isNaN(override) && override > 0 ? override : partsSum + labor
            if (grand <= 0) return null
            return (
              <div className="flex items-center justify-between bg-brand-50 rounded-lg px-3 py-2 text-sm">
                <div className="text-brand-700 space-x-3">
                  {partsSum > 0 && <span>Parts: <strong>${partsSum.toFixed(2)}</strong></span>}
                  {labor > 0 && <span>Labor: <strong>${labor.toFixed(2)}</strong></span>}
                </div>
                <span className="font-bold text-brand-800">Total: ${grand.toFixed(2)}</span>
              </div>
            )
          })()}
          {/* Next due date preview for recurring tasks */}
          {task.schedule_type === 'recurring' && task.frequency_days && form.completed_date && (
            <div className="flex items-center gap-2 bg-brand-50 rounded-lg px-3 py-2 text-sm">
              <span className="text-brand-600">📅</span>
              <span className="text-brand-800">
                Next due will be set to{' '}
                <strong>{fmtDate(addDays(form.completed_date, task.frequency_days))}</strong>
                <span className="text-brand-600 font-normal ml-1">
                  ({task.frequency_days} day{task.frequency_days !== 1 ? 's' : ''} from completion)
                </span>
              </span>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
            <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 resize-none"
              placeholder="What was done, observations…" />
          </div>

          {/* Parts */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm font-medium text-gray-700">Parts Used</label>
              <button type="button" onClick={addPart}
                className="text-xs font-medium text-brand-600 hover:text-brand-700">+ Add Part</button>
            </div>
            {initialParts.length > 0 && (
              <p className="text-xs text-gray-400 mb-2">Pre-filled from task setup — adjust quantities or costs as needed.</p>
            )}
            {form.parts.map((p, i) => (
              <div key={i} className="bg-gray-50 rounded-lg p-3 mb-2 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input value={p.part_name} onChange={(e) => setPart(i, 'part_name', e.target.value)}
                    placeholder="Part name *"
                    className="border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                  <input value={p.part_number} onChange={(e) => setPart(i, 'part_number', e.target.value)}
                    placeholder="Part #"
                    className="border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                  <input type="number" min="1" value={p.quantity} onChange={(e) => setPart(i, 'quantity', e.target.value)}
                    placeholder="Qty"
                    className="border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                  <input type="number" min="0" step="0.01" value={p.unit_cost} onChange={(e) => setPart(i, 'unit_cost', e.target.value)}
                    placeholder="Unit cost $"
                    className="border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                  <input value={p.supplier} onChange={(e) => setPart(i, 'supplier', e.target.value)}
                    placeholder="Supplier"
                    className="border border-gray-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                  <button type="button" onClick={() => removePart(i)}
                    className="text-xs text-red-600 hover:text-red-700 font-medium px-2 py-1.5 border border-red-300 rounded-md hover:bg-red-50">
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
        <div className="p-5 border-t border-gray-100 flex justify-end gap-3">
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Cancel</button>
          <button type="button" onClick={submit} disabled={saving}
            className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60">
            {saving ? 'Saving…' : '✓ Save Completion'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Calendar View ─────────────────────────────────────────────────────────────
function CalendarView({
  tasks, allCategories,
  onComplete, onEdit,
}: {
  tasks: MaintenanceTask[]
  allCategories: { value: string; label: string }[]
  onComplete: (t: MaintenanceTask) => void
  onEdit: (t: MaintenanceTask) => void
}) {
  const now = new Date()
  const [calYear, setCalYear] = useState(now.getFullYear())
  const [calMonth, setCalMonth] = useState(now.getMonth()) // 0-indexed
  const [selectedDay, setSelectedDay] = useState<string | null>(null)

  const monthName = new Date(calYear, calMonth, 1).toLocaleString(undefined, { month: 'long', year: 'numeric' })

  function prevMonth() { if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1) } else setCalMonth(m => m - 1); setSelectedDay(null) }
  function nextMonth() { if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1) } else setCalMonth(m => m + 1); setSelectedDay(null) }

  function addDaysStr(iso: string, n: number) {
    const d = new Date(iso + 'T12:00:00')
    d.setDate(d.getDate() + n)
    return d.toISOString().slice(0, 10)
  }

  // Generate all occurrences of a task within [start, end] (inclusive)
  function getOccurrences(task: MaintenanceTask, start: string, end: string): string[] {
    if (!task.next_due_date) return []
    const dates: string[] = []

    if (!task.frequency_days || task.schedule_type === 'one_time') {
      if (task.next_due_date >= start && task.next_due_date <= end) dates.push(task.next_due_date)
      return dates
    }

    let cur = task.next_due_date
    // If next_due_date is after the window, no occurrences
    if (cur > end) return []
    // If next_due_date is before the window start, step forward into the window
    if (cur < start) {
      const diff = Math.ceil((new Date(start + 'T12:00:00').getTime() - new Date(cur + 'T12:00:00').getTime()) / 86400000)
      const steps = Math.floor(diff / task.frequency_days)
      cur = addDaysStr(cur, steps * task.frequency_days)
      if (cur < start) cur = addDaysStr(cur, task.frequency_days)
    }
    // Collect all dates within the window
    while (cur <= end) {
      dates.push(cur)
      cur = addDaysStr(cur, task.frequency_days)
    }
    return dates
  }

  // Map date string → tasks projected to occur on that day this month
  const tasksByDay = useMemo(() => {
    const map: Record<string, MaintenanceTask[]> = {}
    const start = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-01`
    const end   = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(new Date(calYear, calMonth + 1, 0).getDate()).padStart(2, '0')}`
    for (const t of tasks) {
      for (const date of getOccurrences(t, start, end)) {
        if (!map[date]) map[date] = []
        map[date].push(t)
      }
    }
    return map
  }, [tasks, calYear, calMonth])

  // Build calendar grid
  const firstDay = new Date(calYear, calMonth, 1).getDay() // 0=Sun
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate()
  const todayStr = new Date().toISOString().slice(0, 10)

  const cells: (number | null)[] = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
  while (cells.length % 7 !== 0) cells.push(null)

  function dayStr(d: number) {
    return `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  }

  // Tasks for selected day or whole month list — expanded to include all projected occurrences
  const monthStart = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-01`
  const monthEnd   = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`

  // Build a flat list of { task, date } for all projected occurrences this month
  const monthOccurrences = useMemo(() => {
    const entries: { task: MaintenanceTask; date: string }[] = []
    for (const t of tasks) {
      for (const date of getOccurrences(t, monthStart, monthEnd)) {
        entries.push({ task: t, date })
      }
    }
    return entries.sort((a, b) => a.date.localeCompare(b.date))
  }, [tasks, calYear, calMonth])

  const displayOccurrences = selectedDay
    ? monthOccurrences.filter((e) => e.date === selectedDay)
    : monthOccurrences

  return (
    <div className="space-y-4">
      {/* Month navigator */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <button onClick={prevMonth} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600">‹</button>
          <h3 className="font-semibold text-gray-900">{monthName}</h3>
          <button onClick={nextMonth} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600">›</button>
        </div>

        {/* Day-of-week headers */}
        <div className="grid grid-cols-7 border-b border-gray-100">
          {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d) => (
            <div key={d} className="text-center text-xs font-medium text-gray-400 py-2">{d}</div>
          ))}
        </div>

        {/* Day cells */}
        <div className="grid grid-cols-7">
          {cells.map((day, idx) => {
            if (!day) return <div key={idx} className="h-16 border-r border-b border-gray-50 last:border-r-0" />
            const ds = dayStr(day)
            const dayTasks = tasksByDay[ds] ?? []
            const isToday = ds === todayStr
            const isSelected = ds === selectedDay
            const hasOverdue = dayTasks.some((t) => t.next_due_date && daysDiff(t.next_due_date) < 0)
            return (
              <button
                key={idx}
                onClick={() => setSelectedDay(isSelected ? null : ds)}
                className={`h-16 border-r border-b border-gray-100 last:border-r-0 p-1 text-left flex flex-col transition-colors ${
                  isSelected ? 'bg-brand-50' : 'hover:bg-gray-50'
                }`}
              >
                <span className={`text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full mb-0.5 ${
                  isToday ? 'bg-brand-600 text-white' : 'text-gray-700'
                }`}>{day}</span>
                <div className="flex flex-wrap gap-0.5 overflow-hidden max-h-7">
                  {dayTasks.slice(0, 3).map((t) => (
                    <span key={t.id} className={`text-[10px] px-1 rounded truncate max-w-full ${
                      hasOverdue && daysDiff(t.next_due_date!) < 0
                        ? 'bg-red-100 text-red-700'
                        : 'bg-brand-100 text-brand-700'
                    }`}>{t.title}</span>
                  ))}
                  {dayTasks.length > 3 && <span className="text-[10px] text-gray-400">+{dayTasks.length - 3}</span>}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Task list for selected day or whole month */}
      <div>
        <h4 className="text-sm font-semibold text-gray-600 mb-3">
          {selectedDay
            ? `Tasks on ${new Date(selectedDay + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} (${displayOccurrences.length})`
            : `All occurrences in ${monthName} (${displayOccurrences.length})`
          }
          {selectedDay && <button onClick={() => setSelectedDay(null)} className="ml-2 text-xs text-brand-600 hover:text-brand-700 font-normal">Show all month</button>}
        </h4>
        {displayOccurrences.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-6">No tasks due {selectedDay ? 'on this day' : 'this month'}.</p>
        ) : (
          <div className="space-y-2">
            {displayOccurrences.map(({ task, date }, idx) => (
              <div key={`${task.id}-${date}-${idx}`} className={`bg-white rounded-xl border border-gray-200 p-3 shadow-sm flex items-center gap-3 ${!task.is_active ? 'opacity-60' : ''}`}>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-0.5">
                    <StatusBadge dueDate={date} />
                    <span className="text-xs px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 font-medium">
                      {task.cadence === 'custom' && task.frequency_days
                        ? `Every ${task.frequency_days}d`
                        : CADENCE_LABELS[task.cadence]}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                      {allCategories.find((c) => c.value === task.category)?.label ?? task.category}
                    </span>
                  </div>
                  <p className="font-semibold text-gray-900 text-sm truncate">{task.title}</p>
                  <p className="text-xs text-gray-400">{fmtDate(date)}</p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button type="button" onClick={() => onComplete(task)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium text-white bg-blue-600 hover:bg-blue-700">
                    ✓
                  </button>
                  <button type="button" onClick={() => onEdit(task)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium text-gray-600 border border-gray-300 hover:bg-gray-50">
                    Edit
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function Tasks() {
  const [tasks, setTasks] = useState<MaintenanceTask[]>([])
  const [taskPartsMap, setTaskPartsMap] = useState<Record<string, TaskPart[]>>({})
  const [catalogParts, setCatalogParts] = useState<PartsCatalogItem[]>([])
  const [customTaskCats, setCustomTaskCats] = useState<TaskCategory[]>([])
  const [editingParts, setEditingParts] = useState<TaskPartRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<MaintenanceTask | null>(null)
  const [completing, setCompleting] = useState<MaintenanceTask | null>(null)
  const [activeTab, setActiveTab] = useState<'all' | Cadence>('all')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'overdue' | 'due_soon' | 'upcoming'>('all')
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list')

  async function load() {
    try {
      const [data, catalog, taskCats] = await Promise.all([api.fetchTasks(), api.fetchParts(), api.fetchTaskCategories()])
      setTasks(data)
      setCatalogParts(catalog)
      setCustomTaskCats(taskCats)
      // Load parts for all tasks
      const map: Record<string, TaskPart[]> = {}
      await Promise.all(data.map(async (t) => { map[t.id] = await api.fetchTaskParts(t.id) }))
      setTaskPartsMap(map)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  async function handleSave(form: TaskFormData, parts: TaskPartRow[]) {
    const freqDays = form.cadence === 'custom'
      ? (parseInt(form.custom_days) || undefined)
      : (form.schedule_type === 'recurring' ? CADENCE_DAYS[form.cadence] : undefined)
    const payload = {
      title: form.title,
      description: form.description || undefined,
      category: form.category,
      cadence: form.cadence,
      schedule_type: form.schedule_type,
      frequency_days: freqDays,
      next_due_date: form.next_due_date || undefined,
      labor_cost: form.labor_cost ? parseFloat(form.labor_cost) : null,
      notes: form.notes || undefined,
    }
    let taskId: string
    if (editing) {
      await api.updateTask(editing.id, payload)
      taskId = editing.id
    } else {
      const created = await api.createTask(payload)
      taskId = created.id
    }
    // Save parts
    const partPayload = parts
      .filter((p) => p.catalog_part_id && p.catalog_part_id !== '__custom__' ? true : p.part_name.trim())
      .map((p) => {
        const isCustom = p.catalog_part_id === '__custom__'
        const catalogItem = !isCustom && p.catalog_part_id ? catalogParts.find((c) => c.id === p.catalog_part_id) : null
        return {
          catalog_part_id: (!isCustom && p.catalog_part_id) ? p.catalog_part_id : null,
          part_name: catalogItem ? catalogItem.name : p.part_name.trim(),
          part_number: catalogItem ? (catalogItem.part_number ?? null) : (p.part_number.trim() || null),
          quantity: parseInt(p.quantity) || 1,
          unit_cost: p.unit_cost ? parseFloat(p.unit_cost) : null,
          supplier: catalogItem ? (catalogItem.supplier ?? null) : (p.supplier.trim() || null),
        }
      })
    await api.saveTaskParts(taskId, partPayload)
    setShowForm(false)
    setEditing(null)
    setEditingParts([])
    load()
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this task?')) return
    await api.deleteTask(id)
    load()
  }

  async function handleToggleActive(task: MaintenanceTask) {
    await api.updateTask(task.id, { is_active: task.is_active ? 0 : 1 })
    load()
  }

  // Merge built-in + custom categories, sorted alpha with "other" last
  const allTaskCategories = [
    ...BUILTIN_TASK_CATEGORIES.filter(([v]) => v !== 'other'),
    ...customTaskCats.map((c) => [c.name, c.name] as [string, string]).filter(([v]) => !BUILTIN_TASK_CATEGORIES.find(([k]) => k === v)),
    ['other', 'Other'] as [string, string],
  ]
    .sort(([, a], [, b]) => {
      if (a === 'Other') return 1
      if (b === 'Other') return -1
      return a.localeCompare(b)
    })
    .map(([value, label]) => ({ value, label }))

  const tabs: { value: 'all' | Cadence; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: tasks.length },
    ...CADENCES.map((c) => ({ value: c, label: CADENCE_LABELS[c], count: tasks.filter((t) => t.cadence === c).length })),
  ]

  const filtered = useMemo(() => {
    let list = activeTab === 'all' ? tasks : tasks.filter((t) => t.cadence === activeTab)
    const q = search.trim().toLowerCase()
    if (q) list = list.filter((t) => t.title.toLowerCase().includes(q) || t.notes?.toLowerCase().includes(q))
    if (statusFilter !== 'all') {
      list = list.filter((t) => {
        if (!t.next_due_date) return statusFilter === 'upcoming'
        const diff = daysDiff(t.next_due_date)
        if (statusFilter === 'overdue') return diff < 0
        if (statusFilter === 'due_soon') return diff >= 0 && diff <= 7
        if (statusFilter === 'upcoming') return diff > 7
        return true
      })
    }
    return list.sort((a, b) => {
      if (!a.next_due_date) return 1
      if (!b.next_due_date) return -1
      return a.next_due_date.localeCompare(b.next_due_date)
    })
  }, [tasks, activeTab, search, statusFilter])

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>
  if (error) return <div className="text-center py-16 text-red-500">{error}</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Maintenance Tasks</h1>
          <p className="text-sm text-gray-500 mt-0.5">Manage all scheduled maintenance by cadence</p>
        </div>
        <div className="flex items-center gap-2">
          {/* View toggle */}
          <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm">
            <button type="button" onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 font-medium transition-colors ${viewMode === 'list' ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
              ☰ List
            </button>
            <button type="button" onClick={() => setViewMode('calendar')}
              className={`px-3 py-1.5 font-medium transition-colors border-l border-gray-300 ${viewMode === 'calendar' ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
              📅 Calendar
            </button>
          </div>
          <button type="button" onClick={() => { setShowForm((v) => !v); setEditing(null) }}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg transition-colors">
            {showForm ? '✕ Cancel' : '+ Add Task'}
          </button>
        </div>
      </div>

      {(showForm || editing) && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-800 mb-4">{editing ? 'Edit Task' : 'New Task'}</h2>
          <TaskForm
            initial={editing ? {
              title: editing.title, description: editing.description ?? '',
              category: editing.category, cadence: editing.cadence,
              custom_days: editing.cadence === 'custom' && editing.frequency_days ? String(editing.frequency_days) : '',
              schedule_type: editing.schedule_type,
              next_due_date: editing.next_due_date ?? TODAY,
              labor_cost: editing.labor_cost != null ? String(editing.labor_cost) : '',
              notes: editing.notes ?? '',
            } : DEFAULT_FORM}
            initialParts={editingParts}
            catalogParts={catalogParts}
            allCategories={allTaskCategories}
            onSave={handleSave}
            onCancel={() => { setShowForm(false); setEditing(null); setEditingParts([]) }}
          />
        </div>
      )}

      {viewMode === 'calendar' && (
        <CalendarView
          tasks={tasks}
          allCategories={allTaskCategories}
          onComplete={(task) => setCompleting(task)}
          onEdit={(task) => {
            const existingParts = (taskPartsMap[task.id] ?? []).map((p) => ({
              catalog_part_id: p.catalog_part_id ?? '__custom__',
              part_name: p.part_name,
              part_number: p.part_number ?? '',
              quantity: String(p.quantity),
              unit_cost: p.unit_cost != null ? String(p.unit_cost) : '',
              supplier: p.supplier ?? '',
            }))
            setEditingParts(existingParts)
            setEditing(task); setShowForm(false)
          }}
        />
      )}

      {viewMode === 'list' && <>
      {/* Cadence tabs */}
      <div className="flex gap-1 flex-wrap">
        {tabs.map((t) => (
          <button key={t.value} type="button" onClick={() => setActiveTab(t.value)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === t.value ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-brand-50'
            }`}>
            {t.label}
            <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full ${
              activeTab === t.value ? 'bg-white/25' : 'bg-gray-100'
            }`}>{t.count}</span>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tasks…"
          className="flex-1 min-w-[160px] border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white">
          <option value="all">All statuses</option>
          <option value="overdue">Overdue</option>
          <option value="due_soon">Due this week</option>
          <option value="upcoming">Upcoming</option>
        </select>
      </div>

      {/* Task list */}
      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg mb-1">No tasks found</p>
          <p className="text-sm">{tasks.length === 0 ? 'Add your first maintenance task above.' : 'Try adjusting filters.'}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((task) => (
            <div key={task.id} className={`bg-white rounded-xl border border-gray-200 p-4 shadow-sm ${!task.is_active ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex gap-2 flex-wrap items-center">
                  <StatusBadge dueDate={task.next_due_date} />
                  <span className="text-xs px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 font-medium">
                    {task.cadence === 'custom' && task.frequency_days
                      ? `Every ${task.frequency_days} days`
                      : CADENCE_LABELS[task.cadence]}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                    {allTaskCategories.find((c) => c.value === task.category)?.label ?? task.category}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={() => setCompleting(task)}
                    className="px-3 py-1 rounded-lg text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 flex items-center gap-1">
                    ✓ Complete
                    {(taskPartsMap[task.id]?.length ?? 0) > 0 && (
                      <span className="bg-white/25 rounded px-1 text-xs">{taskPartsMap[task.id].length}</span>
                    )}
                  </button>
                  <button type="button" onClick={() => {
                    const existingParts = (taskPartsMap[task.id] ?? []).map((p) => ({
                      catalog_part_id: p.catalog_part_id ?? '__custom__',
                      part_name: p.part_name,
                      part_number: p.part_number ?? '',
                      quantity: String(p.quantity),
                      unit_cost: p.unit_cost != null ? String(p.unit_cost) : '',
                      supplier: p.supplier ?? '',
                    }))
                    setEditingParts(existingParts)
                    setEditing(task); setShowForm(false)
                  }} className="px-3 py-1 rounded-lg text-xs font-medium text-gray-600 border border-gray-300 hover:bg-gray-50">
                    Edit
                  </button>
                  <button type="button" onClick={() => handleToggleActive(task)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium border ${
                      task.is_active
                        ? 'text-gray-500 border-gray-300 hover:bg-gray-50'
                        : 'text-brand-600 border-brand-300 hover:bg-brand-50'
                    }`}>
                    {task.is_active ? 'Pause' : 'Resume'}
                  </button>
                  <button type="button" onClick={() => handleDelete(task.id)}
                    className="px-3 py-1 rounded-lg text-xs font-medium text-red-600 border border-red-300 hover:bg-red-50">
                    Delete
                  </button>
                </div>
              </div>
              <div className="mt-2">
                <p className="font-semibold text-gray-900">{task.title}</p>
                {task.description && <p className="text-sm text-gray-500 mt-0.5 line-clamp-2">{task.description}</p>}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-gray-500">
                {task.next_due_date && <span><span className="font-medium text-gray-700">Next due:</span> {task.next_due_date}</span>}
                {task.schedule_type === 'recurring' && task.frequency_days && (
                  <span><span className="font-medium text-gray-700">Every:</span> {task.frequency_days} days</span>
                )}
                {(() => {
                  const tp = taskPartsMap[task.id] ?? []
                  const partsTotal = tp.reduce((s, p) => s + (p.quantity * (p.unit_cost ?? 0)), 0)
                  const laborCost = task.labor_cost ?? 0
                  const grandTotal = partsTotal + laborCost
                  return (
                    <>
                      {tp.length > 0 && (
                        <span>
                          <span className="font-medium text-gray-700">Parts ({tp.length}):</span>{' '}
                          {tp.map((p) => p.part_name).join(', ')}
                          {partsTotal > 0 && <span className="ml-1 text-gray-600">— ${partsTotal.toFixed(2)}</span>}
                        </span>
                      )}
                      {laborCost > 0 && (
                        <span><span className="font-medium text-gray-700">Labor:</span> ${laborCost.toFixed(2)}</span>
                      )}
                      {grandTotal > 0 && (
                        <span className="font-semibold text-brand-700">Est. total: ${grandTotal.toFixed(2)}</span>
                      )}
                    </>
                  )
                })()}
              </div>
              {task.notes && <p className="mt-1.5 text-xs text-gray-400 italic">{task.notes}</p>}
            </div>
          ))}
        </div>
      )}
      </>}

      {completing && (
        <CompleteModal
          task={completing}
          initialParts={(taskPartsMap[completing.id] ?? []).map((p) => ({
            catalog_part_id: p.catalog_part_id ?? '',
            part_name: p.part_name,
            part_number: p.part_number ?? '',
            quantity: String(p.quantity),
            unit_cost: p.unit_cost != null ? String(p.unit_cost) : '',
            supplier: p.supplier ?? '',
          }))}
          onClose={() => setCompleting(null)}
          onDone={() => { setCompleting(null); load() }}
        />
      )}
    </div>
  )
}
