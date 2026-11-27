import * as api from '../api'
import type { MaintenanceCompletion } from '../types'

type CostLike = Pick<MaintenanceCompletion, 'total_cost' | 'labor_cost'> & {
  parts?: { unit_cost?: number | null; quantity: number }[]
}

export function computeCompletionCost(c: CostLike): number {
  const partsSum = (c.parts ?? []).reduce((s, p) => s + (p.unit_cost ?? 0) * p.quantity, 0)
  const labor = c.labor_cost ?? 0
  if (c.total_cost != null && c.total_cost > 0) return c.total_cost
  return partsSum + labor > 0 ? partsSum + labor : 0
}

export function computeCompletionExpenseAmount(c: MaintenanceCompletion): number {
  const total = computeCompletionCost(c)
  const inventoryTotal = (c.inventory_expenses ?? []).reduce((sum, e) => sum + (e.amount ?? 0), 0)
  return Math.max(0, total - inventoryTotal)
}

export async function createExpenseFromCompletion(c: MaintenanceCompletion) {
  const amount = computeCompletionExpenseAmount(c)
  if (!amount) return null
  return api.createExpense({
    description: c.title,
    amount,
    category: c.category ?? 'other',
    expense_date: c.completed_date,
    completion_id: c.id,
    notes: c.inventory_expenses?.length
      ? 'Imported from activity log (inventory parts expensed separately)'
      : 'Imported from activity log',
  })
}
