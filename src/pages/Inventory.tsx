import { useEffect, useMemo, useState } from 'react'
import * as api from '../api'
import ArchiveInventoryPrompt, { type ArchiveInventoryDecision } from '../components/ArchiveInventoryPrompt'
import InventoryExpensePrompt from '../components/InventoryExpensePrompt'
import type { InventoryExpenseTiming, InventoryItem, InventoryList, PartsCatalogItem } from '../types'
import { INVENTORY_EXPENSE_TIMING_LABELS, inventoryStatus, resolveInventoryPreviewImage } from '../types'
import type { InventoryExpenseDecision } from '../utils/inventoryExpense'

const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white'
const CUSTOM_KEY = '__custom__'

interface ItemForm {
  list_id: string
  catalog_part_id: string
  name: string
  part_number: string
  qty_on_hand: string
  qty_min: string
  qty_max: string
  unit: string
  notes: string
  expense_timing: InventoryExpenseTiming
}

interface PendingExpensePrompt {
  form: ItemForm
  qtyAdded: number
  itemName: string
  catalogPart?: PartsCatalogItem
  editingItem: InventoryItem | null
}

const DEFAULT_FORM: ItemForm = {
  list_id: '',
  catalog_part_id: '',
  name: '',
  part_number: '',
  qty_on_hand: '0',
  qty_min: '1',
  qty_max: '',
  unit: 'each',
  notes: '',
  expense_timing: 'on_use',
}

function StatusBadge({ item }: { item: InventoryItem }) {
  const status = inventoryStatus(item)
  if (status === 'low') {
    return (
      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-red-100 text-red-700">
        {item.qty_on_hand <= 0 ? 'Out of stock' : 'Reorder — below min'}
      </span>
    )
  }
  if (status === 'over') {
    return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">Over max</span>
  }
  return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-green-100 text-green-700">Stocked</span>
}

function ItemThumbnail({
  item,
  catalogParts,
  size = 'md',
}: {
  item: InventoryItem
  catalogParts: PartsCatalogItem[]
  size?: 'sm' | 'md'
}) {
  const dim = size === 'sm' ? 'w-10 h-10' : 'w-20 h-20'
  const icon = size === 'sm' ? 'text-lg' : 'text-2xl'
  const preview = resolveInventoryPreviewImage(item, catalogParts)
  const [broken, setBroken] = useState(false)

  return (
    <div className={`shrink-0 ${dim} rounded-lg border border-gray-100 bg-gray-50 overflow-hidden flex items-center justify-center`}>
      {preview && !broken ? (
        <img
          src={`/uploads/images/${preview}`}
          alt={item.name}
          className="w-full h-full object-contain"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className={`${icon} text-gray-300`} aria-hidden>📦</span>
      )}
    </div>
  )
}

