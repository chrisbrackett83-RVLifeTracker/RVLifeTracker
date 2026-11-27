import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import * as api from '../api'
import type { DashboardStats, InventoryItem, MaintenanceTask } from '../types'
import { CADENCE_LABELS, CATEGORY_LABELS, needsReorder, resolveInventoryPreviewImage } from '../types'

function fmtDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function diffDays(iso: string) {
  const diff = Math.ceil((new Date(iso + 'T12:00:00').getTime() - Date.now()) / 86400000)
  return diff
}

function TaskDueBadge({ task }: { task: MaintenanceTask }) {
  if (!task.next_due_date) return <span className="text-xs text-gray-400">No date</span>
  const d = diffDays(task.next_due_date)
  if (d < 0) return <span className="text-xs font-bold text-red-600">{Math.abs(d)}d overdue</span>
  if (d === 0) return <span className="text-xs font-bold text-orange-600">Due today</span>
  if (d <= 7) return <span className="text-xs font-bold text-amber-600">Due in {d}d</span>
  return <span className="text-xs text-gray-500">Due {fmtDate(task.next_due_date)}</span>
}

function OrderThumb({ item }: { item: InventoryItem }) {
  const preview = resolveInventoryPreviewImage(item)
  const [broken, setBroken] = useState(false)
  return (
    <div className="w-10 h-10 shrink-0 rounded-lg border border-gray-100 bg-gray-50 overflow-hidden flex items-center justify-center">
      {preview && !broken ? (
        <img
          src={`/uploads/images/${preview}`}
          alt=""
          className="w-full h-full object-contain"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="text-lg text-gray-300" aria-hidden>📦</span>
      )}
    </div>
  )
}

function OrderStatusBadge({ item }: { item: InventoryItem }) {
  return (
    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-red-100 text-red-700 shrink-0">
      {item.qty_on_hand <= 0 ? 'Out of stock' : 'Below minimum'}
    </span>
  )
}

type Module = { to: string; icon: string; label: string; desc: string }
const MODULES: Module[] = [
  { to: '/tasks',       icon: '🔧', label: 'Maintenance',     desc: 'Tasks, logs, parts' },
  { to: '/campgrounds', icon: '🏕️', label: 'Campgrounds',     desc: 'Stays & ratings' },
  { to: '/budget',      icon: '💰', label: 'Budget',          desc: 'Income & expenses' },
  { to: '/utilities',   icon: '⚡', label: 'Utilities',       desc: 'Propane, fuel, water' },
  { to: '/inventory',   icon: '📦', label: 'Inventory',       desc: 'On-hand stock levels' },
  { to: '/service-providers', icon: '🛠️', label: 'Service Directory', desc: 'Shops & technicians' },
  { to: '/rv-profile',  icon: '🚐', label: 'RV Profile',      desc: 'Specs & appliances' },
  { to: '/checklists',  icon: '✅', label: 'Checklists',      desc: 'Departure & arrival' },
  { to: '/mileage',     icon: '📍', label: 'Travel Log',      desc: 'Miles & fuel' },
  { to: '/expenses',    icon: '🧾', label: 'Expenses',        desc: 'All spending' },
]

