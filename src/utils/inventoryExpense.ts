import type { InventoryExpenseTiming, PartsCatalogItem } from '../types'
import { unitCost } from '../types'

export function suggestInventoryUnitCost(
  catalogPart?: Pick<PartsCatalogItem, 'last_purchase_price' | 'purchase_quantity'> | null,
  existingUnitCost?: number | null,
): number | null {
  if (existingUnitCost != null && existingUnitCost > 0) return existingUnitCost
  if (!catalogPart) return null
  return unitCost(catalogPart)
}

export function suggestInventoryPurchaseAmount(
  qtyAdded: number,
  unitCostValue: number | null,
): number | null {
  if (qtyAdded <= 0 || unitCostValue == null || unitCostValue <= 0) return null
  return qtyAdded * unitCostValue
}

export function remainingInventoryValue(
  qtyOnHand: number,
  unitCostValue: number | null,
): number | null {
  if (qtyOnHand <= 0 || unitCostValue == null || unitCostValue <= 0) return null
  return qtyOnHand * unitCostValue
}

export function inventoryExpenseTotal(
  expenses?: { amount: number }[] | null,
): number {
  return (expenses ?? []).reduce((sum, e) => sum + (e.amount ?? 0), 0)
}

export type InventoryExpenseDecision = {
  expense_timing: InventoryExpenseTiming
  unit_cost: number | null
  expense?: {
    amount: number
    vendor?: string
    expense_date: string
  }
}
