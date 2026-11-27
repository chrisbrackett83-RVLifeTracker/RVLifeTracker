import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as api from '../api'
import { useAuth } from '../context/AuthContext'
import { inputCls } from '../components/Modal'

const RV_TYPES = ['Fifth Wheel', 'Fifth Wheel Toy Hauler', 'Travel Trailer', 'Travel Trailer Toy Hauler', 'Class A', 'Class B', 'Class C', 'Pop-up', 'Other']
const FUEL_TYPES = ['Diesel', 'Gasoline', 'Propane', 'Electric', 'N/A']

function ftInToDecimal(ft: string, inches: string): number | undefined {
  const f = parseFloat(ft) || 0
  const i = parseFloat(inches) || 0
  if (!f && !i) return undefined
  return Math.round((f + i / 12) * 1000) / 1000
}

const STEPS = [
  { id: 'welcome', title: 'Welcome to FullTimeRV Wizard', icon: '🚐' },
  { id: 'rv',      title: 'Tell us about your RV',        icon: '🔩' },
  { id: 'budget',  title: 'Set up budget categories',     icon: '💰' },
  { id: 'done',    title: "You're all set!",               icon: '✅' },
]

const STARTER_CATS = [
  { name: 'Campground / RV Park',      type: 'expense' as const },
  { name: 'Fuel',                       type: 'expense' as const },
  { name: 'Groceries',                  type: 'expense' as const },
  { name: 'Maintenance & Repairs',      type: 'expense' as const },
  { name: 'Propane',                    type: 'expense' as const },
  { name: 'Insurance',                  type: 'expense' as const },
  { name: 'Entertainment',              type: 'expense' as const },
  { name: 'Remote Work Income',         type: 'income'  as const },
  { name: 'Social Security / Pension',  type: 'income'  as const },
]

