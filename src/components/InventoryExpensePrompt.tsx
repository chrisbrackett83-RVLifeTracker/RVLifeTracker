import { useMemo, useState } from 'react'
import type { InventoryExpenseTiming } from '../types'
import { INVENTORY_EXPENSE_TIMING_LABELS } from '../types'
import type { InventoryExpenseDecision } from '../utils/inventoryExpense'
import { suggestInventoryPurchaseAmount, suggestInventoryUnitCost } from '../utils/inventoryExpense'

const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white'
const TODAY = new Date().toISOString().slice(0, 10)

export default function InventoryExpensePrompt({
  itemName,
  qtyAdded,
  unit,
  catalogPart,
  existingUnitCost,
  onConfirm,
  onCancel,
}: {
  itemName: string
  qtyAdded: number
  unit: string
  catalogPart?: { last_purchase_price: number | null; purchase_quantity: number | null; supplier?: string | null } | null
  existingUnitCost?: number | null
  onConfirm: (decision: InventoryExpenseDecision) => void
  onCancel: () => void
}) {
  const suggestedUnitCost = useMemo(
    () => suggestInventoryUnitCost(catalogPart, existingUnitCost),
    [catalogPart, existingUnitCost],
  )
  const [step, setStep] = useState<'timing' | 'purchase'>('timing')
  const [unitCostInput, setUnitCostInput] = useState(
    suggestedUnitCost != null ? String(suggestedUnitCost) : '',
  )
  const [amount, setAmount] = useState(() => {
    const suggested = suggestInventoryPurchaseAmount(qtyAdded, suggestedUnitCost)
    return suggested != null ? suggested.toFixed(2) : ''
  })
  const [vendor, setVendor] = useState(catalogPart?.supplier ?? '')
  const [expenseDate, setExpenseDate] = useState(TODAY)

  function parsedUnitCost(): number | null {
    const value = parseFloat(unitCostInput)
    return Number.isFinite(value) && value > 0 ? value : null
  }

  function chooseTiming(next: InventoryExpenseTiming) {
    if (next === 'on_purchase') {
      setStep('purchase')
      const unitCostValue = parsedUnitCost() ?? suggestedUnitCost
      const suggested = suggestInventoryPurchaseAmount(qtyAdded, unitCostValue)
      if (suggested != null) setAmount(suggested.toFixed(2))
      return
    }
    onConfirm({
      expense_timing: 'on_use',
      unit_cost: parsedUnitCost() ?? suggestedUnitCost,
    })
  }

  function confirmPurchase() {
    const purchaseAmount = parseFloat(amount)
    if (!Number.isFinite(purchaseAmount) || purchaseAmount <= 0) return
    onConfirm({
      expense_timing: 'on_purchase',
      unit_cost: parsedUnitCost() ?? (purchaseAmount / qtyAdded),
      expense: {
        amount: purchaseAmount,
        vendor: vendor.trim() || undefined,
        expense_date: expenseDate,
      },
    })
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-expense-prompt-title"
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b border-gray-100">
          <h2 id="inventory-expense-prompt-title" className="font-semibold text-gray-900">
            How should this be expensed?
          </h2>
        </div>

        {step === 'timing' ? (
          <div className="p-5 space-y-4">
            <p className="text-sm text-gray-600">
              You added <strong>{qtyAdded}</strong> {unit} of <strong>{itemName}</strong>.
              Choose when this should hit your expense tracker.
            </p>
            <div className="grid gap-3">
              <button
                type="button"
                onClick={() => chooseTiming('on_purchase')}
                className="text-left rounded-xl border border-gray-200 p-4 hover:border-brand-300 hover:bg-brand-50 transition-colors"
              >
                <p className="font-semibold text-gray-900">{INVENTORY_EXPENSE_TIMING_LABELS.on_purchase}</p>
                <p className="text-sm text-gray-600 mt-1">Record the purchase cost now, even if you use the item over time.</p>
              </button>
              <button
                type="button"
                onClick={() => chooseTiming('on_use')}
                className="text-left rounded-xl border border-gray-200 p-4 hover:border-brand-300 hover:bg-brand-50 transition-colors"
              >
                <p className="font-semibold text-gray-900">{INVENTORY_EXPENSE_TIMING_LABELS.on_use}</p>
                <p className="text-sm text-gray-600 mt-1">Wait until the item is used in an activity before creating an expense.</p>
              </button>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Unit cost <span className="font-normal text-gray-400">(optional, for later use)</span>
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={unitCostInput}
                onChange={(e) => setUnitCostInput(e.target.value)}
                className={inputCls}
                placeholder="Cost per unit"
              />
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            <p className="text-sm text-gray-600">
              Add a purchase expense for <strong>{qtyAdded}</strong> {unit} of <strong>{itemName}</strong>.
            </p>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Purchase amount *</label>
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
              <label className="block text-sm font-medium text-gray-700 mb-1">Purchase date</label>
              <input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className={inputCls} />
            </div>
          </div>
        )}

        <div className="p-5 border-t border-gray-100 flex justify-between gap-3">
          {step === 'purchase' ? (
            <button
              type="button"
              onClick={() => setStep('timing')}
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
          {step === 'purchase' && (
            <button
              type="button"
              onClick={confirmPurchase}
              disabled={!amount || parseFloat(amount) <= 0}
              className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60"
            >
              Save &amp; Add Expense
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
