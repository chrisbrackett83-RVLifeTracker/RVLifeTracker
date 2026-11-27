import { useEffect, useMemo, useState } from 'react'
import * as api from '../api'
import type { WishList, WishListItem, WishListPriority, WishListType } from '../types'
import { WISH_LIST_PRIORITY_LABELS, WISH_LIST_TYPE_LABELS } from '../types'

const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white'

const WISH_TYPES = Object.keys(WISH_LIST_TYPE_LABELS) as WishListType[]
const PRIORITIES = Object.keys(WISH_LIST_PRIORITY_LABELS) as WishListPriority[]

interface ListForm {
  name: string
  list_type: WishListType
  description: string
}

interface ItemForm {
  list_id: string
  title: string
  description: string
  url: string
  location: string
  estimated_cost: string
  priority: WishListPriority
  notes: string
}

const DEFAULT_LIST: ListForm = { name: '', list_type: 'other', description: '' }
const DEFAULT_ITEM: ItemForm = {
  list_id: '',
  title: '',
  description: '',
  url: '',
  location: '',
  estimated_cost: '',
  priority: 'normal',
  notes: '',
}

function PriorityBadge({ priority }: { priority: WishListPriority }) {
  const cls =
    priority === 'high'
      ? 'bg-amber-100 text-amber-800'
      : priority === 'low'
        ? 'bg-gray-100 text-gray-600'
        : 'bg-blue-50 text-blue-700'
  return (
    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${cls}`}>
      {WISH_LIST_PRIORITY_LABELS[priority]}
    </span>
  )
}

function ListModal({
  editing,
  onClose,
  onSave,
  onDelete,
}: {
  editing?: WishList | null
  onClose: () => void
  onSave: (form: ListForm) => Promise<void>
  onDelete?: () => Promise<void>
}) {
  const [form, setForm] = useState<ListForm>(
    editing
      ? { name: editing.name, list_type: editing.list_type, description: editing.description ?? '' }
      : DEFAULT_LIST,
  )
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  async function submit() {
    if (!form.name.trim()) { setErr('List name is required'); return }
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">{editing ? 'Edit Wish List' : 'New Wish List'}</h2>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">List name *</label>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={inputCls} placeholder="e.g. Dream Campgrounds" autoFocus />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">List type</label>
            <select value={form.list_type} onChange={(e) => setForm((f) => ({ ...f, list_type: e.target.value as WishListType }))} className={inputCls}>
              {WISH_TYPES.map((t) => (
                <option key={t} value={t}>{WISH_LIST_TYPE_LABELS[t]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={2} className={inputCls} placeholder="Optional notes about this list" />
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <div className="flex justify-between gap-3 pt-2">
            {editing && onDelete ? (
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
  onClose,
  onSave,
}: {
  initial?: Partial<ItemForm>
  editing?: WishListItem | null
  lists: WishList[]
  onClose: () => void
  onSave: (form: ItemForm) => Promise<void>
}) {
  const [form, setForm] = useState<ItemForm>({
    ...DEFAULT_ITEM,
    list_id: lists[0]?.id ?? '',
    ...initial,
    ...(editing
      ? {
          list_id: editing.list_id,
          title: editing.title,
          description: editing.description ?? '',
          url: editing.url ?? '',
          location: editing.location ?? '',
          estimated_cost: editing.estimated_cost != null ? String(editing.estimated_cost) : '',
          priority: editing.priority,
          notes: editing.notes ?? '',
        }
      : {}),
  })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  function set<K extends keyof ItemForm>(k: K, v: ItemForm[K]) {
    setForm((f) => ({ ...f, [k]: v }))
  }

  async function submit() {
    if (!form.list_id) { setErr('Select a wish list'); return }
    if (!form.title.trim()) { setErr('Title is required'); return }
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">{editing ? 'Edit Wish' : 'Add to Wish List'}</h2>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Wish list *</label>
            <select value={form.list_id} onChange={(e) => set('list_id', e.target.value)} className={inputCls}>
              <option value="">— Select a list —</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>{l.name} ({WISH_LIST_TYPE_LABELS[l.list_type]})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
            <input value={form.title} onChange={(e) => set('title', e.target.value)} className={inputCls} placeholder="What are you wishing for?" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea value={form.description} onChange={(e) => set('description', e.target.value)} rows={2} className={inputCls} />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Location</label>
              <input value={form.location} onChange={(e) => set('location', e.target.value)} className={inputCls} placeholder="City, campground, route…" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Est. cost</label>
              <input type="number" min="0" step="0.01" value={form.estimated_cost} onChange={(e) => set('estimated_cost', e.target.value)} className={inputCls} placeholder="Optional" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Link</label>
            <input type="url" value={form.url} onChange={(e) => set('url', e.target.value)} className={inputCls} placeholder="https://…" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Priority</label>
            <select value={form.priority} onChange={(e) => set('priority', e.target.value as WishListPriority)} className={inputCls}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{WISH_LIST_PRIORITY_LABELS[p]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
            <textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} rows={2} className={inputCls} />
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Cancel</button>
            <button type="button" onClick={submit} disabled={saving}
              className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60">
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Wish'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function WishListPage() {
  const [lists, setLists] = useState<WishList[]>([])
  const [items, setItems] = useState<WishListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedListId, setSelectedListId] = useState<string | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [showListModal, setShowListModal] = useState(false)
  const [showItemModal, setShowItemModal] = useState(false)
  const [editingList, setEditingList] = useState<WishList | null>(null)
  const [editingItem, setEditingItem] = useState<WishListItem | null>(null)

  async function load() {
    try {
      const [listData, itemData] = await Promise.all([
        api.fetchWishLists(),
        api.fetchWishListItems(selectedListId ?? undefined),
      ])
      setLists(listData)
      setItems(itemData)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load wish lists')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [selectedListId])

  const activeList = lists.find((l) => l.id === selectedListId)
  const visibleItems = useMemo(() => {
    if (showDone) return items
    return items.filter((i) => !i.is_done)
  }, [items, showDone])

  async function handleSaveList(form: ListForm) {
    const payload = {
      name: form.name.trim(),
      list_type: form.list_type,
      description: form.description.trim() || undefined,
    }
    if (editingList) {
      await api.updateWishList(editingList.id, payload)
    } else {
      const created = await api.createWishList(payload)
      setSelectedListId(created.id)
    }
    setEditingList(null)
    load()
  }

  async function handleDeleteList() {
    if (!editingList) return
    if (!confirm(`Delete "${editingList.name}" and all wishes in it?`)) return
    await api.deleteWishList(editingList.id)
    if (selectedListId === editingList.id) setSelectedListId(null)
    setEditingList(null)
    load()
  }

  async function handleSaveItem(form: ItemForm) {
    const payload = {
      list_id: form.list_id,
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      url: form.url.trim() || undefined,
      location: form.location.trim() || undefined,
      estimated_cost: form.estimated_cost.trim() ? parseFloat(form.estimated_cost) : undefined,
      priority: form.priority,
      notes: form.notes.trim() || undefined,
    }
    if (editingItem) await api.updateWishListItem(editingItem.id, payload)
    else await api.createWishListItem(payload)
    setEditingItem(null)
    load()
  }

  async function toggleDone(item: WishListItem) {
    await api.updateWishListItem(item.id, { is_done: !item.is_done })
    load()
  }

  async function handleDeleteItem(id: string) {
    if (!confirm('Remove this wish?')) return
    await api.deleteWishListItem(id)
    load()
  }

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>
  if (error) return <div className="text-center py-16 text-red-500">{error}</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">⭐ Wish List</h1>
          <p className="text-sm text-gray-500 mt-0.5">Track RV gear, campgrounds, trips, and anything you&apos;re hoping for</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" onClick={() => { setEditingList(null); setShowListModal(true) }}
            className="px-4 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-medium rounded-lg">
            + New List
          </button>
          <button type="button" onClick={() => { setEditingItem(null); setShowItemModal(true) }}
            disabled={lists.length === 0}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg">
            + Add Wish
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[220px] max-w-md">
          <label className="block text-sm font-medium text-gray-700 mb-1">Wish list</label>
          <select value={selectedListId ?? ''} onChange={(e) => setSelectedListId(e.target.value || null)} className={inputCls}>
            <option value="">All lists ({items.length} wishes)</option>
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name} — {WISH_LIST_TYPE_LABELS[list.list_type]} ({list.open_count ?? 0} open)
              </option>
            ))}
          </select>
        </div>
        {activeList && (
          <button type="button" onClick={() => { setEditingList(activeList); setShowListModal(true) }}
            className="px-3 py-2 border border-gray-300 text-gray-600 hover:bg-gray-50 text-sm font-medium rounded-lg">
            Edit List
          </button>
        )}
      </div>

      {activeList?.description && (
        <p className="text-sm text-gray-600 bg-gray-50 rounded-lg px-4 py-2 border border-gray-100">{activeList.description}</p>
      )}

      {lists.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {lists.map((list) => (
            <button
              key={list.id}
              type="button"
              onClick={() => setSelectedListId(list.id === selectedListId ? null : list.id)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                selectedListId === list.id
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {list.name}
              <span className="opacity-75 ml-1">· {WISH_LIST_TYPE_LABELS[list.list_type]}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <button type="button" onClick={() => setShowDone(false)}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium ${!showDone ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}>
          Open wishes
        </button>
        <button type="button" onClick={() => setShowDone(true)}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium ${showDone ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}>
          Include completed
        </button>
      </div>

      {lists.length === 0 ? (
        <div className="text-center py-12 text-gray-400 bg-white rounded-xl border border-gray-200">
          <p className="text-lg mb-1">Create your first wish list</p>
          <p className="text-sm">Organize RV items, campgrounds, trips, or anything else you&apos;re planning for.</p>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="text-center py-12 text-gray-400 bg-white rounded-xl border border-gray-200">
          <p className="text-lg mb-1">{showDone ? 'No wishes yet' : 'No open wishes'}</p>
          <p className="text-sm">Add something you&apos;re hoping to get, visit, or do on the road.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className={`bg-white rounded-xl border border-gray-200 p-4 shadow-sm ${item.is_done ? 'opacity-70' : ''}`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={!!item.is_done}
                  onChange={() => toggleDone(item)}
                  className="mt-1.5 w-4 h-4 rounded border-gray-300 text-brand-600 focus:ring-brand-400"
                  aria-label={`Mark ${item.title} done`}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className={`font-semibold text-gray-900 ${item.is_done ? 'line-through text-gray-500' : ''}`}>{item.title}</h3>
                        <PriorityBadge priority={item.priority} />
                      </div>
                      <div className="flex items-center gap-2 flex-wrap mt-0.5">
                        {!selectedListId && item.list_name && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{item.list_name}</span>
                        )}
                        {item.list_type && (
                          <span className="text-xs text-gray-500">{WISH_LIST_TYPE_LABELS[item.list_type]}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.estimated_cost != null && item.estimated_cost > 0 && (
                        <span className="text-sm font-medium text-gray-700">${item.estimated_cost.toFixed(2)}</span>
                      )}
                      <button type="button" onClick={() => { setEditingItem(item); setShowItemModal(true) }} className="text-xs text-gray-500 hover:text-brand-600 px-2 py-1">Edit</button>
                      <button type="button" onClick={() => handleDeleteItem(item.id)} className="text-xs text-red-400 hover:text-red-600 px-2 py-1">Delete</button>
                    </div>
                  </div>
                  {item.description && <p className="text-sm text-gray-600 mt-2">{item.description}</p>}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-gray-500">
                    {item.location && <span>📍 {item.location}</span>}
                    {item.url && (
                      <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline">
                        View link ↗
                      </a>
                    )}
                    {item.notes && <span className="italic">{item.notes}</span>}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showListModal && (
        <ListModal
          editing={editingList}
          onClose={() => { setShowListModal(false); setEditingList(null) }}
          onSave={handleSaveList}
          onDelete={editingList ? handleDeleteList : undefined}
        />
      )}

      {showItemModal && (
        <ItemModal
          initial={selectedListId ? { list_id: selectedListId } : undefined}
          editing={editingItem}
          lists={lists}
          onClose={() => { setShowItemModal(false); setEditingItem(null) }}
          onSave={handleSaveItem}
        />
      )}
    </div>
  )
}