export default function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [lowStockItems, setLowStockItems] = useState<InventoryItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([api.fetchStats(), api.fetchInventory()])
      .then(([s, items]) => {
        setStats(s)
        setLowStockItems(items.filter(needsReorder))
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [])

  if (loading) return <div className="text-center py-16 text-gray-400">Loading dashboard…</div>

  const hasData = stats && (stats.totalTasks > 0 || stats.campgrounds > 0 || stats.totalMiles > 0)

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-sm text-gray-500 mt-0.5">Your FullTimeRV Wizard overview</p>
      </div>

      {/* Current location */}
      {stats?.currentLocation && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-blue-600 mb-0.5">📍 Currently Parked At</p>
          <p className="font-semibold text-gray-900">{stats.currentLocation.name}</p>
          {(stats.currentLocation.city || stats.currentLocation.state) && (
            <p className="text-sm text-gray-600">{[stats.currentLocation.city, stats.currentLocation.state].filter(Boolean).join(', ')}</p>
          )}
        </div>
      )}

      {/* Key stats */}
      {hasData && stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Active Tasks',     value: stats.totalTasks,          to: '/tasks',       danger: false },
            { label: 'Overdue',          value: stats.overdue,             to: '/tasks',       danger: stats.overdue > 0 },
            { label: 'Due This Week',    value: stats.dueThisWeek,         to: '/tasks',       danger: false },
            { label: 'YTD Maint. Cost', value: `$${stats.ytdCost.toFixed(0)}`, to: '/log',    danger: false },
            { label: 'Total Miles',      value: stats.totalMiles.toLocaleString(undefined, { maximumFractionDigits: 0 }), to: '/mileage', danger: false },
            { label: 'Stays Logged',     value: stats.campgrounds,         to: '/campgrounds', danger: false },
            { label: 'This Month Income',value: `$${stats.monthlyIncome.toFixed(0)}`, to: '/budget', danger: false },
            { label: 'This Month Spend', value: `$${stats.monthlyExpense.toFixed(0)}`, to: '/budget', danger: stats.monthlyExpense > stats.monthlyIncome && stats.monthlyIncome > 0 },
          ].map((s) => (
            <Link key={s.label} to={s.to}
              className={`bg-white rounded-xl border p-4 shadow-sm hover:shadow-md transition-shadow ${s.danger ? 'border-red-300 bg-red-50' : 'border-gray-200'}`}>
              <p className="text-xs text-gray-500 mb-1 leading-tight">{s.label}</p>
              <p className={`text-xl font-bold ${s.danger ? 'text-red-600' : 'text-gray-900'}`}>{s.value}</p>
            </Link>
          ))}
        </div>
      )}

      {stats && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400">Parts to Order</h2>
            <Link to="/inventory" className="text-xs text-brand-600 hover:text-brand-700 font-medium">View inventory →</Link>
          </div>
          {lowStockItems.length > 0 ? (
            <div className="space-y-2">
              {lowStockItems.slice(0, 6).map((item) => (
                <div key={item.id} className="bg-white rounded-xl border border-red-200 px-4 py-3 flex items-center gap-3">
                  <OrderThumb item={item} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {item.list_name ? `[${item.list_name}] ` : ''}{item.name}
                    </p>
                    <p className="text-xs text-gray-500">
                      {item.qty_on_hand} {item.unit} on hand
                      {item.qty_min > 0 && ` · min ${item.qty_min}`}
                      {item.part_number && ` · ${item.part_number}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.purchase_url && (
                      <a
                        href={item.purchase_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-brand-600 hover:text-brand-700 px-2 py-1"
                      >
                        Reorder ↗
                      </a>
                    )}
                    <OrderStatusBadge item={item} />
                  </div>
                </div>
              ))}
              {lowStockItems.length > 6 && (
                <Link to="/inventory" className="block text-center text-xs text-red-600 hover:text-red-700 py-2">
                  + {lowStockItems.length - 6} more item{lowStockItems.length - 6 !== 1 ? 's' : ''} need ordering
                </Link>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 px-4 py-3">
              <p className="text-xl font-bold text-gray-900">0</p>
              <p className="text-xs text-gray-500 mt-0.5">parts need ordering</p>
            </div>
          )}
        </div>
      )}

      {/* Module grid (always shown) */}
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400 mb-3">All Modules</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {MODULES.map((m) => (
            <Link key={m.to} to={m.to}
              className="bg-white rounded-xl border border-gray-200 p-4 hover:border-brand-300 hover:shadow-md transition-all group">
              <span className="text-2xl">{m.icon}</span>
              <p className="text-sm font-semibold text-gray-900 mt-2 group-hover:text-brand-700">{m.label}</p>
              <p className="text-xs text-gray-500 mt-0.5">{m.desc}</p>
            </Link>
          ))}
        </div>
      </div>

      {stats && stats.upcomingTasks.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400">Upcoming Maintenance</h2>
            <Link to="/tasks" className="text-xs text-brand-600 hover:text-brand-700 font-medium">View all →</Link>
          </div>
          <div className="space-y-2">
            {stats.upcomingTasks.slice(0, 6).map((task) => (
              <div key={task.id} className="bg-white rounded-xl border border-gray-200 px-4 py-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{task.title}</p>
                  <p className="text-xs text-gray-500">{CATEGORY_LABELS[task.category] ?? task.category} · {CADENCE_LABELS[task.cadence]}</p>
                </div>
                <TaskDueBadge task={task} />
              </div>
            ))}
          </div>
        </div>
      )}

      {stats && stats.recentCompletions.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400">Recent Activity</h2>
            <Link to="/log" className="text-xs text-brand-600 hover:text-brand-700 font-medium">View all →</Link>
          </div>
          <div className="space-y-2">
            {stats.recentCompletions.map((c) => (
              <div key={c.id} className="bg-white rounded-xl border border-gray-200 px-4 py-3 flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-sm shrink-0">✓</div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{c.title}</p>
                  <p className="text-xs text-gray-500">{fmtDate(c.completed_date)}</p>
                </div>
                {c.total_cost != null && <span className="text-xs font-medium text-gray-600 shrink-0">${c.total_cost.toFixed(2)}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {stats && stats.recentTravel.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400">Recent Travel</h2>
            <Link to="/mileage" className="text-xs text-brand-600 hover:text-brand-700 font-medium">View all →</Link>
          </div>
          <div className="space-y-2">
            {stats.recentTravel.map((t) => (
              <div key={t.id} className="bg-white rounded-xl border border-gray-200 px-4 py-3 flex items-center gap-3">
                <span className="text-lg shrink-0">📍</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{t.from_location ? `${t.from_location} → ` : ''}{t.to_location}</p>
                  <p className="text-xs text-gray-500">{fmtDate(t.travel_date)}{t.miles ? ` · ${t.miles} mi` : ''}</p>
                </div>
                {t.fuel_cost != null && <span className="text-xs font-medium text-gray-600 shrink-0">${t.fuel_cost.toFixed(2)}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {stats && stats.costByCategory.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400 mb-3">YTD Maintenance by Category</h2>
          <div className="space-y-2">
            {stats.costByCategory.map((c) => {
              const maxCost = stats.costByCategory[0].total
              return (
                <div key={c.category} className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 p-3">
                  <span className="text-xs text-gray-600 w-24 shrink-0 truncate">{CATEGORY_LABELS[c.category] ?? c.category}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div className="h-2 rounded-full bg-brand-400" style={{ width: `${(c.total / maxCost) * 100}%` }} />
                  </div>
                  <span className="text-xs font-bold text-gray-700 w-16 text-right shrink-0">${c.total.toFixed(0)}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
