import { useEffect, useState } from 'react'
import * as api from '../api'
import type { PartCategory, TaskCategory } from '../types'
import { CATEGORY_LABELS } from '../types'
import { useAuth } from '../context/AuthContext'
import {
  getSessionTimeoutHours,
  setSessionTimeoutHours,
  SESSION_TIMEOUT_OPTIONS,
  type SessionTimeoutHours,
} from '../utils/sessionTimeout'

const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white'

// ── Section wrapper ────────────────────────────────────────────────────────────
function Section({ title, description, children, defaultOpen = false }: {
  title: string
  description?: string
  children: React.ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-gray-50 transition-colors"
        aria-expanded={open}
      >
        <div>
          <h2 className="font-semibold text-gray-900">{title}</h2>
          {description && <p className="text-sm text-gray-500 mt-0.5">{description}</p>}
        </div>
        <span className="text-gray-400 text-sm shrink-0" aria-hidden="true">{open ? '▲' : '▼'}</span>
      </button>
      {open && <div className="px-6 pb-6 pt-2 border-t border-gray-100">{children}</div>}
    </div>
  )
}

// ── Account Settings ──────────────────────────────────────────────────────────
function AccountSettings() {
  const { user, refreshUser } = useAuth()
  const [email, setEmail] = useState(user?.email ?? '')
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  async function handleSave() {
    setMsg(null)
    if (newPw && newPw !== confirmPw) { setMsg({ type: 'error', text: 'New passwords do not match' }); return }
    if (newPw && !currentPw) { setMsg({ type: 'error', text: 'Enter your current password to set a new one' }); return }
    setSaving(true)
    try {
      await api.updateProfile({
        email: email !== user?.email ? email : undefined,
        currentPassword: currentPw || undefined,
        newPassword: newPw || undefined,
      })
      await refreshUser()
      setCurrentPw(''); setNewPw(''); setConfirmPw('')
      setMsg({ type: 'success', text: 'Account updated successfully.' })
    } catch (e) {
      setMsg({ type: 'error', text: e instanceof Error ? e.message : 'Update failed' })
    } finally { setSaving(false) }
  }

  return (
    <Section title="Account" description="Manage your login email and password.">
      <div className="space-y-4 max-w-md">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" className={inputCls} />
        </div>
        <hr className="border-gray-100" />
        <p className="text-xs text-gray-500 font-medium uppercase tracking-wide">Change Password</p>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Current Password</label>
          <input value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} type="password" className={inputCls} placeholder="Required to change password" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">New Password</label>
          <input value={newPw} onChange={(e) => setNewPw(e.target.value)} type="password" className={inputCls} placeholder="Min. 6 characters" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Confirm New Password</label>
          <input value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} type="password" className={inputCls} />
        </div>
        {msg && (
          <p className={`text-sm ${msg.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>{msg.text}</p>
        )}
        <button onClick={handleSave} disabled={saving}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg disabled:opacity-60">
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </div>
    </Section>
  )
}

// ── Session Timeout ───────────────────────────────────────────────────────────
function SessionTimeoutSettings() {
  const [savedHours, setSavedHours] = useState<SessionTimeoutHours>(() => getSessionTimeoutHours())
  const [draftHours, setDraftHours] = useState<SessionTimeoutHours>(() => getSessionTimeoutHours())
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const hasChanges = draftHours !== savedHours

  function handleSave() {
    setSessionTimeoutHours(draftHours)
    setSavedHours(draftHours)
    setMsg({ type: 'success', text: 'Session timeout updated.' })
    window.setTimeout(() => setMsg(null), 2000)
  }

  return (
    <Section title="Session Timeout" description="Automatically sign out after a period of inactivity.">
      <div className="space-y-4 max-w-md">
        <p className="text-sm text-gray-600">
          Choose how long you can stay signed in without using the app. Any mouse, keyboard, or touch activity resets the timer.
        </p>
        <div className="space-y-2">
          {SESSION_TIMEOUT_OPTIONS.map(({ value, label }) => (
            <label
              key={value}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg border cursor-pointer transition-colors ${
                draftHours === value ? 'border-brand-500 bg-brand-50' : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <input
                type="radio"
                name="session-timeout"
                value={value}
                checked={draftHours === value}
                onChange={() => setDraftHours(value)}
                className="text-brand-600 focus:ring-brand-400"
              />
              <span className="text-sm font-medium text-gray-800">{label}</span>
            </label>
          ))}
        </div>
        {msg && (
          <p className={`text-sm ${msg.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>{msg.text}</p>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={!hasChanges}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Save Changes
        </button>
      </div>
    </Section>
  )
}

// ── Part Categories ────────────────────────────────────────────────────────────
function PartCategoriesSettings() {
  const [customCats, setCustomCats] = useState<PartCategory[]>([])
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [saving, setSaving] = useState(false)

  async function load() { setCustomCats(await api.fetchPartCategories()) }
  useEffect(() => { load() }, [])

  async function handleAdd() {
    if (!newName.trim()) return
    setSaving(true)
    await api.createPartCategory(newName.trim())
    setNewName(''); load(); setSaving(false)
  }

  async function handleUpdate() {
    if (!editingId || !editName.trim()) return
    await api.updatePartCategory(editingId, editName.trim())
    setEditingId(null); setEditName(''); load()
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this category? Parts using it will keep the name.')) return
    await api.deletePartCategory(id); load()
  }

  const builtins = Object.entries(CATEGORY_LABELS).sort(([, a], [, b]) => {
    if (a === 'Other') return 1
    if (b === 'Other') return -1
    return a.localeCompare(b)
  })

  return (
    <Section title="Part Categories" description="Add custom categories to organise your parts catalog. Built-in categories cannot be removed.">
      <div className="space-y-4 max-w-lg">
        {/* Add new */}
        <div className="flex gap-2">
          <input value={newName} onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder="e.g. Water Filters, Furnace Parts…"
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
          <button onClick={handleAdd} disabled={saving || !newName.trim()}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">
            Add
          </button>
        </div>

        {/* Custom categories */}
        {customCats.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Custom Categories</p>
            <ul className="space-y-1">
              {customCats.map((c) => (
                <li key={c.id} className="flex items-center gap-2 py-1">
                  {editingId === c.id ? (
                    <>
                      <input value={editName} onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleUpdate(); if (e.key === 'Escape') setEditingId(null) }}
                        className="flex-1 border border-brand-400 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                      <button onClick={handleUpdate} className="text-xs font-medium text-brand-600 hover:text-brand-700">Save</button>
                      <button onClick={() => setEditingId(null)} className="text-xs text-gray-400 hover:text-gray-600">Cancel</button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 text-sm text-gray-800">{c.name}</span>
                      <button onClick={() => { setEditingId(c.id); setEditName(c.name) }}
                        className="text-xs text-gray-400 hover:text-brand-600 px-1">Rename</button>
                      <button onClick={() => handleDelete(c.id)}
                        className="text-xs text-red-400 hover:text-red-600 px-1">Delete</button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Built-in reference */}
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Built-in Categories</p>
          <div className="flex flex-wrap gap-2">
            {builtins.map(([key, label]) => (
              <span key={key} className="text-xs px-2.5 py-1 rounded-full bg-gray-100 text-gray-600">{label}</span>
            ))}
          </div>
        </div>
      </div>
    </Section>
  )
}

// ── Task Categories ────────────────────────────────────────────────────────────
function TaskCategoriesSettings() {
  const [customCats, setCustomCats] = useState<TaskCategory[]>([])
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [saving, setSaving] = useState(false)

  async function load() { setCustomCats(await api.fetchTaskCategories()) }
  useEffect(() => { load() }, [])

  async function handleAdd() {
    if (!newName.trim()) return
    setSaving(true)
    await api.createTaskCategory(newName.trim())
    setNewName(''); load(); setSaving(false)
  }

  async function handleUpdate() {
    if (!editingId || !editName.trim()) return
    await api.updateTaskCategory(editingId, editName.trim())
    setEditingId(null); setEditName(''); load()
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this category? Tasks using it will keep the name.')) return
    await api.deleteTaskCategory(id); load()
  }

  const builtins = Object.entries(CATEGORY_LABELS).sort(([, a], [, b]) => {
    if (a === 'Other') return 1
    if (b === 'Other') return -1
    return a.localeCompare(b)
  })

  return (
    <Section title="Task Categories" description="Add custom categories for your maintenance tasks. Built-in categories cannot be removed.">
      <div className="space-y-4 max-w-lg">
        <div className="flex gap-2">
          <input value={newName} onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder="e.g. Suspension, Safety Check…"
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
          <button onClick={handleAdd} disabled={saving || !newName.trim()}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">
            Add
          </button>
        </div>

        {customCats.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Custom Categories</p>
            <ul className="space-y-1">
              {customCats.map((c) => (
                <li key={c.id} className="flex items-center gap-2 py-1">
                  {editingId === c.id ? (
                    <>
                      <input value={editName} onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleUpdate(); if (e.key === 'Escape') setEditingId(null) }}
                        className="flex-1 border border-brand-400 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
                      <button onClick={handleUpdate} className="text-xs font-medium text-brand-600 hover:text-brand-700">Save</button>
                      <button onClick={() => setEditingId(null)} className="text-xs text-gray-400 hover:text-gray-600">Cancel</button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 text-sm text-gray-800">{c.name}</span>
                      <button onClick={() => { setEditingId(c.id); setEditName(c.name) }}
                        className="text-xs text-gray-400 hover:text-brand-600 px-1">Rename</button>
                      <button onClick={() => handleDelete(c.id)}
                        className="text-xs text-red-400 hover:text-red-600 px-1">Delete</button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Built-in Categories</p>
          <div className="flex flex-wrap gap-2">
            {builtins.map(([key, label]) => (
              <span key={key} className="text-xs px-2.5 py-1 rounded-full bg-gray-100 text-gray-600">{label}</span>
            ))}
          </div>
        </div>
      </div>
    </Section>
  )
}

// ── Main Settings Page ─────────────────────────────────────────────────────────
export default function Settings() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">⚙️ Settings</h1>
        <p className="text-sm text-gray-500 mt-0.5">Manage your account and system-wide preferences.</p>
      </div>

      <AccountSettings />
      <SessionTimeoutSettings />
      <TaskCategoriesSettings />
      <PartCategoriesSettings />
    </div>
  )
}
