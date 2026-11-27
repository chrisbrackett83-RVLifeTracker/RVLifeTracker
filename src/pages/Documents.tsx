import { useEffect, useState, useMemo, useRef } from 'react'
import * as api from '../api'
import type { LibraryDocument, DocumentCategory } from '../types'
import { DOCUMENT_CATEGORY_LABELS } from '../types'

const CATEGORIES: DocumentCategory[] = ['rv', 'appliance', 'warranty', 'insurance', 'maintenance', 'other']
const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white'

interface DocForm {
  title: string
  category: DocumentCategory
  related_to: string
  description: string
  notes: string
}

const DEFAULT: DocForm = {
  title: '', category: 'rv', related_to: '', description: '', notes: '',
}

function fileIcon(name: string, mime: string | null) {
  const ext = name.split('.').pop()?.toLowerCase()
  if (mime?.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext ?? '')) return '🖼️'
  if (ext === 'pdf' || mime === 'application/pdf') return '📄'
  if (['doc', 'docx'].includes(ext ?? '')) return '📝'
  if (['xlsx', 'csv'].includes(ext ?? '')) return '📊'
  return '📎'
}

function DocModal({ initial, editing, onClose, onSave }: {
  initial?: DocForm
  editing?: LibraryDocument | null
  onClose: () => void
  onSave: (form: DocForm, file: File | null) => Promise<void>
}) {
  const [form, setForm] = useState<DocForm>({ ...DEFAULT, ...initial })
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  function set(k: keyof DocForm, v: string) { setForm((f) => ({ ...f, [k]: v })) }

  async function submit() {
    if (!form.title.trim()) { setErr('Title is required'); return }
    if (!editing && !file) { setErr('Please attach a file'); return }
    setSaving(true); setErr('')
    try {
      await onSave(form, file)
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
          <h2 className="font-semibold text-gray-900">{editing ? 'Edit Document' : 'Add Document'}</h2>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
            <input value={form.title} onChange={(e) => set('title', e.target.value)} className={inputCls}
              placeholder="e.g. Dometic Refrigerator Manual" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
              <select value={form.category} onChange={(e) => set('category', e.target.value)} className={inputCls}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{DOCUMENT_CATEGORY_LABELS[c]}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Related To</label>
              <input value={form.related_to} onChange={(e) => set('related_to', e.target.value)} className={inputCls}
                placeholder="e.g. RV, Furnace, Insurance" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea value={form.description} onChange={(e) => set('description', e.target.value)} rows={2}
              className={inputCls + ' resize-none'} placeholder="Brief description…" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
            <textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} rows={2}
              className={inputCls + ' resize-none'} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              File {!editing && '*'}
            </label>
            {editing && (
              <p className="text-xs text-gray-500 mb-2">
                Current: {editing.original_name} — upload a new file only if you want to replace it.
              </p>
            )}
            <div className="flex gap-2 flex-wrap">
              <button type="button" onClick={() => fileRef.current?.click()}
                className="px-3 py-2 text-sm font-medium text-brand-600 border border-brand-300 rounded-lg hover:bg-brand-50">
                {file ? file.name : editing ? 'Replace File' : 'Choose File'}
              </button>
              <input ref={fileRef} type="file" className="hidden"
                accept=".pdf,.doc,.docx,.txt,.xlsx,.csv,.jpg,.jpeg,.png,.gif,.webp,image/*"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
            <p className="text-xs text-gray-400 mt-1">PDF, Word, Excel, images — up to 50 MB</p>
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
        <div className="p-5 border-t border-gray-100 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Cancel</button>
          <button onClick={submit} disabled={saving} className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Documents() {
  const [docs, setDocs] = useState<LibraryDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [catFilter, setCatFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<LibraryDocument | null>(null)

  async function load() {
    try {
      setDocs(await api.fetchDocuments(catFilter === 'all' ? undefined : catFilter))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { setLoading(true); load() }, [catFilter])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return docs
    return docs.filter((d) =>
      d.title.toLowerCase().includes(q) ||
      d.related_to?.toLowerCase().includes(q) ||
      d.description?.toLowerCase().includes(q) ||
      d.original_name.toLowerCase().includes(q)
    )
  }, [docs, search])

  async function handleSave(form: DocForm, file: File | null) {
    if (editing) {
      await api.updateDocument(editing.id, {
        title: form.title.trim(),
        category: form.category,
        related_to: form.related_to.trim() || null,
        description: form.description.trim() || null,
        notes: form.notes.trim() || null,
      })
      if (file) await api.replaceDocumentFile(editing.id, file)
    } else if (file) {
      await api.createDocument({
        title: form.title.trim(),
        category: form.category,
        related_to: form.related_to.trim() || undefined,
        description: form.description.trim() || undefined,
        notes: form.notes.trim() || undefined,
      }, file)
    }
    setShowModal(false)
    setEditing(null)
    load()
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this document?')) return
    await api.deleteDocument(id)
    load()
  }

  if (loading && docs.length === 0) return <div className="text-center py-16 text-gray-400">Loading…</div>
  if (error) return <div className="text-center py-16 text-red-500">{error}</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">📁 Documents</h1>
          <p className="text-sm text-gray-500 mt-0.5">RV manuals, appliance docs, warranties, and more</p>
        </div>
        <button onClick={() => { setEditing(null); setShowModal(true) }}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">
          + Add Document
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search documents…"
          className="w-full max-w-xs border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
      </div>

      <div className="flex gap-2 flex-wrap">
        <button onClick={() => setCatFilter('all')}
          className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${catFilter === 'all' ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button key={c} onClick={() => setCatFilter(c)}
            className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${catFilter === c ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            {DOCUMENT_CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg mb-1">No documents yet</p>
          <p className="text-sm">Add RV manuals, appliance documentation, warranties, and other files you want to keep handy.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((d) => (
            <div key={d.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col gap-2">
              <div className="flex items-start gap-3">
                <span className="text-3xl shrink-0">{fileIcon(d.original_name, d.mime_type)}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-gray-900 truncate">{d.title}</p>
                  <span className="inline-block text-xs px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 font-medium mt-1">
                    {DOCUMENT_CATEGORY_LABELS[d.category as DocumentCategory] ?? d.category}
                  </span>
                </div>
              </div>
              {d.related_to && <p className="text-xs text-gray-500">Related: {d.related_to}</p>}
              {d.description && <p className="text-sm text-gray-600 line-clamp-2">{d.description}</p>}
              <a href={`/uploads/library/${d.filename}`} target="_blank" rel="noopener noreferrer"
                className="text-xs text-brand-600 hover:text-brand-700 truncate font-medium">
                {d.original_name}
              </a>
              {d.notes && <p className="text-xs text-gray-400 italic line-clamp-2">{d.notes}</p>}
              <div className="flex gap-2 mt-auto pt-2">
                <button onClick={() => { setEditing(d); setShowModal(true) }}
                  className="flex-1 px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 border border-gray-300 hover:bg-gray-50">Edit</button>
                <button onClick={() => handleDelete(d.id)}
                  className="flex-1 px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 border border-red-300 hover:bg-red-50">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <DocModal
          editing={editing}
          initial={editing ? {
            title: editing.title,
            category: editing.category as DocumentCategory,
            related_to: editing.related_to ?? '',
            description: editing.description ?? '',
            notes: editing.notes ?? '',
          } : undefined}
          onClose={() => { setShowModal(false); setEditing(null) }}
          onSave={handleSave}
        />
      )}
    </div>
  )
}
