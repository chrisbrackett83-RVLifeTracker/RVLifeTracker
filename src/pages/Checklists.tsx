import { useEffect, useState } from 'react'
import * as api from '../api'
import type { ChecklistTemplate, ChecklistRun, ChecklistRunItem } from '../types'
import { CHECKLIST_TYPE_LABELS } from '../types'
import Modal, { Field, inputCls, btnPrimary, btnSecondary } from '../components/Modal'

const DEFAULT_TEMPLATES = [
  { name: 'Departure Checklist', type: 'departure' as const, items: ['Stow all loose items inside', 'Retract slides', 'Retract awning', 'Turn off propane', 'Lock storage bays', 'Check tire pressure', 'Check hitch / 5th wheel connection', 'Plug in brake controller', 'Retract stabilizer jacks', 'Check exterior lights', 'Turn off water pump', 'Drain fresh water (optional)', 'Secure all cabinet doors', 'Remove wheel chocks', 'Remove power cord / shore power', 'Remove sewer hose', 'Do walkaround'] },
  { name: 'Arrival / Setup Checklist', type: 'arrival' as const, items: ['Level the RV', 'Deploy slide-outs', 'Extend stabilizer jacks', 'Connect shore power', 'Connect water hose', 'Connect sewer hose', 'Turn on water pump or check city water', 'Set up propane', 'Deploy awning', 'Set up outdoor furniture', 'Check smoke & CO detectors'] },
  { name: 'Winterization Checklist', type: 'winterization' as const, items: ['Drain fresh water tank', 'Drain hot water heater', 'Drain all water lines', 'Blow out water lines with air compressor', 'Add RV antifreeze to P-traps', 'Bypass water heater', 'Defrost and clean refrigerator', 'Clean and cover A/C', 'Check and seal all roof seams', 'Disconnect and store battery', 'Add fuel stabilizer to generator', 'Cover tires', 'Rodent-proof entry points'] },
]

function fmtDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

type ActiveRun = { run: ChecklistRun; items: ChecklistRunItem[] }

const INITIAL_ITEM_ROWS = 5

function blankItemRows() {
  return Array.from({ length: INITIAL_ITEM_ROWS }, () => '')
}

function padItemRows(labels: string[]) {
  return labels.length >= INITIAL_ITEM_ROWS
    ? labels
    : [...labels, ...Array.from({ length: INITIAL_ITEM_ROWS - labels.length }, () => '')]
}

function ItemRows({ rows, onChange }: { rows: string[]; onChange: (rows: string[]) => void }) {
  return (
    <div className="space-y-2">
      {rows.map((label, index) => (
        <div key={index} className="flex gap-2">
          <input
            value={label}
            onChange={(e) => onChange(rows.map((row, i) => (i === index ? e.target.value : row)))}
            className={inputCls}
            placeholder={`Item ${index + 1}`}
          />
          <button
            type="button"
            onClick={() => onChange(rows.length <= 1 ? rows : rows.filter((_, i) => i !== index))}
            disabled={rows.length <= 1}
            className="shrink-0 px-3 rounded-lg border border-gray-300 text-gray-500 hover:text-red-600 hover:border-red-200 disabled:opacity-40"
            aria-label={`Remove item ${index + 1}`}
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, ''])} className="text-sm font-medium text-brand-700 hover:text-brand-800">
        + Add row
      </button>
    </div>
  )
}

