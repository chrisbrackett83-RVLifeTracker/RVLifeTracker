import { useEffect, useState, useRef } from 'react'
import * as api from '../api'
import type { PartsCatalogItem, PartCategory, PartFile } from '../types'
import { CATEGORY_LABELS, unitCost } from '../types'

interface PartForm {
  name: string; part_number: string; description: string; category: string
  supplier: string; last_purchase_price: string
  purchase_quantity: string; purchase_unit: string
  purchase_url: string; notes: string
}

const DEFAULT: PartForm = {
  name: '', part_number: '', description: '', category: 'other',
  supplier: '', last_purchase_price: '',
  purchase_quantity: '1', purchase_unit: 'each',
  purchase_url: '', notes: '',
}

const COMMON_UNITS = ['each', 'oz', 'fl oz', 'gallon', 'qt', 'lb', 'gram', 'kg', 'ft', 'in', 'yd', 'ml', 'liter', 'sq ft', 'roll', 'tube', 'bag', 'pair', 'set']

const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white'

const ADD_NEW_KEY = '__add_new__'

function PartModal({ initial, partId: initialPartId, allCategories, onAddCategory, onClose, onSave }: {
  initial?: PartForm
  partId?: string
  allCategories: string[]
  onAddCategory: (name: string) => Promise<string>
  onClose: () => void
  onSave: (f: PartForm) => Promise<PartsCatalogItem | void>
}) {
  const [form, setForm] = useState<PartForm>({ ...DEFAULT, ...initial })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [savedId, setSavedId] = useState<string | undefined>(initialPartId)
  const [addingCat, setAddingCat] = useState(false)
  const [newCatInput, setNewCatInput] = useState('')
  const newCatRef = useRef<HTMLInputElement>(null)

  function set(k: keyof PartForm, v: string) { setForm((f) => ({ ...f, [k]: v })) }

  function handleCategoryChange(v: string) {
    if (v === ADD_NEW_KEY) {
      setAddingCat(true)
      setTimeout(() => newCatRef.current?.focus(), 50)
    } else {
      set('category', v)
    }
  }

  async function confirmNewCat() {
    const name = newCatInput.trim()
    if (!name) { setAddingCat(false); return }
    const key = await onAddCategory(name)
    set('category', key)
    setAddingCat(false)
    setNewCatInput('')
  }

  async function submit() {
    if (!form.name.trim()) { setErr('Name required'); return }
    setSaving(true); setErr('')
    try {
      const result = await onSave(form)
      if (!initialPartId && result) setSavedId(result.id)
    } catch (e) { setErr(e instanceof Error ? e.message : 'Error') }
    setSaving(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">{initialPartId ? 'Edit Part' : savedId ? 'Add Photos & Documents' : 'Add Part'}</h2>
        </div>
        <div className="p-5 space-y-4">
          {/* Hide the form fields once a new part has been saved and we're in file-upload phase */}
          {!(!initialPartId && savedId) && (
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                <input value={form.name} onChange={(e) => set('name', e.target.value)} className={inputCls} placeholder="e.g. Roof Lap Sealant" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Part Number</label>
                <input value={form.part_number} onChange={(e) => set('part_number', e.target.value)} className={inputCls} placeholder="OEM or aftermarket #" />
              </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
              <select value={addingCat ? ADD_NEW_KEY : form.category} onChange={(e) => handleCategoryChange(e.target.value)} className={inputCls}>
                {allCategories.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c] ?? c}</option>)}
                <option disabled>──────────</option>
                <option value={ADD_NEW_KEY}>＋ Add new category…</option>
              </select>
              {addingCat && (
                <div className="flex gap-2 mt-1.5">
                  <input ref={newCatRef} value={newCatInput} onChange={(e) => setNewCatInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') confirmNewCat(); if (e.key === 'Escape') { setAddingCat(false); setNewCatInput('') } }}
                    placeholder="New category name…"
                    className="flex-1 border border-brand-400 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                  <button type="button" onClick={confirmNewCat} className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium rounded-lg">Add</button>
                  <button type="button" onClick={() => { setAddingCat(false); setNewCatInput('') }} className="px-2 py-1.5 text-gray-400 hover:text-gray-600 text-xs">Cancel</button>
                </div>
              )}
            </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Supplier</label>
                <input value={form.supplier} onChange={(e) => set('supplier', e.target.value)} className={inputCls} placeholder="e.g. Amazon, Camping World" />
              </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Purchase Price & Quantity</label>
              <div className="flex gap-2 items-center">
                <span className="text-sm text-gray-500 shrink-0">$</span>
                <input type="number" min="0" step="0.01" value={form.last_purchase_price}
                  onChange={(e) => set('last_purchase_price', e.target.value)}
                  className="w-24 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                  placeholder="24.99" />
                <span className="text-sm text-gray-500 shrink-0">for</span>
                <input type="number" min="0.001" step="any" value={form.purchase_quantity}
                  onChange={(e) => set('purchase_quantity', e.target.value)}
                  className="w-20 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                  placeholder="32" />
                <select value={form.purchase_unit} onChange={(e) => set('purchase_unit', e.target.value)}
                  className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white">
                  {COMMON_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  {!COMMON_UNITS.includes(form.purchase_unit) && form.purchase_unit && (
                    <option value={form.purchase_unit}>{form.purchase_unit}</option>
                  )}
                </select>
              </div>
              {/* Computed unit cost */}
              {form.last_purchase_price && form.purchase_quantity && parseFloat(form.purchase_quantity) > 0 && (
                <p className="text-xs text-brand-700 mt-1 font-medium">
                  = ${(parseFloat(form.last_purchase_price) / parseFloat(form.purchase_quantity)).toFixed(4)} per {form.purchase_unit || 'unit'}
                </p>
              )}
            </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Purchase URL</label>
                <input type="url" value={form.purchase_url} onChange={(e) => set('purchase_url', e.target.value)} className={inputCls} placeholder="https://…" />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                <textarea value={form.description} onChange={(e) => set('description', e.target.value)} rows={2} className={inputCls + ' resize-none'} placeholder="Part description or specs…" />
              </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
              <textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} rows={2} className={inputCls + ' resize-none'} />
            </div>
          </div>
          )}

          {/* File uploads — shown for existing parts OR after a new part is saved */}
          {savedId && (
            <div className={(!initialPartId && savedId) ? '' : 'border-t border-gray-100 pt-4'}>
              {!initialPartId && savedId && (
                <p className="text-sm text-green-600 font-medium mb-3">Part saved! Now add any photos or documents (optional).</p>
              )}
              <PartFilesPanel partId={savedId} />
            </div>
          )}

          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
        <div className="p-5 border-t border-gray-100 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">
            {!initialPartId && savedId ? 'Done' : 'Cancel'}
          </button>
          {/* Hide Save button once a new part is in file-upload phase */}
          {!((!initialPartId) && savedId) && (
            <button onClick={submit} disabled={saving} className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60">
              {saving ? 'Saving…' : 'Save Part'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function PartFilesPanel({ partId }: { partId: string }) {
  const [images, setImages] = useState<PartFile[]>([])
  const [docs, setDocs] = useState<PartFile[]>([])
  const [uploading, setUploading] = useState(false)
  const [lightbox, setLightbox] = useState<string | null>(null)
  const imgRef  = useRef<HTMLInputElement>(null)
  const docRef  = useRef<HTMLInputElement>(null)

  async function loadFiles() {
    const [imgs, documents] = await Promise.all([api.fetchPartImages(partId), api.fetchPartDocuments(partId)])
    setImages(imgs); setDocs(documents)
  }
  useEffect(() => { loadFiles() }, [partId])

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return
    setUploading(true)
    try { await api.uploadPartImage(partId, file); loadFiles() }
    catch (err) { alert(err instanceof Error ? err.message : 'Upload failed') }
    finally { setUploading(false); e.target.value = '' }
  }

  async function handleDocUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return
    setUploading(true)
    try { await api.uploadPartDocument(partId, file); loadFiles() }
    catch (err) { alert(err instanceof Error ? err.message : 'Upload failed') }
    finally { setUploading(false); e.target.value = '' }
  }

  async function removeImage(id: string) {
    if (!confirm('Remove this image?')) return
    await api.deletePartImage(id); loadFiles()
  }

  async function removeDoc(id: string) {
    if (!confirm('Remove this document?')) return
    await api.deletePartDocument(id); loadFiles()
  }

  function docIcon(name: string) {
    const ext = name.split('.').pop()?.toLowerCase()
    if (ext === 'pdf') return '📄'
    if (['doc','docx'].includes(ext ?? '')) return '📝'
    if (['xlsx','csv'].includes(ext ?? '')) return '📊'
    return '📎'
  }

  return (
    <div className="border-t border-gray-100 mt-3 pt-3 space-y-3">
      {/* Images */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Photos</p>
          <button onClick={() => imgRef.current?.click()} disabled={uploading}
            className="text-xs font-medium text-brand-600 hover:text-brand-700 disabled:opacity-50">
            {uploading ? 'Uploading…' : '+ Add Photo'}
          </button>
          <input ref={imgRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
        </div>
        {images.length === 0 ? (
          <p className="text-xs text-gray-400">No photos yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {images.map((img) => (
              <div key={img.id} className="relative group">
                <img
                  src={`/uploads/images/${img.filename}`}
                  alt={img.original_name}
                  onClick={() => setLightbox(`/uploads/images/${img.filename}`)}
                  className="w-32 h-32 object-contain rounded-lg border border-gray-200 bg-gray-50 cursor-pointer hover:opacity-90 transition-opacity"
                />
                <button onClick={() => removeImage(img.id)}
                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-500 text-white text-xs leading-none items-center justify-center hidden group-hover:flex">×</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Documents */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Documents</p>
          <button onClick={() => docRef.current?.click()} disabled={uploading}
            className="text-xs font-medium text-brand-600 hover:text-brand-700 disabled:opacity-50">
            {uploading ? 'Uploading…' : '+ Add Document'}
          </button>
          <input ref={docRef} type="file" accept=".pdf,.doc,.docx,.txt,.xlsx,.csv" className="hidden" onChange={handleDocUpload} />
        </div>
        {docs.length === 0 ? (
          <p className="text-xs text-gray-400">No documents yet.</p>
        ) : (
          <div className="space-y-1">
            {docs.map((doc) => (
              <div key={doc.id} className="flex items-center gap-2 bg-gray-50 rounded-lg px-2 py-1.5">
                <span className="text-sm shrink-0">{docIcon(doc.original_name)}</span>
                <a href={`/uploads/documents/${doc.filename}`} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-brand-600 hover:text-brand-700 flex-1 truncate font-medium">
                  {doc.original_name}
                </a>
                <button onClick={() => removeDoc(doc.id)} className="text-xs text-red-400 hover:text-red-600 shrink-0">×</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Lightbox */}
      {lightbox && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="Part photo" className="max-w-full max-h-full rounded-xl shadow-2xl" />
          <button onClick={() => setLightbox(null)} className="absolute top-4 right-4 text-white text-2xl bg-black/50 rounded-full w-10 h-10 flex items-center justify-center hover:bg-black/70">×</button>
        </div>
      )}
    </div>
  )
}

function PartCard({ p, expanded, onToggleExpand, onEdit, onDelete }: {
  p: PartsCatalogItem
  expanded: boolean
  onToggleExpand: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col gap-2">
      {p.preview_image && (
        <img
          src={`/uploads/images/${p.preview_image}`}
          alt={p.name}
          className="w-full h-40 object-contain rounded-lg border border-gray-100 bg-gray-50"
        />
      )}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-gray-900 truncate">{p.name}</p>
          {p.part_number && <p className="text-xs text-gray-500">#{p.part_number}</p>}
        </div>
        <span className="shrink-0 text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
          {CATEGORY_LABELS[p.category as keyof typeof CATEGORY_LABELS] ?? p.category}
        </span>
      </div>
      {p.description && <p className="text-sm text-gray-600 line-clamp-2">{p.description}</p>}
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500">
        {p.supplier && <span>📦 {p.supplier}</span>}
        {p.last_purchase_price != null && (
          <span>
            💲{p.last_purchase_price.toFixed(2)}
            {p.purchase_quantity && p.purchase_quantity !== 1
              ? ` / ${p.purchase_quantity} ${p.purchase_unit ?? 'each'}`
              : p.purchase_unit && p.purchase_unit !== 'each'
              ? ` / ${p.purchase_unit}`
              : ''}
          </span>
        )}
        {(() => {
          const uc = unitCost(p)
          if (!uc || !p.purchase_unit || p.purchase_unit === 'each' || p.purchase_quantity === 1) return null
          return <span className="font-medium text-brand-700">≈ ${uc.toFixed(4)}/{p.purchase_unit}</span>
        })()}
      </div>
      {p.purchase_url && (
        <a href={p.purchase_url} target="_blank" rel="noopener noreferrer"
          className="text-xs text-brand-600 hover:text-brand-700 truncate">🔗 Purchase link</a>
      )}
      {p.notes && <p className="text-xs text-gray-400 italic line-clamp-2">{p.notes}</p>}
      <button onClick={onToggleExpand}
        className="text-xs font-medium text-gray-500 hover:text-brand-600 text-left mt-1">
        {expanded ? '▲ Hide photos & docs' : '▼ Photos & documents'}
      </button>
      {expanded && <PartFilesPanel partId={p.id} />}
      <div className="flex gap-2 mt-auto pt-1">
        <button onClick={onEdit}
          className="flex-1 px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 border border-gray-300 hover:bg-gray-50">Edit</button>
        <button onClick={onDelete}
          className="flex-1 px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 border border-red-300 hover:bg-red-50">Delete</button>
      </div>
    </div>
  )
}

const BUILTIN_CATEGORIES = Object.keys(CATEGORY_LABELS)

export default function Parts() {
  const [parts, setParts] = useState<PartsCatalogItem[]>([])
  const [customCats, setCustomCats] = useState<PartCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<PartsCatalogItem | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [showManageCats, setShowManageCats] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [editingCat, setEditingCat] = useState<PartCategory | null>(null)
  const [editCatName, setEditCatName] = useState('')
  const [filterCat, setFilterCat] = useState<string>('all')

  async function load() {
    try {
      const [p, c] = await Promise.all([api.fetchParts(), api.fetchPartCategories()])
      setParts(p); setCustomCats(c)
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  function categoryLabel(key: string) {
    return CATEGORY_LABELS[key] ?? key
  }

  // All category keys sorted alphabetically, "other" always last
  const allCategories = [
    ...BUILTIN_CATEGORIES.filter((c) => c !== 'other'),
    ...customCats.map((c) => c.name).filter((n) => !BUILTIN_CATEGORIES.includes(n)),
    'other',
  ].sort((a, b) => {
    if (a === 'other') return 1
    if (b === 'other') return -1
    return categoryLabel(a).localeCompare(categoryLabel(b))
  })

  async function handleSave(form: PartForm): Promise<PartsCatalogItem | void> {
    const payload = {
      name: form.name, part_number: form.part_number || undefined,
      description: form.description || undefined, category: form.category,
      supplier: form.supplier || undefined,
      last_purchase_price: form.last_purchase_price ? parseFloat(form.last_purchase_price) : undefined,
      purchase_quantity: form.purchase_quantity ? parseFloat(form.purchase_quantity) : 1,
      purchase_unit: form.purchase_unit || 'each',
      purchase_url: form.purchase_url || undefined, notes: form.notes || undefined,
    }
    if (editing) {
      await api.updatePart(editing.id, payload)
      setShowModal(false); setEditing(null); load()
    } else {
      const created = await api.createPart(payload)
      load()
      return created
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this part?')) return
    await api.deletePart(id); load()
  }

  async function handleAddCat() {
    if (!newCatName.trim()) return
    await api.createPartCategory(newCatName.trim())
    setNewCatName(''); load()
  }

  async function handleUpdateCat() {
    if (!editingCat || !editCatName.trim()) return
    await api.updatePartCategory(editingCat.id, editCatName.trim())
    setEditingCat(null); setEditCatName(''); load()
  }

  async function handleDeleteCat(id: string) {
    if (!confirm('Delete this custom category? Parts using it will keep the category name.')) return
    await api.deletePartCategory(id); load()
  }

  async function handleAddCategoryInline(name: string): Promise<string> {
    const existing = customCats.find((c) => c.name.toLowerCase() === name.toLowerCase())
    if (existing) return existing.name
    await api.createPartCategory(name)
    const updated = await api.fetchPartCategories()
    setCustomCats(updated)
    return name
  }

  const filtered = parts.filter((p) => {
    const q = search.trim().toLowerCase()
    const matchSearch = !q || p.name.toLowerCase().includes(q) || p.part_number?.toLowerCase().includes(q) || p.supplier?.toLowerCase().includes(q)
    const matchCat = filterCat === 'all' || p.category === filterCat
    return matchSearch && matchCat
  })

  // Group by category for display
  const byCategory = new Map<string, PartsCatalogItem[]>()
  for (const p of filtered) {
    if (!byCategory.has(p.category)) byCategory.set(p.category, [])
    byCategory.get(p.category)!.push(p)
  }
  const sections = Array.from(byCategory.entries()).sort(([a], [b]) =>
    categoryLabel(a).localeCompare(categoryLabel(b))
  )

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>
  if (error) return <div className="text-center py-16 text-red-500">{error}</div>

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">🔩 Parts Catalog</h1>
          <p className="text-sm text-gray-500 mt-0.5">{parts.length} parts saved</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowManageCats(!showManageCats)}
            className="px-4 py-2 border border-gray-300 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50">
            🏷 Categories
          </button>
          <button onClick={() => { setShowModal(true); setEditing(null) }}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">
            + Add Part
          </button>
        </div>
      </div>

      {/* Manage Categories panel */}
      {showManageCats && (
        <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm space-y-3 relative">
          <button
            type="button"
            onClick={() => setShowManageCats(false)}
            className="absolute top-3 right-3 w-7 h-7 flex items-center justify-center rounded-full text-red-500 hover:text-red-700 hover:bg-red-50 text-xl font-bold leading-none"
            aria-label="Close categories"
          >
            ×
          </button>
          <div className="pr-8">
            <h3 className="font-semibold text-gray-800 text-sm mb-1">Manage Custom Categories</h3>
            <p className="text-xs text-gray-400">Built-in categories (Tires, Roof, HVAC…) are always available. Add your own below.</p>
          </div>
          <div className="flex gap-2">
            <input value={newCatName} onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddCat()}
              placeholder="e.g. Water Filters, Furnace Parts…"
              className="flex-1 border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
            <button onClick={handleAddCat}
              className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">Add</button>
          </div>
          {customCats.length === 0 ? (
            <p className="text-xs text-gray-400">No custom categories yet.</p>
          ) : (
            <ul className="space-y-1">
              {customCats.map((c) => (
                <li key={c.id} className="flex items-center gap-2">
                  {editingCat?.id === c.id ? (
                    <>
                      <input value={editCatName} onChange={(e) => setEditCatName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleUpdateCat()}
                        className="flex-1 border border-gray-300 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                      <button onClick={handleUpdateCat} className="text-xs text-brand-600 hover:text-brand-700 font-medium">Save</button>
                      <button onClick={() => setEditingCat(null)} className="text-xs text-gray-400 hover:text-gray-600">Cancel</button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 text-sm text-gray-700">{c.name}</span>
                      <button onClick={() => { setEditingCat(c); setEditCatName(c.name) }}
                        className="text-xs text-gray-400 hover:text-brand-600">Rename</button>
                      <button onClick={() => handleDeleteCat(c.id)}
                        className="text-xs text-red-400 hover:text-red-600">Delete</button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Search + category filter */}
      <div className="flex flex-wrap gap-3">
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search parts…"
          className="w-full max-w-xs border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
        <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)}
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white">
          <option value="all">All categories</option>
          {allCategories.filter((c) => parts.some((p) => p.category === c)).map((c) => (
            <option key={c} value={c}>{categoryLabel(c)}</option>
          ))}
        </select>
      </div>

      {/* Parts list grouped by category */}
      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg mb-1">No parts found</p>
          <p className="text-sm">{parts.length === 0 ? 'Add parts to build your catalog.' : 'Try a different search or filter.'}</p>
        </div>
      ) : (
        <div className="space-y-8">
          {sections.map(([cat, items]) => (
            <div key={cat}>
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-3">
                <span className="flex-1 border-t border-gray-200" />
                {categoryLabel(cat)}
                <span className="text-gray-400 font-normal normal-case tracking-normal">({items.length})</span>
                <span className="flex-1 border-t border-gray-200" />
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {items.map((p) => (
                  <PartCard
                    key={p.id}
                    p={p}
                    expanded={expanded === p.id}
                    onToggleExpand={() => setExpanded(expanded === p.id ? null : p.id)}
                    onEdit={() => { setEditing(p); setShowModal(true) }}
                    onDelete={() => handleDelete(p.id)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {(showModal || editing) && (
        <PartModal
          initial={editing ? {
            name: editing.name, part_number: editing.part_number ?? '',
            description: editing.description ?? '', category: editing.category,
            supplier: editing.supplier ?? '',
            last_purchase_price: editing.last_purchase_price ? String(editing.last_purchase_price) : '',
            purchase_quantity: editing.purchase_quantity ? String(editing.purchase_quantity) : '1',
            purchase_unit: editing.purchase_unit ?? 'each',
            purchase_url: editing.purchase_url ?? '', notes: editing.notes ?? '',
          } : undefined}
          partId={editing?.id}
          allCategories={allCategories}
          onAddCategory={handleAddCategoryInline}
          onClose={() => { setShowModal(false); setEditing(null); load() }}
          onSave={handleSave}
        />
      )}
    </div>
  )
}
