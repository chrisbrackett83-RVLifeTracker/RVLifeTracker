import { useEffect, useState, useMemo, useRef } from 'react'
import * as api from '../api'
import type { Expense, ExpenseReceipt, MaintenanceCompletion } from '../types'
import { CATEGORY_LABELS } from '../types'

const TODAY = new Date().toISOString().slice(0, 10)

interface ExpenseForm {
  description: string
  amount: string
  category: string
  expense_date: string
  vendor: string
  notes: string
}

const DEFAULT: ExpenseForm = {
  description: '', amount: '', category: 'other',
  expense_date: TODAY, vendor: '', notes: '',
}

function fmtDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function ExpenseModal({
  initial, existingReceipts, onClose, onSave,
}: {
  initial?: ExpenseForm
  existingReceipts?: ExpenseReceipt[]
  onClose: () => void
  onSave: (f: ExpenseForm, files: File[]) => Promise<void>
}) {
  const [form, setForm] = useState<ExpenseForm>({ ...DEFAULT, ...initial })
  const [files, setFiles] = useState<File[]>([])
  const [previews, setPreviews] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  function handleFiles(picked: FileList | null) {
    if (!picked) return
    const arr = Array.from(picked)
    setFiles((f) => [...f, ...arr])
    arr.forEach((file) => {
      if (file.type.startsWith('image/')) {
        const r = new FileReader()
        r.onload = (e) => setPreviews((p) => [...p, e.target?.result as string])
        r.readAsDataURL(file)
      } else {
        setPreviews((p) => [...p, 'pdf'])
      }
    })
  }

  function removeFile(i: number) {
    setFiles((f) => f.filter((_, idx) => idx !== i))
    setPreviews((p) => p.filter((_, idx) => idx !== i))
  }

  async function submit() {
    if (!form.description.trim() || !form.amount) { setErr('Description and amount are required'); return }
    setSaving(true); setErr('')
    try { await onSave(form, files) } catch (e) { setErr(e instanceof Error ? e.message : 'Error') }
    setSaving(false)
  }

  const categories = Object.entries(CATEGORY_LABELS)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">{initial?.description ? 'Edit Expense' : 'Add Expense'}</h2>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Description *</label>
              <input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                placeholder="e.g. New roof sealant" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Amount ($) *</label>
              <input type="number" min="0" step="0.01" value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                placeholder="0.00" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Date *</label>
              <input type="date" value={form.expense_date}
                onChange={(e) => setForm((f) => ({ ...f, expense_date: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
              <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white">
                {categories.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Vendor</label>
              <input value={form.vendor} onChange={(e) => setForm((f) => ({ ...f, vendor: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                placeholder="e.g. Camping World" />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
              <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 resize-none" />
            </div>
          </div>

          {/* Receipt upload */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Receipt(s)</label>

            {/* Existing receipts when editing */}
            {existingReceipts && existingReceipts.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {existingReceipts.map((r) => (
                  <a key={r.id} href={`/uploads/receipts/${r.filename}`} target="_blank" rel="noreferrer"
                    className="flex items-center gap-1.5 text-xs bg-gray-100 hover:bg-gray-200 rounded-lg px-2 py-1.5 text-gray-700">
                    {r.mime_type?.startsWith('image/') ? '🖼️' : '📄'} {r.original_name}
                  </a>
                ))}
              </div>
            )}

            {/* New file previews */}
            {previews.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {previews.map((p, i) => (
                  <div key={i} className="relative">
                    {p === 'pdf'
                      ? <div className="w-16 h-16 bg-red-50 border border-red-200 rounded-lg flex items-center justify-center text-2xl">📄</div>
                      : <img src={p} alt="" className="w-16 h-16 object-cover rounded-lg border border-gray-200" />
                    }
                    <button type="button" onClick={() => removeFile(i)}
                      className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-xs flex items-center justify-center leading-none">×</button>
                  </div>
                ))}
              </div>
            )}

            {/* Buttons: camera (mobile) + file picker */}
            <div className="flex gap-2">
              <button type="button" onClick={() => { if (fileRef.current) { fileRef.current.accept = 'image/*'; fileRef.current.setAttribute('capture', 'environment'); fileRef.current.click() } }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm border border-gray-300 text-gray-700 hover:bg-gray-50">
                📷 Take Photo
              </button>
              <button type="button" onClick={() => { if (fileRef.current) { fileRef.current.accept = 'image/*,application/pdf'; fileRef.current.removeAttribute('capture'); fileRef.current.click() } }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm border border-gray-300 text-gray-700 hover:bg-gray-50">
                📎 Attach File
              </button>
              <input ref={fileRef} type="file" multiple className="hidden"
                onChange={(e) => handleFiles(e.target.files)} />
            </div>
            <p className="text-xs text-gray-400 mt-1">Accepts images (JPG, PNG, HEIC) or PDF</p>
          </div>

          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
        <div className="p-5 border-t border-gray-100 flex justify-end gap-3">
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Cancel</button>
          <button type="button" onClick={submit} disabled={saving}
            className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60">
            {saving ? 'Saving…' : 'Save Expense'}
          </button>
        </div>
      </div>
    </div>
  )
}

function fmtCost(c: MaintenanceCompletion): number {
  if (c.total_cost != null) return c.total_cost
  const parts = c.parts.reduce((s, p) => s + (p.unit_cost ?? 0) * p.quantity, 0)
  const labor = (c as MaintenanceCompletion & { labor_cost?: number | null }).labor_cost ?? 0
  return parts + labor
}

function ImportModal({
  onClose, onImport,
}: { onClose: () => void; onImport: (items: MaintenanceCompletion[]) => Promise<void> }) {
  const [completions, setCompletions] = useState<MaintenanceCompletion[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api.fetchCompletions({ limit: 500 }).then((data) => {
      setCompletions(data.filter((c) => fmtCost(c) > 0))
      setLoading(false)
    })
  }, [])

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })
  }

  function toggleAll() {
    if (selected.size === completions.length) setSelected(new Set())
    else setSelected(new Set(completions.map((c) => c.id)))
  }

  async function doImport() {
    const items = completions.filter((c) => selected.has(c.id))
    if (!items.length) return
    setSaving(true)
    try { await onImport(items); onClose() }
    finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">Import from Activity Log</h2>
            <p className="text-xs text-gray-500 mt-0.5">Select completed tasks to add as expenses</p>
          </div>
          {completions.length > 0 && (
            <button type="button" onClick={toggleAll}
              className="text-xs text-brand-600 hover:text-brand-700 font-medium">
              {selected.size === completions.length ? 'Deselect all' : 'Select all'}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {loading ? (
            <p className="text-center py-8 text-gray-400 text-sm">Loading…</p>
          ) : completions.length === 0 ? (
            <p className="text-center py-8 text-gray-400 text-sm">No completed tasks with costs found.</p>
          ) : (
            completions.map((c) => {
              const cost = fmtCost(c)
              const checked = selected.has(c.id)
              return (
                <label key={c.id}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 cursor-pointer border transition-colors ${checked ? 'bg-brand-50 border-brand-300' : 'bg-gray-50 border-transparent hover:border-gray-200'}`}>
                  <input type="checkbox" checked={checked} onChange={() => toggle(c.id)}
                    className="w-4 h-4 accent-brand-600 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{c.title}</p>
                    <p className="text-xs text-gray-500">
                      {new Date(c.completed_date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                      {c.category ? ` · ${CATEGORY_LABELS[c.category as keyof typeof CATEGORY_LABELS] ?? c.category}` : ''}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-brand-700 shrink-0">${cost.toFixed(2)}</span>
                </label>
              )
            })
          )}
        </div>

        <div className="p-4 border-t border-gray-100 flex items-center justify-between gap-3">
          <span className="text-sm text-gray-500">
            {selected.size > 0 ? `${selected.size} selected · $${completions.filter((c) => selected.has(c.id)).reduce((s, c) => s + fmtCost(c), 0).toFixed(2)} total` : 'None selected'}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Cancel</button>
            <button type="button" onClick={doImport} disabled={saving || selected.size === 0}
              className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60">
              {saving ? 'Importing…' : `Import ${selected.size > 0 ? selected.size : ''}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Expenses() {
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Expense | null>(null)
  const [showImport, setShowImport] = useState(false)
  const [yearFilter, setYearFilter] = useState<number>(new Date().getFullYear())
  const [monthFilter, setMonthFilter] = useState<number>(0) // 0 = all months

  async function load() {
    try { setExpenses(await api.fetchExpenses({ limit: 500 })) }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  async function handleSave(form: ExpenseForm, files: File[]) {
    const payload = {
      description: form.description,
      amount: parseFloat(form.amount),
      category: form.category,
      expense_date: form.expense_date,
      vendor: form.vendor || undefined,
      notes: form.notes || undefined,
    }
    let expenseId: string
    if (editing) {
      await api.updateExpense(editing.id, payload)
      expenseId = editing.id
    } else {
      const created = await api.createExpense(payload)
      expenseId = created.id
    }
    for (const file of files) {
      try { await api.uploadExpenseReceipt(expenseId, file) } catch { /* skip failed uploads */ }
    }
    setShowModal(false); setEditing(null); load()
  }

  async function handleImport(items: MaintenanceCompletion[]) {
    for (const c of items) {
      const cost = fmtCost(c)
      if (cost <= 0) continue
      await api.createExpense({
        description: c.title,
        amount: cost,
        category: c.category ?? 'other',
        expense_date: c.completed_date,
        notes: `Imported from activity log`,
      })
    }
    load()
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this expense?')) return
    await api.deleteExpense(id); load()
  }

  const years = useMemo(() => {
    const s = new Set(expenses.map((e) => parseInt(e.expense_date.slice(0, 4))))
    s.add(new Date().getFullYear())
    return [...s].sort((a, b) => b - a)
  }, [expenses])

  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']

  const filtered = useMemo(() => {
    return expenses.filter((e) => {
      if (!e.expense_date.startsWith(String(yearFilter))) return false
      if (monthFilter > 0) {
        const m = parseInt(e.expense_date.slice(5, 7))
        if (m !== monthFilter) return false
      }
      return true
    })
  }, [expenses, yearFilter, monthFilter])

  const total = filtered.reduce((s, e) => s + e.amount, 0)

  const byCategory = useMemo(() => {
    const map: Record<string, number> = {}
    for (const e of filtered) {
      map[e.category] = (map[e.category] ?? 0) + e.amount
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1])
  }, [filtered])

  // Monthly breakdown for the selected year (only when showing full year)
  const byMonth = useMemo(() => {
    if (monthFilter !== 0) return []
    const map: Record<number, number> = {}
    for (const e of filtered) {
      const m = parseInt(e.expense_date.slice(5, 7))
      map[m] = (map[m] ?? 0) + e.amount
    }
    return Object.entries(map)
      .map(([m, amt]) => ({ month: parseInt(m), label: MONTHS[parseInt(m) - 1], amt }))
      .sort((a, b) => a.month - b.month)
  }, [filtered, monthFilter])

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>
  if (error) return <div className="text-center py-16 text-red-500">{error}</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Expenses</h1>
          <p className="text-sm text-gray-500 mt-0.5">Track all maintenance-related spending</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setShowImport(true)}
            className="px-4 py-2 bg-white border border-brand-300 hover:bg-brand-50 text-brand-700 text-sm font-medium rounded-lg">
            ↓ Import from Log
          </button>
          <button type="button" onClick={() => { setShowModal(true); setEditing(null) }}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">
            + Add Expense
          </button>
        </div>
      </div>

      {/* Year + Month filter */}
      <div className="flex items-center gap-3 flex-wrap">
        <select value={yearFilter} onChange={(e) => { setYearFilter(parseInt(e.target.value)); setMonthFilter(0) }}
          className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white">
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={monthFilter} onChange={(e) => setMonthFilter(parseInt(e.target.value))}
          className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white">
          <option value={0}>All Months</option>
          {MONTHS.map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
        </select>
        <div className="flex gap-4 text-sm">
          <span><span className="font-medium text-gray-700">{filtered.length}</span> <span className="text-gray-500">expenses</span></span>
          <span><span className="font-bold text-gray-900">${total.toFixed(2)}</span> <span className="text-gray-500">total</span></span>
        </div>
      </div>

      {/* Monthly breakdown (full year view) */}
      {byMonth.length > 1 && (
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-sm font-semibold text-gray-700 mb-3">{yearFilter} Monthly Breakdown</p>
          <div className="space-y-2">
            {byMonth.map(({ month, label, amt }) => {
              const pct = total > 0 ? (amt / total) * 100 : 0
              return (
                <button key={month} type="button"
                  onClick={() => setMonthFilter(monthFilter === month ? 0 : month)}
                  className={`w-full flex items-center gap-3 text-sm rounded-lg px-2 py-1.5 transition-colors ${monthFilter === month ? 'bg-brand-50 ring-1 ring-brand-300' : 'hover:bg-gray-50'}`}>
                  <span className="w-24 text-left text-gray-700 shrink-0">{label}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-2">
                    <div className="bg-brand-500 h-2 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="font-medium text-gray-900 w-16 text-right shrink-0">${amt.toFixed(2)}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Category breakdown */}
      {byCategory.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-sm font-semibold text-gray-700 mb-3">
            {monthFilter > 0 ? `${MONTHS[monthFilter - 1]} ${yearFilter}` : String(yearFilter)} by Category
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {byCategory.map(([cat, amt]) => (
              <div key={cat} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2 text-sm">
                <span className="text-gray-700 capitalize truncate">{CATEGORY_LABELS[cat as keyof typeof CATEGORY_LABELS] ?? cat.replace(/_/g, ' ')}</span>
                <span className="font-medium text-gray-900 shrink-0 ml-2">${amt.toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Expense list */}
      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg mb-1">No expenses for {monthFilter > 0 ? `${MONTHS[monthFilter - 1]} ${yearFilter}` : yearFilter}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((e) => (
            <div key={e.id} className="bg-white rounded-xl border border-gray-200 px-4 py-3 shadow-sm flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-medium text-gray-900 truncate">{e.description}</p>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 shrink-0">
                    {CATEGORY_LABELS[e.category as keyof typeof CATEGORY_LABELS] ?? e.category}
                  </span>
                  {e.utility_log_id && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 shrink-0">⚡ Utility</span>
                  )}
                  {e.campground_log_id && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 shrink-0">🏕️ Campground</span>
                  )}
                  {e.completion_id && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 shrink-0">🔧 Maintenance</span>
                  )}
                  {e.inventory_item_id && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 shrink-0">📦 Inventory</span>
                  )}
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  {fmtDate(e.expense_date)}{e.vendor ? ` · ${e.vendor}` : ''}{e.notes ? ` · ${e.notes}` : ''}
                </p>
                {e.receipts?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {e.receipts.map((r) => (
                      <a key={r.id} href={`/uploads/receipts/${r.filename}`} target="_blank" rel="noreferrer"
                        title={r.original_name}>
                        {r.mime_type?.startsWith('image/')
                          ? <img src={`/uploads/receipts/${r.filename}`} alt={r.original_name}
                              className="w-10 h-10 object-cover rounded border border-gray-200 hover:opacity-80" />
                          : <span className="flex items-center gap-1 text-xs bg-red-50 border border-red-200 rounded px-1.5 py-1 text-red-700 hover:bg-red-100">📄 {r.original_name}</span>
                        }
                      </a>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-base font-bold text-gray-900">${e.amount.toFixed(2)}</span>
                <button type="button" onClick={() => { setEditing(e); setShowModal(true) }}
                  className="text-xs font-medium text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-2.5 py-1 hover:bg-gray-50">Edit</button>
                <button type="button" onClick={() => handleDelete(e.id)}
                  className="text-xs font-medium text-red-500 hover:text-red-700 border border-red-300 rounded-lg px-2.5 py-1 hover:bg-red-50">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showImport && (
        <ImportModal
          onClose={() => setShowImport(false)}
          onImport={handleImport}
        />
      )}

      {(showModal || editing) && (
        <ExpenseModal
          initial={editing ? {
            description: editing.description, amount: String(editing.amount),
            category: editing.category, expense_date: editing.expense_date,
            vendor: editing.vendor ?? '', notes: editing.notes ?? '',
          } : undefined}
          existingReceipts={editing?.receipts}
          onClose={() => { setShowModal(false); setEditing(null) }}
          onSave={handleSave}
        />
      )}
    </div>
  )
}
