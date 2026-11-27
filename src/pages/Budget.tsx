import { useEffect, useState, useCallback } from 'react'
import * as api from '../api'
import type { BudgetCategory, BudgetTransaction, Expense } from '../types'
import { CATEGORY_LABELS } from '../types'
import Modal, { Field, inputCls, btnPrimary, btnSecondary } from '../components/Modal'

const CAT_COLORS = ['#6366f1','#8b5cf6','#ec4899','#ef4444','#f97316','#eab308','#22c55e','#14b8a6','#3b82f6','#06b6d4']

function monthLabel(iso: string) {
  const [y, m] = iso.split('-')
  return new Date(parseInt(y), parseInt(m) - 1).toLocaleString(undefined, { month: 'long', year: 'numeric' })
}

function getMonthOptions() {
  const opts = []
  const now = new Date()
  for (let i = 0; i < 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    opts.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return opts
}

type TxnForm = { description: string; amount: string; type: 'income' | 'expense'; txn_date: string; category_id: string; vendor: string; notes: string }
const TODAY = new Date().toISOString().slice(0, 10)
const DEFAULT_TXN: TxnForm = { description: '', amount: '', type: 'expense', txn_date: TODAY, category_id: '', vendor: '', notes: '' }

const SOURCE_LABEL: Record<string, { label: string; cls: string }> = {
  utility:     { label: '⚡ Utility',     cls: 'bg-yellow-100 text-yellow-700' },
  campground:  { label: '🏕️ Campground', cls: 'bg-green-100 text-green-700'  },
  maintenance: { label: '🔧 Maintenance', cls: 'bg-blue-100 text-blue-700'   },
  manual:      { label: '✏️ Manual',      cls: 'bg-gray-100 text-gray-600'   },
}

function expenseSource(e: Expense) {
  if (e.utility_log_id)    return 'utility'
  if (e.campground_log_id) return 'campground'
  if (e.completion_id)     return 'maintenance'
  return 'manual'
}

export default function Budget() {
  const [categories, setCategories] = useState<BudgetCategory[]>([])
  const [transactions, setTransactions] = useState<BudgetTransaction[]>([])
  const [allExpenses, setAllExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [showTxnModal, setShowTxnModal] = useState(false)
  const [showCatModal, setShowCatModal] = useState(false)
  const [editTxn, setEditTxn] = useState<BudgetTransaction | null>(null)
  const [txnForm, setTxnForm] = useState<TxnForm>(DEFAULT_TXN)
  const [catName, setCatName] = useState('')
  const [catType, setCatType] = useState<'income' | 'expense'>('expense')
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState<'overview' | 'transactions' | 'expenses' | 'categories'>('overview')

  const load = useCallback(async () => {
    const [cats, txns, expenses] = await Promise.all([
      api.fetchBudgetCategories(),
      api.fetchBudgetTransactions({ month: selectedMonth }),
      api.fetchExpenses({ limit: 500 }),
    ])
    setCategories(cats)
    setTransactions(txns)
    // Filter expenses to selected month
    setAllExpenses(expenses.filter((e) => e.expense_date.startsWith(selectedMonth)))
    setLoading(false)
  }, [selectedMonth])

  useEffect(() => { load() }, [load])

  function setTF(k: keyof TxnForm, v: string) { setTxnForm((f) => ({ ...f, [k]: v })) }

  function openAddTxn() { setEditTxn(null); setTxnForm({ ...DEFAULT_TXN, txn_date: selectedMonth + '-01' }); setShowTxnModal(true) }
  function openEditTxn(t: BudgetTransaction) {
    setEditTxn(t)
    setTxnForm({ description: t.description, amount: String(t.amount), type: t.type, txn_date: t.txn_date, category_id: t.category_id ?? '', vendor: t.vendor ?? '', notes: t.notes ?? '' })
    setShowTxnModal(true)
  }

  async function saveTxn() {
    if (!txnForm.description.trim() || !txnForm.amount) return
    setSaving(true)
    const payload = { ...txnForm, amount: parseFloat(txnForm.amount), category_id: txnForm.category_id || undefined }
    if (editTxn) await api.updateBudgetTransaction(editTxn.id, payload)
    else await api.createBudgetTransaction(payload)
    setSaving(false); setShowTxnModal(false); load()
  }

  async function removeTxn(id: string) {
    if (!confirm('Delete transaction?')) return
    await api.deleteBudgetTransaction(id); load()
  }

  async function saveCat() {
    if (!catName.trim()) return
    await api.createBudgetCategory({ name: catName.trim(), type: catType, color: CAT_COLORS[categories.length % CAT_COLORS.length] })
    setCatName(''); setShowCatModal(false); load()
  }

  async function removeCat(id: string) {
    if (!confirm('Delete category? Transactions will remain.')) return
    await api.deleteBudgetCategory(id); load()
  }

  const income = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expense = allExpenses.reduce((s, e) => s + e.amount, 0)
  const net = income - expense

  const expenseByCategory = categories.filter((c) => c.type === 'expense').map((c) => {
    const total = transactions.filter((t) => t.category_id === c.id && t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    return { ...c, total }
  }).filter((c) => c.total > 0).sort((a, b) => b.total - a.total)

  // Expenses grouped by source category for overview
  const expensesBySource = Object.entries(
    allExpenses.reduce((map, e) => {
      const src = expenseSource(e)
      map[src] = (map[src] ?? 0) + e.amount
      return map
    }, {} as Record<string, number>)
  ).sort((a, b) => b[1] - a[1])

  const monthOpts = getMonthOptions()

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-gray-900">💰 Budget & Finances</h1>
        <div className="flex items-center gap-3 flex-wrap">
          <select value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-400">
            {monthOpts.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <button onClick={openAddTxn} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">+ Add Transaction</button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Income', value: income, color: 'text-blue-600', bg: 'bg-blue-50 border-blue-200' },
          { label: 'Expenses', value: expense, color: 'text-red-600', bg: 'bg-red-50 border-red-200' },
          { label: 'Net', value: net, color: net >= 0 ? 'text-blue-600' : 'text-red-600', bg: 'bg-white border-gray-200' },
        ].map((s) => (
          <div key={s.label} className={`rounded-xl border p-4 text-center ${s.bg}`}>
            <p className="text-xs text-gray-500 mb-1">{s.label}</p>
            <p className={`text-xl font-bold ${s.color}`}>{net < 0 && s.label === 'Net' ? '-' : ''}${Math.abs(s.value).toFixed(2)}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 flex-wrap">
        {(['overview', 'expenses', 'transactions', 'categories'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium capitalize border-b-2 transition-colors ${tab === t ? 'border-brand-600 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {t === 'expenses' ? `All Expenses${allExpenses.length > 0 ? ` (${allExpenses.length})` : ''}` : t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-4">
          {allExpenses.length === 0 ? (
            <p className="text-sm text-gray-400">No expenses for {monthLabel(selectedMonth)}.</p>
          ) : (
            <>
              {/* Breakdown by source */}
              <div className="bg-white rounded-xl border border-gray-200 p-4">
                <p className="text-sm font-semibold text-gray-700 mb-3">Expenses by Source</p>
                <div className="space-y-2">
                  {expensesBySource.map(([src, amt]) => {
                    const info = SOURCE_LABEL[src] ?? SOURCE_LABEL.manual
                    const pct = expense > 0 ? (amt / expense) * 100 : 0
                    return (
                      <div key={src} className="flex items-center gap-3">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 w-28 text-center ${info.cls}`}>{info.label}</span>
                        <div className="flex-1 bg-gray-100 rounded-full h-2">
                          <div className="bg-brand-500 h-2 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-sm font-bold text-gray-900 w-16 text-right">${amt.toFixed(2)}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
              {/* Budget category breakdown (manual transactions) */}
              {expenseByCategory.length > 0 && (
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-sm font-semibold text-gray-700 mb-3">Budget Categories</p>
                  <div className="space-y-2">
                    {expenseByCategory.map((c) => (
                      <div key={c.id} className="flex items-center gap-3 p-2">
                        <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.color ?? '#6366f1' }} />
                        <span className="text-sm flex-1 font-medium text-gray-700">{c.name}</span>
                        <span className="text-sm font-bold text-gray-900">${c.total.toFixed(2)}</span>
                        <div className="w-32 bg-gray-100 rounded-full h-2 overflow-hidden">
                          <div className="h-2 rounded-full" style={{ background: c.color ?? '#6366f1', width: `${Math.min(100, (c.total / expense) * 100)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'expenses' && (
        <div className="space-y-2">
          {allExpenses.length === 0 ? (
            <p className="text-sm text-gray-400">No expenses for {monthLabel(selectedMonth)}.</p>
          ) : (
            allExpenses.map((e) => {
              const src = expenseSource(e)
              const info = SOURCE_LABEL[src] ?? SOURCE_LABEL.manual
              return (
                <div key={e.id} className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-gray-900 truncate">{e.description}</p>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${info.cls}`}>{info.label}</span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {e.expense_date}{e.vendor ? ` · ${e.vendor}` : ''}
                      {' · '}{CATEGORY_LABELS[e.category as keyof typeof CATEGORY_LABELS] ?? e.category}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-red-600 shrink-0">-${e.amount.toFixed(2)}</span>
                  <button
                    onClick={async () => {
                      if (!confirm('Delete this expense?')) return
                      await api.deleteExpense(e.id)
                      load()
                    }}
                    className="text-xs font-medium text-red-500 hover:text-red-700 border border-red-300 rounded-lg px-2.5 py-1 hover:bg-red-50 shrink-0">
                    Delete
                  </button>
                </div>
              )
            })
          )}
        </div>
      )}

      {tab === 'transactions' && (
        <div className="space-y-2">
          {transactions.length === 0 ? (
            <p className="text-sm text-gray-400">No transactions for {monthLabel(selectedMonth)}.</p>
          ) : (
            transactions.map((t) => {
              const cat = categories.find((c) => c.id === t.category_id)
              return (
                <div key={t.id} className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3">
                  {cat && <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: cat.color ?? '#6366f1' }} />}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{t.description}</p>
                    <p className="text-xs text-gray-500">{t.txn_date}{cat ? ` · ${cat.name}` : ''}{t.vendor ? ` · ${t.vendor}` : ''}</p>
                  </div>
                  <span className={`text-sm font-bold shrink-0 ${t.type === 'income' ? 'text-blue-600' : 'text-red-600'}`}>
                    {t.type === 'income' ? '+' : '-'}${t.amount.toFixed(2)}
                  </span>
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => openEditTxn(t)} className="text-xs text-gray-500 hover:text-gray-700">Edit</button>
                    <button onClick={() => removeTxn(t.id)} className="text-xs text-red-500 hover:text-red-700">Del</button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {tab === 'categories' && (
        <div className="space-y-4">
          <button onClick={() => setShowCatModal(true)} className="text-sm font-medium text-brand-600 hover:text-brand-700">+ Add Category</button>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {categories.map((c) => (
              <div key={c.id} className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3">
                <div className="w-3 h-3 rounded-full shrink-0" style={{ background: c.color ?? '#6366f1' }} />
                <span className="text-sm flex-1 font-medium text-gray-700">{c.name}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${c.type === 'income' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'}`}>{c.type}</span>
                <button onClick={() => removeCat(c.id)} className="text-xs text-red-500 hover:text-red-700 ml-1">×</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {showTxnModal && (
        <Modal title={editTxn ? 'Edit Transaction' : 'Add Transaction'} onClose={() => setShowTxnModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowTxnModal(false)}>Cancel</button><button className={btnPrimary} onClick={saveTxn} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></>}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Field label="Description *"><input value={txnForm.description} onChange={(e) => setTF('description', e.target.value)} className={inputCls} placeholder="e.g. Campground fee, fuel…" /></Field>
            </div>
            <Field label="Amount ($) *"><input type="number" min="0" step="0.01" value={txnForm.amount} onChange={(e) => setTF('amount', e.target.value)} className={inputCls} /></Field>
            <Field label="Type">
              <select value={txnForm.type} onChange={(e) => setTF('type', e.target.value)} className={inputCls}>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </Field>
            <Field label="Date *"><input type="date" value={txnForm.txn_date} onChange={(e) => setTF('txn_date', e.target.value)} className={inputCls} /></Field>
            <Field label="Category">
              <select value={txnForm.category_id} onChange={(e) => setTF('category_id', e.target.value)} className={inputCls}>
                <option value="">— None —</option>
                {categories.filter((c) => c.type === txnForm.type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Vendor"><input value={txnForm.vendor} onChange={(e) => setTF('vendor', e.target.value)} className={inputCls} /></Field>
          <Field label="Notes"><textarea value={txnForm.notes} onChange={(e) => setTF('notes', e.target.value)} rows={2} className={inputCls + ' resize-none'} /></Field>
        </Modal>
      )}

      {showCatModal && (
        <Modal title="Add Budget Category" onClose={() => setShowCatModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowCatModal(false)}>Cancel</button><button className={btnPrimary} onClick={saveCat}>Save</button></>}>
          <Field label="Category Name"><input value={catName} onChange={(e) => setCatName(e.target.value)} className={inputCls} placeholder="e.g. Fuel, Groceries, Rent…" /></Field>
          <Field label="Type">
            <select value={catType} onChange={(e) => setCatType(e.target.value as 'income' | 'expense')} className={inputCls}>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </Field>
        </Modal>
      )}
    </div>
  )
}