export default function Checklists() {
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([])
  const [lists, setLists] = useState<ChecklistRun[]>([])
  const [loading, setLoading] = useState(true)
  const [activeRun, setActiveRun] = useState<ActiveRun | null>(null)
  const [saving, setSaving] = useState(false)
  const [view, setView] = useState<'lists' | 'templates'>('lists')

  const [showTemplateModal, setShowTemplateModal] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [templateType, setTemplateType] = useState<keyof typeof CHECKLIST_TYPE_LABELS>('custom')
  const [templateItems, setTemplateItems] = useState<string[]>(blankItemRows)

  const [showListModal, setShowListModal] = useState(false)
  const [listName, setListName] = useState('')
  const [listTemplateId, setListTemplateId] = useState('')
  const [listItems, setListItems] = useState<string[]>(blankItemRows)
  const [listError, setListError] = useState('')

  async function load() {
    const [t, l] = await Promise.all([api.fetchChecklists(), api.fetchChecklistLists()])
    setTemplates(t); setLists(l); setLoading(false)
  }
  useEffect(() => { load() }, [])

  async function addDefaults() {
    if (!confirm('Add the 3 default checklist templates (Departure, Arrival, Winterization)?')) return
    for (const t of DEFAULT_TEMPLATES) {
      await api.createChecklist({ name: t.name, template_type: t.type, items: t.items.map((label) => ({ label })) })
    }
    load()
  }

  async function deleteTemplate(id: string) {
    if (!confirm('Delete this template? Lists already created from it are kept.')) return
    await api.deleteChecklist(id); load()
  }

  function openTemplateModal() {
    setTemplateName('')
    setTemplateType('custom')
    setTemplateItems(blankItemRows())
    setShowTemplateModal(true)
  }

  async function saveTemplate() {
    if (!templateName.trim()) return
    const items = templateItems.map((s) => s.trim()).filter(Boolean)
    await api.createChecklist({ name: templateName.trim(), template_type: templateType, items: items.map((label) => ({ label })) })
    setShowTemplateModal(false)
    load()
  }

  function openListModal(templateId?: string) {
    const template = templateId ? templates.find((t) => t.id === templateId) : undefined
    setListTemplateId(template?.id ?? '')
    setListName(template ? `${template.name} — ${fmtDate(new Date().toISOString().slice(0, 10))}` : '')
    setListItems(template ? padItemRows(template.items.map((i) => i.label)) : blankItemRows())
    setListError('')
    setShowListModal(true)
  }

  function pickListTemplate(templateId: string) {
    setListTemplateId(templateId)
    const template = templates.find((t) => t.id === templateId)
    if (template) {
      setListItems(padItemRows(template.items.map((i) => i.label)))
      if (!listName.trim()) setListName(`${template.name} — ${fmtDate(new Date().toISOString().slice(0, 10))}`)
    }
  }

  async function saveList() {
    const name = listName.trim()
    const items = listItems.map((s) => s.trim()).filter(Boolean)
    if (!name) { setListError('Give your list a name'); return }
    if (!items.length) { setListError('Add at least one item'); return }
    setSaving(true)
    try {
      const created = await api.createChecklistList({
        name,
        template_id: listTemplateId || undefined,
        items: items.map((label) => ({ label })),
      })
      setShowListModal(false)
      const full = await api.fetchChecklistRun(created.id)
      setActiveRun({ run: full, items: full.items ?? [] })
      load()
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Could not create list')
    } finally {
      setSaving(false)
    }
  }

  async function openList(listId: string) {
    setSaving(true)
    const full = await api.fetchChecklistRun(listId)
    setActiveRun({ run: full, items: full.items ?? [] })
    setSaving(false)
  }

  async function deleteList(id: string) {
    if (!confirm('Delete this list? The template it came from is kept.')) return
    await api.deleteChecklistList(id); load()
  }

  async function toggleItem(runId: string, itemId: string, checked: boolean) {
    await api.toggleChecklistItem(runId, itemId, checked)
    const full = await api.fetchChecklistRun(runId)
    setActiveRun({ run: full, items: full.items ?? [] })
  }

  const checkedCount = activeRun ? activeRun.items.filter((i) => i.checked).length : 0

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>

  if (activeRun) {
    const pct = activeRun.items.length ? Math.round((checkedCount / activeRun.items.length) * 100) : 0
    return (
      <div className="space-y-6 max-w-xl mx-auto">
        <div className="flex items-center gap-3">
          <button onClick={() => { setActiveRun(null); load() }} className="text-brand-600 hover:text-brand-700 text-sm">← Back</button>
          <h1 className="text-xl font-bold text-gray-900 flex-1">{activeRun.run.template_name}</h1>
          <span className={`text-sm font-bold ${pct === 100 ? 'text-blue-600' : 'text-gray-500'}`}>{checkedCount}/{activeRun.items.length}</span>
        </div>

        <div className="w-full bg-gray-100 rounded-full h-3 overflow-hidden">
          <div className="h-3 rounded-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} />
        </div>

        {pct === 100 && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-center">
            <p className="text-2xl mb-1">✅</p>
            <p className="font-semibold text-blue-700">Checklist complete!</p>
          </div>
        )}

        <div className="space-y-2">
          {activeRun.items.map((item) => (
            <label key={item.id} className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${item.checked ? 'bg-blue-50 border-blue-200' : 'bg-white border-gray-200 hover:border-brand-200'}`}>
              <input type="checkbox" checked={!!item.checked} onChange={(e) => toggleItem(activeRun.run.id, item.id, e.target.checked)}
                className="mt-0.5 h-5 w-5 rounded text-brand-600 border-gray-300 shrink-0" />
              <div>
                <p className={`text-sm font-medium ${item.checked ? 'line-through text-gray-400' : 'text-gray-800'}`}>{item.label}</p>
                {item.item_notes && <p className="text-xs text-gray-400 mt-0.5">{item.item_notes}</p>}
              </div>
            </label>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-gray-900">✅ Checklists</h1>
        <div className="flex gap-2 flex-wrap">
          {templates.length === 0 && <button onClick={addDefaults} className="px-4 py-2 text-sm font-medium border border-brand-400 text-brand-700 rounded-lg hover:bg-brand-50">Load Default Templates</button>}
          <button onClick={openTemplateModal} className="px-4 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-medium rounded-lg">+ New Template</button>
          <button onClick={() => openListModal()} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg">+ New List</button>
        </div>
      </div>

      <div className="flex gap-1 border-b border-gray-200">
        {([['lists', 'My Lists'], ['templates', 'Templates']] as const).map(([key, label]) => (
          <button key={key} onClick={() => setView(key)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${view === key ? 'border-brand-600 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>{label}</button>
        ))}
      </div>

      {view === 'lists' && (
        lists.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <p className="text-lg mb-2">No lists yet</p>
            <p className="text-sm">Click "+ New List" to start one — you can base it on a template.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {lists.map((l) => {
              const total = l.item_count ?? 0
              const done = l.checked_count ?? 0
              return (
                <div key={l.id} className="bg-white rounded-xl border border-gray-200 px-4 py-3 flex items-center gap-3">
                  <span className="text-lg">{l.completed ? '✅' : '🔲'}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{l.template_name}</p>
                    <p className="text-xs text-gray-500">{fmtDate(l.run_date)} · {done}/{total} done</p>
                  </div>
                  <button onClick={() => openList(l.id)} disabled={saving}
                    className="px-3 py-1.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg disabled:opacity-60">
                    Open
                  </button>
                  <button onClick={() => deleteList(l.id)} className="text-xs text-red-400 hover:text-red-600">×</button>
                </div>
              )
            })}
          </div>
        )
      )}

      {view === 'templates' && (
        templates.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <p className="text-lg mb-2">No templates yet</p>
            <p className="text-sm">Templates are reusable starting points — create a list from one when you need it.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {templates.map((t) => (
              <div key={t.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <p className="font-semibold text-gray-900">{t.name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{CHECKLIST_TYPE_LABELS[t.template_type]} · {t.items.length} items</p>
                  </div>
                  <button onClick={() => deleteTemplate(t.id)} className="text-xs text-red-400 hover:text-red-600">×</button>
                </div>
                <div className="space-y-0.5 mb-3 max-h-28 overflow-hidden">
                  {t.items.slice(0, 5).map((item) => (
                    <p key={item.id} className="text-xs text-gray-500 truncate">• {item.label}</p>
                  ))}
                  {t.items.length > 5 && <p className="text-xs text-gray-400">+{t.items.length - 5} more…</p>}
                </div>
                <button onClick={() => openListModal(t.id)}
                  className="w-full py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg">
                  Create List from Template
                </button>
              </div>
            ))}
          </div>
        )
      )}

      {showListModal && (
        <Modal title="New Checklist List" onClose={() => setShowListModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowListModal(false)}>Cancel</button><button className={btnPrimary} onClick={saveList} disabled={saving}>Create List</button></>}>
          <Field label="List Name *">
            <input value={listName} onChange={(e) => setListName(e.target.value)} className={inputCls} placeholder="e.g. Departure — Moab trip" />
          </Field>
          <Field label="Base on Template">
            <select value={listTemplateId} onChange={(e) => pickListTemplate(e.target.value)} className={inputCls}>
              <option value="">Start from scratch</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="Items">
            <ItemRows rows={listItems} onChange={setListItems} />
          </Field>
          <p className="text-xs text-gray-500">This list is saved on its own — editing it never changes the template.</p>
          {listError && <p className="text-sm text-red-600">{listError}</p>}
        </Modal>
      )}

      {showTemplateModal && (
        <Modal title="New Checklist Template" onClose={() => setShowTemplateModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowTemplateModal(false)}>Cancel</button><button className={btnPrimary} onClick={saveTemplate}>Create</button></>}>
          <Field label="Template Name *"><input value={templateName} onChange={(e) => setTemplateName(e.target.value)} className={inputCls} placeholder="e.g. Monthly Safety Check" /></Field>
          <Field label="Type">
            <select value={templateType} onChange={(e) => setTemplateType(e.target.value as keyof typeof CHECKLIST_TYPE_LABELS)} className={inputCls}>
              {(Object.keys(CHECKLIST_TYPE_LABELS) as (keyof typeof CHECKLIST_TYPE_LABELS)[]).map((t) => <option key={t} value={t}>{CHECKLIST_TYPE_LABELS[t]}</option>)}
            </select>
          </Field>
          <Field label="Items">
            <ItemRows rows={templateItems} onChange={setTemplateItems} />
          </Field>
          <p className="text-xs text-gray-500">Templates are reusable blueprints. To check items off, create a list from this template.</p>
        </Modal>
      )}
    </div>
  )
}