function ListModal({
  editing,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: {
  editing?: InventoryList | null
  canDelete?: boolean
  onClose: () => void
  onSave: (name: string, description: string) => Promise<void>
  onDelete?: () => Promise<void>
}) {
  const [name, setName] = useState(editing?.name ?? '')
  const [description, setDescription] = useState(editing?.description ?? '')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  async function submit() {
    if (!name.trim()) { setErr('List name is required'); return }
    setSaving(true); setErr('')
    try {
      await onSave(name.trim(), description.trim())
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">{editing ? 'Edit List' : 'New Inventory List'}</h2>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">List Name *</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls}
              placeholder="e.g. RV Toolbox, Basement Storage, Engine Bay" autoFocus />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={inputCls}
              placeholder="Optional notes about this group" />
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <div className="flex justify-between gap-3 pt-2">
            {editing && canDelete && onDelete ? (
              <button type="button" onClick={async () => { await onDelete(); onClose() }}
                className="px-4 py-2 rounded-lg text-sm font-medium text-red-600 border border-red-200 hover:bg-red-50">
                Delete List
              </button>
            ) : <span />}
            <div className="flex gap-3">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Cancel</button>
              <button type="button" onClick={submit} disabled={saving}
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60">
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create List'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function ItemModal({
  initial,
  editing,
  lists,
  catalogParts,
  usedCatalogIds,
  onClose,
  onSave,
}: {
  initial?: ItemForm
  editing?: InventoryItem | null
  lists: InventoryList[]
  catalogParts: PartsCatalogItem[]
  usedCatalogIds: Set<string>
  onClose: () => void
  onSave: (form: ItemForm) => Promise<void>
}) {
  const [form, setForm] = useState<ItemForm>({
    ...DEFAULT_FORM,
    list_id: lists[0]?.id ?? '',
    ...initial,
  })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  function set(k: keyof ItemForm, v: string) {
    setForm((f) => {
      const next = { ...f, [k]: v }
      if (k === 'catalog_part_id' && v && v !== CUSTOM_KEY) {
        const cp = catalogParts.find((c) => c.id === v)
        if (cp) {
          next.name = cp.name
          next.part_number = cp.part_number ?? ''
          next.unit = cp.purchase_unit ?? 'each'
        }
      } else if (k === 'catalog_part_id' && v === CUSTOM_KEY) {
        next.name = ''
        next.part_number = ''
      }
      return next
    })
  }

  async function submit() {
    if (!form.list_id) { setErr('Select an inventory list'); return }
    if (!form.name.trim()) { setErr('Name is required'); return }
    const min = parseFloat(form.qty_min)
    const maxStr = form.qty_max.trim()
    const max = maxStr ? parseFloat(maxStr) : 0
    if (isNaN(min) || min < 0) { setErr('Min level must be 0 or greater'); return }
    if (maxStr && (isNaN(max) || max < min)) { setErr('Max level must be at least the minimum'); return }
    setSaving(true); setErr('')
    try {
      await onSave(form)
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error')
    } finally {
      setSaving(false)
    }
  }

  const catalogOptions = catalogParts.filter(
    (p) => !usedCatalogIds.has(p.id) || p.id === editing?.catalog_part_id
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">{editing ? 'Edit Inventory Item' : 'Add Inventory Item'}</h2>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Inventory List *</label>
            <select value={form.list_id} onChange={(e) => set('list_id', e.target.value)} className={inputCls}>
              <option value="">— Select a list —</option>
              {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Link to Parts Catalog</label>
            <select value={form.catalog_part_id} onChange={(e) => set('catalog_part_id', e.target.value)} className={inputCls}>
              <option value="">— Select a catalog part —</option>
              {catalogOptions.map((p) => (
                <option key={p.id} value={p.id}>{p.name}{p.part_number ? ` (#${p.part_number})` : ''}</option>
              ))}
              <option value={CUSTOM_KEY}>Custom (not in catalog)</option>
            </select>
            <p className="text-xs text-gray-500 mt-1">Link to a catalog part so activity log usage auto-updates stock.</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
            <input value={form.name} onChange={(e) => set('name', e.target.value)} className={inputCls}
              disabled={!!form.catalog_part_id && form.catalog_part_id !== CUSTOM_KEY} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Part Number</label>
            <input value={form.part_number} onChange={(e) => set('part_number', e.target.value)} className={inputCls}
              disabled={!!form.catalog_part_id && form.catalog_part_id !== CUSTOM_KEY} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">On Hand</label>
              <input type="number" min="0" step="any" value={form.qty_on_hand} onChange={(e) => set('qty_on_hand', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Min</label>
              <input type="number" min="0" step="any" value={form.qty_min} onChange={(e) => set('qty_min', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Max <span className="font-normal text-gray-400">(optional)</span></label>
              <input type="number" min="0" step="any" value={form.qty_max} onChange={(e) => set('qty_max', e.target.value)} className={inputCls} placeholder="No limit" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Unit</label>
            <input value={form.unit} onChange={(e) => set('unit', e.target.value)} className={inputCls} placeholder="each, box, ft…" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
            <textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} rows={2} className={inputCls} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Default expense timing</label>
            <select value={form.expense_timing} onChange={(e) => set('expense_timing', e.target.value)} className={inputCls}>
              <option value="on_use">{INVENTORY_EXPENSE_TIMING_LABELS.on_use}</option>
              <option value="on_purchase">{INVENTORY_EXPENSE_TIMING_LABELS.on_purchase}</option>
            </select>
            <p className="text-xs text-gray-500 mt-1">You&apos;ll be asked again when quantity increases.</p>
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Cancel</button>
            <button type="button" onClick={submit} disabled={saving}
              className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60">
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Item'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Inventory() {
  const [lists, setLists] = useState<InventoryList[]>([])
  const [items, setItems] = useState<InventoryItem[]>([])
  const [catalogParts, setCatalogParts] = useState<PartsCatalogItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedListId, setSelectedListId] = useState<string | null>(null)
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'archived'>('all')
  const [showItemModal, setShowItemModal] = useState(false)
  const [showListModal, setShowListModal] = useState(false)
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null)
  const [editingList, setEditingList] = useState<InventoryList | null>(null)
  const [expensePrompt, setExpensePrompt] = useState<PendingExpensePrompt | null>(null)
  const [archivePromptItem, setArchivePromptItem] = useState<InventoryItem | null>(null)
  const [archivedItems, setArchivedItems] = useState<InventoryItem[]>([])

  function withPreview(list: InventoryItem[], parts: PartsCatalogItem[]) {
    return list.map((item) => ({
      ...item,
      preview_image: resolveInventoryPreviewImage(item, parts),
    }))
  }

  async function load() {
    try {
      const [listData, parts, inv, archived] = await Promise.all([
        api.fetchInventoryLists(),
        api.fetchParts(),
        api.fetchInventory(selectedListId ?? undefined),
        api.fetchArchivedInventory(selectedListId ?? undefined),
      ])
      setLists(listData)
      setCatalogParts(parts)
      setItems(withPreview(inv, parts))
      setArchivedItems(withPreview(archived, parts))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [selectedListId])

  const lowStock = useMemo(() => items.filter((i) => inventoryStatus(i) === 'low'), [items])
  const usedCatalogIds = useMemo(() => {
    const scope = selectedListId
      ? items.filter((i) => i.list_id === selectedListId)
      : items
    return new Set(scope.filter((i) => i.catalog_part_id).map((i) => i.catalog_part_id as string))
  }, [items, selectedListId])

  const viewingArchive = stockFilter === 'archived'
  const visible = viewingArchive ? archivedItems : stockFilter === 'low' ? lowStock : items
  const activeList = lists.find((l) => l.id === selectedListId)

  function openAddItem() {
    setEditingItem(null)
    setShowItemModal(true)
  }

  function openEditItem(item: InventoryItem) {
    setEditingItem(item)
    setShowItemModal(true)
  }

  function openNewList() {
    setEditingList(null)
    setShowListModal(true)
  }

  function openEditList(list: InventoryList) {
    setEditingList(list)
    setShowListModal(true)
  }

  function formFromItem(item: InventoryItem): ItemForm {
    return {
      list_id: item.list_id ?? lists[0]?.id ?? '',
      catalog_part_id: item.catalog_part_id ?? CUSTOM_KEY,
      name: item.name,
      part_number: item.part_number ?? '',
      qty_on_hand: String(item.qty_on_hand),
      qty_min: String(item.qty_min),
      qty_max: item.qty_max > 0 ? String(item.qty_max) : '',
      unit: item.unit,
      notes: item.notes ?? '',
      expense_timing: item.expense_timing ?? 'on_use',
    }
  }

  function catalogPartForForm(form: ItemForm) {
    if (!form.catalog_part_id || form.catalog_part_id === CUSTOM_KEY) return undefined
    return catalogParts.find((p) => p.id === form.catalog_part_id)
  }

  function buildPayload(form: ItemForm, decision?: InventoryExpenseDecision) {
    return {
      list_id: form.list_id,
      catalog_part_id: form.catalog_part_id && form.catalog_part_id !== CUSTOM_KEY ? form.catalog_part_id : undefined,
      name: form.name.trim(),
      part_number: form.part_number.trim() || undefined,
      qty_on_hand: parseFloat(form.qty_on_hand) || 0,
      qty_min: parseFloat(form.qty_min) || 0,
      qty_max: form.qty_max.trim() ? parseFloat(form.qty_max) : 0,
      unit: form.unit.trim() || 'each',
      notes: form.notes.trim() || undefined,
      expense_timing: decision?.expense_timing ?? form.expense_timing,
      unit_cost: decision?.unit_cost ?? undefined,
    }
  }

  async function saveItemWithDecision(form: ItemForm, decision: InventoryExpenseDecision, qtyAdded: number) {
    const payload = buildPayload(form, decision)
    const item = editingItem
      ? await api.updateInventoryItem(editingItem.id, payload)
      : await api.createInventoryItem(payload)

    if (decision.expense_timing === 'on_purchase' && decision.expense && decision.expense.amount > 0) {
      await api.createExpense({
        description: `${form.name.trim()} (inventory purchase)`,
        amount: decision.expense.amount,
        category: 'other',
        expense_date: decision.expense.expense_date,
        vendor: decision.expense.vendor,
        inventory_item_id: item.id,
        notes: `Purchased ${qtyAdded} ${form.unit.trim() || 'each'}`,
      })
    }

    setShowItemModal(false)
    setEditingItem(null)
    setExpensePrompt(null)
    load()
  }

  async function handleSaveItem(form: ItemForm) {
    const newQty = parseFloat(form.qty_on_hand) || 0
    const oldQty = editingItem?.qty_on_hand ?? 0
    const qtyAdded = newQty - oldQty

    if (qtyAdded > 0) {
      setExpensePrompt({
        form,
        qtyAdded,
        itemName: form.name.trim(),
        catalogPart: catalogPartForForm(form),
        editingItem,
      })
      setShowItemModal(false)
      return
    }

    await saveItemWithDecision(form, {
      expense_timing: form.expense_timing,
      unit_cost: editingItem?.unit_cost ?? null,
    }, 0)
  }

  async function handleSaveList(name: string, description: string) {
    if (editingList) {
      await api.updateInventoryList(editingList.id, { name, description: description || undefined })
    } else {
      const created = await api.createInventoryList({ name, description: description || undefined })
      setSelectedListId(created.id)
    }
    setShowListModal(false)
    setEditingList(null)
    load()
  }

  async function handleDeleteList(list: InventoryList) {
    if (!confirm(`Delete "${list.name}" and all items in this list?`)) return
    try {
      await api.deleteInventoryList(list.id)
      if (selectedListId === list.id) setSelectedListId(null)
      load()
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not delete list')
    }
  }

  async function handleArchiveItem(item: InventoryItem, decision: ArchiveInventoryDecision) {
    if (decision.expense && decision.amount > 0) {
      await api.createExpense({
        description: `${item.name} (inventory archived)`,
        amount: decision.amount,
        category: 'other',
        expense_date: decision.expense_date,
        vendor: decision.vendor,
        inventory_item_id: item.id,
        notes: `Remaining ${item.qty_on_hand} ${item.unit} written off when archived`,
      })
    }
    await api.archiveInventoryItem(item.id)
    setArchivePromptItem(null)
    load()
  }

  async function handleDeleteArchivedItem(item: InventoryItem) {
    if (!confirm(`Permanently delete "${item.name}" from the archive? This cannot be undone.`)) return
    await api.deleteInventoryItem(item.id)
    load()
  }

  function fmtArchived(iso?: string | null) {
    if (!iso) return null
    const date = iso.includes('T') ? iso : iso.replace(' ', 'T')
    return new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  }

  async function restockToMax(item: InventoryItem) {
    if (!item.qty_max || item.qty_max <= 0) return
    const qtyAdded = item.qty_max - item.qty_on_hand
    if (qtyAdded <= 0) return
    setExpensePrompt({
      form: formFromItem({ ...item, qty_on_hand: item.qty_max }),
      qtyAdded,
      itemName: item.name,
      catalogPart: item.catalog_part_id ? catalogParts.find((p) => p.id === item.catalog_part_id) : undefined,
      editingItem: item,
    })
  }

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>
  if (error) return <div className="text-center py-16 text-red-500">{error}</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">📦 Inventory Tracker</h1>
          <p className="text-sm text-gray-500 mt-0.5">Organize stocked parts into lists — auto-updates when used in activities</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" onClick={openNewList}
            className="px-4 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-medium rounded-lg">
            + New List
          </button>
          {!viewingArchive && (
            <button type="button" onClick={openAddItem}
              className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">
              + Add Item
            </button>
          )}
        </div>
      </div>

      {/* List selector */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[220px] max-w-md">
          <label className="block text-sm font-medium text-gray-700 mb-1">Inventory List</label>
          <select
            value={selectedListId ?? ''}
            onChange={(e) => setSelectedListId(e.target.value || null)}
            className={inputCls}
          >
            <option value="">
              All Lists ({lists.reduce((n, l) => n + (l.item_count ?? 0), 0)} items)
            </option>
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name} ({list.item_count ?? 0} items{(list.low_count ?? 0) > 0 ? `, ${list.low_count} low` : ''})
              </option>
            ))}
          </select>
        </div>
        {activeList && (
          <button type="button" onClick={() => openEditList(activeList)}
            className="px-3 py-2 border border-gray-300 text-gray-600 hover:bg-gray-50 text-sm font-medium rounded-lg">
            Edit List
          </button>
        )}
      </div>

      {activeList?.description && (
        <p className="text-sm text-gray-600 bg-gray-50 rounded-lg px-4 py-2 border border-gray-100">{activeList.description}</p>
      )}

      {!viewingArchive && lowStock.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <p className="text-sm font-semibold text-red-800 mb-2">
            ⚠️ {lowStock.length} item{lowStock.length !== 1 ? 's' : ''} need reordering
            {activeList ? ` in ${activeList.name}` : ''}
          </p>
          <ul className="space-y-1.5">
            {lowStock.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 text-sm text-red-900 flex-wrap">
                <span className="flex items-center gap-2.5 min-w-0">
                  <ItemThumbnail item={item} catalogParts={catalogParts} size="sm" />
                  <span>
                    {!selectedListId && item.list_name && <span className="text-red-700/70">[{item.list_name}] </span>}
                    <strong>{item.name}</strong>
                    {item.part_number ? ` (#${item.part_number})` : ''}
                    {' — '}{item.qty_on_hand} {item.unit} on hand (min {item.qty_min})
                  </span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {item.purchase_url && (
                    <a href={item.purchase_url} target="_blank" rel="noopener noreferrer"
                      className="text-xs font-medium text-red-700 underline hover:text-red-900">Reorder</a>
                  )}
                  {item.qty_max > 0 && (
                    <button type="button" onClick={() => restockToMax(item)}
                      className="text-xs font-medium text-red-700 hover:text-red-900">Mark restocked</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex gap-2 flex-wrap">
        {(['all', 'low', 'archived'] as const).map((f) => (
          <button key={f} type="button" onClick={() => setStockFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              stockFilter === f ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}>
            {f === 'all' ? `All Items (${items.length})` : f === 'low' ? `Low Stock (${lowStock.length})` : `Archived (${archivedItems.length})`}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="text-center py-12 text-gray-400 bg-white rounded-xl border border-gray-200">
          <p className="text-lg mb-1">
            {stockFilter === 'low' ? 'Nothing low on stock' : stockFilter === 'archived' ? 'No archived items' : lists.length === 0 ? 'Create your first list' : 'No items in this list yet'}
          </p>
          <p className="text-sm">
            {stockFilter === 'low'
              ? 'All items are at or above their minimum.'
              : stockFilter === 'archived'
                ? 'Archived products are removed from inventory but stay here until you permanently delete them.'
                : 'Create a list, then add parts you want to keep on hand.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((item) => {
            const pct = item.qty_max > 0
              ? Math.min(100, (item.qty_on_hand / item.qty_max) * 100)
              : (inventoryStatus(item) === 'ok' ? 100 : item.qty_on_hand <= 0 ? 0 : 50)
            const barColor = inventoryStatus(item) === 'low' ? 'bg-red-500' : inventoryStatus(item) === 'over' ? 'bg-amber-500' : 'bg-green-500'
            return (
              <div key={item.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                <div className="flex gap-4">
                  <ItemThumbnail item={item} catalogParts={catalogParts} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-gray-900">{item.name}</h3>
                          {viewingArchive
                            ? <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-600">Archived{fmtArchived(item.archived_at) ? ` ${fmtArchived(item.archived_at)}` : ''}</span>
                            : <StatusBadge item={item} />}
                          {!viewingArchive && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                              {INVENTORY_EXPENSE_TIMING_LABELS[item.expense_timing ?? 'on_use']}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap mt-0.5">
                          {item.part_number && <p className="text-xs text-gray-500">#{item.part_number}</p>}
                          {!selectedListId && item.list_name && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{item.list_name}</span>
                          )}
                        </div>
                        {!viewingArchive && !item.catalog_part_id && (
                          <p className="text-xs text-amber-600 mt-1">Not linked to catalog — activity usage won&apos;t auto-deduct</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {!viewingArchive && item.purchase_url && inventoryStatus(item) === 'low' && (
                          <a href={item.purchase_url} target="_blank" rel="noopener noreferrer"
                            className="text-xs font-medium text-brand-600 hover:text-brand-700 px-2 py-1">Reorder ↗</a>
                        )}
                        {viewingArchive ? (
                          <button type="button" onClick={() => handleDeleteArchivedItem(item)} className="text-xs text-red-400 hover:text-red-600 px-2 py-1">Permanently Delete</button>
                        ) : (
                          <>
                            <button type="button" onClick={() => openEditItem(item)} className="text-xs text-gray-500 hover:text-brand-600 px-2 py-1">Edit</button>
                            <button type="button" onClick={() => setArchivePromptItem(item)} className="text-xs text-gray-500 hover:text-brand-600 px-2 py-1">Archive</button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span className="text-gray-700"><strong>{item.qty_on_hand}</strong> {item.unit} on hand</span>
                        <span className="text-xs text-gray-500">Min {item.qty_min}{item.qty_max > 0 ? ` · Max ${item.qty_max}` : ''}</span>
                      </div>
                      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    {item.notes && <p className="text-xs text-gray-500 mt-2">{item.notes}</p>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {showItemModal && (
        <ItemModal
          initial={editingItem ? formFromItem(editingItem) : selectedListId ? { list_id: selectedListId } as ItemForm : undefined}
          editing={editingItem}
          lists={lists}
          catalogParts={catalogParts}
          usedCatalogIds={usedCatalogIds}
          onClose={() => { setShowItemModal(false); setEditingItem(null) }}
          onSave={handleSaveItem}
        />
      )}

      {archivePromptItem && (
        <ArchiveInventoryPrompt
          itemName={archivePromptItem.name}
          qtyOnHand={archivePromptItem.qty_on_hand}
          unit={archivePromptItem.unit}
          catalogPart={archivePromptItem.catalog_part_id ? catalogParts.find((p) => p.id === archivePromptItem.catalog_part_id) : undefined}
          existingUnitCost={archivePromptItem.unit_cost ?? null}
          onCancel={() => setArchivePromptItem(null)}
          onConfirm={(decision) => handleArchiveItem(archivePromptItem, decision)}
        />
      )}

      {expensePrompt && (
        <InventoryExpensePrompt
          itemName={expensePrompt.itemName}
          qtyAdded={expensePrompt.qtyAdded}
          unit={expensePrompt.form.unit.trim() || 'each'}
          catalogPart={expensePrompt.catalogPart}
          existingUnitCost={expensePrompt.editingItem?.unit_cost ?? null}
          onCancel={() => {
            setExpensePrompt(null)
            if (expensePrompt.editingItem) {
              setEditingItem(expensePrompt.editingItem)
              setShowItemModal(true)
            }
          }}
          onConfirm={(decision) => saveItemWithDecision(expensePrompt.form, decision, expensePrompt.qtyAdded)}
        />
      )}

      {showListModal && (
        <ListModal
          editing={editingList}
          canDelete={lists.length > 1}
          onClose={() => { setShowListModal(false); setEditingList(null) }}
          onSave={handleSaveList}
          onDelete={editingList ? async () => { await handleDeleteList(editingList) } : undefined}
        />
      )}
    </div>
  )
}
