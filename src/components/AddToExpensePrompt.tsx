import { useState } from 'react'
import type { MaintenanceCompletion } from '../types'
import { CATEGORY_LABELS } from '../types'
import { computeCompletionExpenseAmount, createExpenseFromCompletion } from '../utils/completionExpense'

export default function AddToExpensePrompt({
  completion,
  onDone,
}: {
  completion: MaintenanceCompletion
  onDone: () => void
}) {
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const amount = computeCompletionExpenseAmount(completion)
  const inventoryExpenseTotal = (completion.inventory_expenses ?? []).reduce((sum, e) => sum + (e.amount ?? 0), 0)
  const categoryLabel = completion.category
    ? (CATEGORY_LABELS[completion.category as keyof typeof CATEGORY_LABELS] ?? completion.category)
    : 'Other'

  async function handleConfirm() {
    setSaving(true)
    setErr('')
    try {
      await createExpenseFromCompletion(completion)
      onDone()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to add expense')
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40"
      onClick={onDone}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-expense-prompt-title"
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b border-gray-100">
          <h2 id="add-expense-prompt-title" className="font-semibold text-gray-900">Add to Expenses?</h2>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-sm text-gray-600">
            This activity has a cost recorded. Would you like to add it to your expense tracker?
          </p>
          {inventoryExpenseTotal > 0 && (
            <p className="text-sm text-blue-700 bg-blue-50 rounded-lg px-3 py-2">
              ${inventoryExpenseTotal.toFixed(2)} was already expensed from inventory usage and is excluded below.
            </p>
          )}
          <div className="bg-gray-50 rounded-lg px-4 py-3 text-sm space-y-1">
            <p className="font-medium text-gray-900">{completion.title}</p>
            <p className="text-gray-500">{categoryLabel}</p>
            <p className="text-lg font-bold text-brand-700">${amount.toFixed(2)}</p>
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
        <div className="p-5 border-t border-gray-100 flex justify-end gap-3">
          <button
            type="button"
            onClick={onDone}
            disabled={saving}
            className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50 disabled:opacity-60"
          >
            Not Now
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving}
            className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60"
          >
            {saving ? 'Adding…' : 'Add to Expenses'}
          </button>
        </div>
      </div>
    </div>
  )
}
