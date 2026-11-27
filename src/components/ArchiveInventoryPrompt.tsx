import { useMemo, useState } from 'react'
import { remainingInventoryValue, suggestInventoryUnitCost } from '../utils/inventoryExpense'

const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white'
const TODAY = new Date().toISOString().slice(0, 10)

export type ArchiveInventoryDecision =
  | { expense: false }
  | { expense: true; amount: number; vendor?: string; expense_date: string }

export default function ArchiveInventoryPrompt({
  itemName,
  qtyOnHand,
  unit,
  catalogPart,
  existingUnitCost,
  onConfirm,
  onCancel,
}: {
  itemName: string
  qtyOnHand: number
  unit: string
  catalogPart?: { last_purchase_price: number | null; purchase_quantity: number | null; supplier?: string | null } | null
  existingUnitCost?: number | null
  onConfirm: (decision: ArchiveInventoryDecision) => void
  onCancel: () => void
}) {
  const remaining = Math.max(0, qtyOnHand)
  const suggestedUnitCost = useMemo(
    () => suggestInventoryUnitCost(catalogPart, existingUnitCost),
    [catalogPart, existingUnitCost],
  )
  const suggestedValue = remainingInventoryValue(remaining, suggestedUnitCost)
  const [step, setStep] = useState<'choose' | 'expense'>('choose')
  const [amount, setAmount] = useState(suggestedValue != null ? suggestedValue.toFixed(2) : '')
  const [vendor, setVendor] = useState(catalogPart?.supplier ?? '')
  const [expenseDate, setExpenseDate] = useState(TODAY)

  function confirmExpense() {
    const purchaseAmount = parseFloat(amount)
    if (!Number.isFinite(purchaseAmount) || purchaseAmount <= 0) return
    onConfirm({
      expense: true,
      amount: purchaseAmount,
      vendor: vendor.trim() || undefined,
      expense_date: expenseDate,
    })
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="archive-inventory-prompt-title"
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b border-gray-100">
          <h2 id="archive-inventory-prompt-title" className="font-semibold text-gray-900">
            Archive this item?
          </h2>
        </div>

        {step === 'choose' ? (
          <div className="p-5 space-y-4">
            <p className="text-sm text-gray-600">
              <strong>{itemName}</strong> will be removed from your inventory tracker and moved to the archive.
            </p>
            {remaining > 0 ? (
              <p className="text-sm text-gray-600">
                You still have <strong>{remaining}</strong> {unit} on hand
                {suggestedValue != null ? <> worth about <strong>${suggestedValue.toFixed(2)}</strong></> : null}.
                Do you want to expense the remaining inventory?
              </p>
            ) : (
              <p className="text-sm text-gray-600">There is no remaining stock to expense.</p>
            )}
            {remaining > 0 && (
              <div className="grid gap-3">
                <button
                  type="button"
                  onClick={() => setStep('expense')}
                  className="text-left rounded-xl border border-gray-200 p-4 hover:border-brand-300 hover:bg-brand-50 transition-colors"
                >
                  <p className="font-semibold text-gray-900">Yes, expense remaining inventory</p>
                  <p className="text-sm text-gray-600 mt-1">Add an expense for the leftover stock, then archive the item.</p>
                </button>
                <button
                  type="button"
                  onClick={() => onConfirm({ expense: false })}
                  className="text-left rounded-xl border border-gray-200 p-4 hover:border-brand-300 hover:bg-brand-50 transition-colors"
                >
                  <p className="font-semibold text-gray-900">No, just archive it</p>
                  <p className="text-sm text-gray-600 mt-1">Move it to the archive without creating an expense.</p>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="p-5 space-y-4">
            <p className="text-sm text-gray-600">
              Record an expense for the remaining <strong>{remaining}</strong> {unit} of <strong>{itemName}</strong>.
            </p>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Expense amount *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Vendor</label>
              <input value={vendor} onChange={(e) => setVendor(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Expense date</label>
              <input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className={inputCls} />
            </div>
          </div>
        )}

        <div className="p-5 border-t border-gray-100 flex justify-between gap-3">
          {step === 'expense' ? (
            <button
              type="button"
              onClick={() => setStep('choose')}
              className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50"
            >
              Back
            </button>
          ) : (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50"
            >
              Cancel
            </button>
          )}
          {step === 'expense' ? (
            <button
              type="button"
              onClick={confirmExpense}
              disabled={!amount || parseFloat(amount) <= 0}
              className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60"
            >
              Expense &amp; Archive
            </button>
          ) : remaining <= 0 ? (
            <button
              type="button"
              onClick={() => onConfirm({ expense: false })}
              className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700"
            >
              Archive
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