export default function SetupWizard() {
  const { user, refreshUser } = useAuth()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // RV form state
  const [rv, setRv] = useState({ nickname: '', manufacturer: '', make: '', model: '', year: '', rv_type: '', fuel_type: '', gvwr_lbs: '' })
  const [lengthFt, setLengthFt] = useState('')
  const [lengthIn, setLengthIn] = useState('')
  function setRF(k: string, v: string) {
    setRv((f) => {
      const next = { ...f, [k]: v }
      if (k === 'rv_type' && !['Class A', 'Class B', 'Class C'].includes(v)) {
        next.fuel_type = ''
      }
      return next
    })
  }

  // Budget category selections
  const [selectedCats, setSelectedCats] = useState<Set<number>>(new Set(STARTER_CATS.map((_, i) => i)))
  function toggleCat(i: number) { setSelectedCats((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n }) }

  async function next() {
    if (step === STEPS.length - 2) {
      setSaving(true)
      setSaveError(null)
      try {
        // Save RV profile only if user entered something
        if (rv.nickname || rv.manufacturer || rv.make || rv.model || rv.rv_type || rv.year) {
          await api.saveRVProfile({
            ...rv,
            year:      rv.year     ? parseInt(rv.year)              : undefined,
            length_ft: ftInToDecimal(lengthFt, lengthIn),
            gvwr_lbs:  rv.gvwr_lbs ? parseInt(rv.gvwr_lbs)          : undefined,
          })
        }

        // Save selected budget categories
        for (const i of selectedCats) {
          await api.createBudgetCategory(STARTER_CATS[i])
        }

        // Mark setup complete
        await api.markSetupComplete()
        await refreshUser()
        setStep((s) => Math.min(s + 1, STEPS.length - 1))
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      } finally {
        setSaving(false)
      }
      return
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1))
  }

  function finish() { navigate('/') }

  async function skip() {
    setSaving(true)
    try {
      await api.markSetupComplete()
      await refreshUser()
      navigate('/')
    } finally {
      setSaving(false)
    }
  }

  const currentStep = STEPS[step]
  const progressPct = (step / (STEPS.length - 1)) * 100

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-50 to-indigo-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg">
        {/* Progress bar */}
        <div className="w-full bg-gray-100 rounded-t-2xl h-1.5 overflow-hidden">
          <div className="h-1.5 bg-brand-500 transition-all duration-500" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="p-8">
          {/* Step indicators */}
          <div className="flex justify-between mb-8">
            {STEPS.map((s, i) => (
              <div key={s.id} className={`flex flex-col items-center gap-1 ${i > step ? 'opacity-30' : ''}`}>
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-colors ${i < step ? 'bg-blue-500 text-white' : i === step ? 'bg-brand-600 text-white' : 'bg-gray-200 text-gray-500'}`}>
                  {i < step ? '✓' : i + 1}
                </div>
              </div>
            ))}
          </div>

          <div className="text-center mb-6">
            <span className="text-5xl">{currentStep.icon}</span>
            <h2 className="text-2xl font-bold text-gray-900 mt-3">{currentStep.title}</h2>
          </div>

          {/* ── Step 0: Welcome ── */}
          {step === 0 && (
            <div className="space-y-3 text-center text-gray-600">
              <p className="text-lg">Hi{user?.email ? `, ${user.email.split('@')[0]}` : ''}! 👋</p>
              <p>Let's get your FullTimeRV Wizard set up in just a few steps.</p>
              <p className="text-sm text-gray-500">We'll configure your RV profile and budget categories — all saved securely to your account so you can access it from any device.</p>
              <div className="grid grid-cols-2 gap-3 mt-4 text-left">
                {[
                  { icon: '🚐', label: 'RV Profile' },
                  { icon: '💰', label: 'Budget Categories' },
                  { icon: '🔧', label: 'Maintenance Tracker' },
                  { icon: '🏕️', label: 'Campground Log' },
                ].map((m) => (
                  <div key={m.label} className="flex items-center gap-2 bg-brand-50 rounded-lg p-3">
                    <span>{m.icon}</span>
                    <span className="text-sm font-medium text-brand-800">{m.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Step 1: RV Profile ── */}
          {step === 1 && (
            <div className="space-y-4">
              <p className="text-sm text-gray-500 text-center">All fields are optional — you can fill them in later from RV Profile.</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-500 mb-1">Nickname (e.g. "Big Blue")</label>
                  <input type="text" value={rv.nickname} onChange={(e) => setRF('nickname', e.target.value)} className={inputCls} />
                </div>
                {([{ k: 'manufacturer', l: 'Manufacturer' }, { k: 'make', l: 'Make' }, { k: 'model', l: 'Model' }, { k: 'year', l: 'Year', t: 'number' }] as const).map(({ k, l, t }: { k: string; l: string; t?: string }) => (
                  <div key={k} className={k === 'manufacturer' || k === 'make' ? 'col-span-2 sm:col-span-1' : undefined}>
                    <label className="block text-xs font-medium text-gray-500 mb-1">{l}</label>
                    <input type={t ?? 'text'} value={(rv as Record<string, string>)[k]} onChange={(e) => setRF(k, e.target.value)} className={inputCls}
                      placeholder={
                        k === 'manufacturer' ? 'e.g. Winnebago, Forest River, Thor'
                        : k === 'make' ? 'e.g. Rockwood, Montana, Jay Flight'
                        : undefined
                      } />
                  </div>
                ))}
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">RV Type</label>
                  <select value={rv.rv_type} onChange={(e) => setRF('rv_type', e.target.value)} className={inputCls}>
                    <option value="">— Select —</option>
                    {RV_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                {['Class A', 'Class B', 'Class C'].includes(rv.rv_type) && (
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Fuel Type</label>
                    <select value={rv.fuel_type} onChange={(e) => setRF('fuel_type', e.target.value)} className={inputCls}>
                      <option value="">— Select —</option>
                      {FUEL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Length <span className="text-gray-400 font-normal normal-case">optional</span></label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <input type="number" min="0" value={lengthFt} onChange={(e) => setLengthFt(e.target.value)}
                        className={inputCls + ' pr-7'} />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none">ft</span>
                    </div>
                    <div className="relative w-24">
                      <input type="number" min="0" max="11" value={lengthIn} onChange={(e) => setLengthIn(e.target.value)}
                        className={inputCls + ' pr-7'} />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none">in</span>
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">GVWR (lbs) <span className="text-gray-400 font-normal normal-case">optional</span></label>
                  <input type="number" min="0" step="1" value={rv.gvwr_lbs} onChange={(e) => setRF('gvwr_lbs', e.target.value)} className={inputCls} placeholder="e.g. 26000" />
                </div>
              </div>
            </div>
          )}

          {/* ── Step 2: Budget Categories ── */}
          {step === 2 && (
            <div className="space-y-2">
              <p className="text-xs text-gray-500 text-center mb-3">Select the budget categories to create. You can add more or edit them later.</p>
              <div className="max-h-64 overflow-y-auto space-y-1.5">
                {STARTER_CATS.map((c, i) => (
                  <label key={i} className={`flex items-center gap-3 p-2.5 rounded-lg border cursor-pointer transition-colors ${selectedCats.has(i) ? 'bg-brand-50 border-brand-200' : 'bg-gray-50 border-gray-200 hover:border-gray-300'}`}>
                    <input type="checkbox" checked={selectedCats.has(i)} onChange={() => toggleCat(i)} className="rounded text-brand-600 shrink-0" />
                    <span className="text-sm font-medium text-gray-800 flex-1">{c.name}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${c.type === 'income' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'}`}>{c.type}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-gray-400 text-center">{selectedCats.size} of {STARTER_CATS.length} selected</p>
            </div>
          )}

          {/* ── Step 3: Done ── */}
          {step === STEPS.length - 1 && (
            <div className="space-y-4 text-center">
              <p className="text-lg text-gray-700">Your FullTimeRV Wizard is ready!</p>
              <div className="grid grid-cols-2 gap-2 text-sm">
                {[
                  { icon: '💰', text: `${selectedCats.size} budget categories created` },
                  { icon: '🔧', text: 'Add maintenance tasks from Tasks page' },
                  { icon: '🏕️', text: 'Campground log ready to use' },
                  { icon: '✅', text: 'Load checklist templates anytime' },
                ].map((m) => (
                  <div key={m.text} className="flex items-center gap-2 bg-blue-50 rounded-lg p-2.5">
                    <span>{m.icon}</span>
                    <span className="text-xs font-medium text-blue-800">{m.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Navigation */}
          {saveError && (
            <p className="mt-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{saveError}</p>
          )}
          <div className="mt-4 flex justify-between items-center">
            {step > 0 && step < STEPS.length - 1 ? (
              <button onClick={() => setStep((s) => s - 1)} className="text-sm text-gray-500 hover:text-gray-700">← Back</button>
            ) : <div />}

            {step === 0 && (
              <div className="flex flex-col items-end gap-2">
                <button onClick={next} className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-medium text-sm">Start Setup →</button>
                <button onClick={skip} disabled={saving} className="text-xs text-gray-400 hover:text-gray-600 underline underline-offset-2">
                  Skip — I'll set everything up manually
                </button>
              </div>
            )}

            {step > 0 && step < STEPS.length - 2 && (
              <button onClick={next} className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-medium text-sm">Next →</button>
            )}
            {step === STEPS.length - 2 && (
              <button onClick={next} disabled={saving} className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-medium text-sm disabled:opacity-60">
                {saving ? 'Setting up…' : 'Finish Setup →'}
              </button>
            )}
            {step === STEPS.length - 1 && (
              <button onClick={finish} className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-medium text-sm">Go to Dashboard →</button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
