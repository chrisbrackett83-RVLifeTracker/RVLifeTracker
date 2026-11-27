import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { siteInfo } from '../content/publicContent'
import { getPublicSiteNavLinks, PublicSiteNavLink } from './PublicSiteNav'

const PUBLIC_NAV_LINKS = getPublicSiteNavLinks('/home')
const SIDEBAR_COLLAPSED_KEY = 'rv-sidebar-collapsed-groups'

function loadCollapsedGroups(): Set<string> {
  try {
    const raw = localStorage.getItem(SIDEBAR_COLLAPSED_KEY)
    if (raw) return new Set(JSON.parse(raw) as string[])
  } catch {
    /* ignore */
  }
  return new Set()
}

function saveCollapsedGroups(collapsed: Set<string>) {
  localStorage.setItem(SIDEBAR_COLLAPSED_KEY, JSON.stringify([...collapsed]))
}

function isNavItemActive(pathname: string, to: string): boolean {
  if (to === '/') return pathname === '/'
  return pathname === to || pathname.startsWith(`${to}/`)
}

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: '📊' },
    ],
  },
  {
    label: 'My RV',
    items: [
      { to: '/rv-profile',  label: 'RV Profile',      icon: '🚐' },
      { to: '/documents',   label: 'Documents',       icon: '📁' },
      { to: '/checklists',  label: 'Checklists',       icon: '✅' },
    ],
  },
  {
    label: 'Maintenance',
    items: [
      { to: '/tasks',       label: 'Tasks',            icon: '🔧' },
      { to: '/log',         label: 'Activity Log',     icon: '📋' },
      { to: '/parts',       label: 'Parts Catalog',    icon: '🔩' },
    ],
  },
  {
    label: 'Life on the Road',
    items: [
      { to: '/campgrounds', label: 'Campground Log',   icon: '🏕️' },
      { to: '/mileage',     label: 'Mileage & Travel', icon: '📍' },
      { to: '/utilities',   label: 'Utilities',        icon: '⚡' },
      { to: '/inventory',   label: 'Inventory Tracker', icon: '📦' },
      { to: '/service-providers', label: 'Service Directory', icon: '🔧' },
      { to: '/wishlist', label: 'Wish List', icon: '⭐' },
    ],
  },
  {
    label: 'Money',
    items: [
      { to: '/budget',      label: 'Budget & Finance', icon: '💰' },
      { to: '/expenses',    label: 'Expenses',         icon: '🧾' },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/blog/manage', label: 'Blog Manager',   icon: '📝' },
      { to: '/settings',    label: 'Settings',         icon: '⚙️' },
    ],
  },
]

function NavItem({ to, label, icon, onClick }: { to: string; label: string; icon: string; onClick?: () => void }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      onClick={onClick}
      className={({ isActive }) =>
        `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors min-h-[40px] ${
          isActive
            ? 'bg-brand-600 text-white'
            : 'text-gray-600 hover:bg-brand-50 hover:text-brand-700'
        }`
      }
    >
      <span aria-hidden className="text-base">{icon}</span>
      {label}
    </NavLink>
  )
}

function MobileAppNavItem({ to, label, icon, onClick }: { to: string; label: string; icon: string; onClick?: () => void }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      onClick={onClick}
      className="flex items-center gap-2.5 text-sm font-medium text-brand-100 hover:text-white transition-colors py-1"
    >
      <span aria-hidden>{icon}</span>
      {label}
    </NavLink>
  )
}

function NavGroupHeader({
  label,
  expanded,
  onToggle,
  variant,
}: {
  label: string
  expanded: boolean
  onToggle: () => void
  variant: 'sidebar' | 'mobile'
}) {
  const isSidebar = variant === 'sidebar'
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className={
        isSidebar
          ? 'w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest text-gray-400 hover:bg-gray-50 hover:text-gray-600 transition-colors'
          : 'w-full flex items-center justify-between gap-2 py-1 text-[10px] font-bold uppercase tracking-widest text-brand-300 hover:text-brand-100 transition-colors'
      }
    >
      <span>{label}</span>
      <svg
        className={`w-3.5 h-3.5 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden
      >
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>
    </button>
  )
}

function CollapsibleNavGroups({
  variant,
  collapsedGroups,
  onToggleGroup,
  onNavigate,
}: {
  variant: 'sidebar' | 'mobile'
  collapsedGroups: Set<string>
  onToggleGroup: (label: string) => void
  onNavigate?: () => void
}) {
  const isSidebar = variant === 'sidebar'
  const wrapperClass = isSidebar ? 'flex flex-col gap-2 py-4 px-2' : 'flex flex-col gap-3 pt-3 border-t border-brand-600'

  return (
    <div className={wrapperClass}>
      {NAV_GROUPS.map((group) => {
        const expanded = !collapsedGroups.has(group.label)
        return (
          <div key={group.label}>
            <NavGroupHeader
              label={group.label}
              expanded={expanded}
              onToggle={() => onToggleGroup(group.label)}
              variant={variant}
            />
            {expanded && (
              <div className={isSidebar ? 'flex flex-col gap-0.5 mt-0.5' : 'flex flex-col gap-2 mt-1.5 pl-1'}>
                {group.items.map((item) =>
                  isSidebar ? (
                    <NavItem key={item.to} {...item} onClick={onNavigate} />
                  ) : (
                    <MobileAppNavItem key={item.to} {...item} onClick={onNavigate} />
                  ),
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function MobileAppNav({
  collapsedGroups,
  onToggleGroup,
  onNavigate,
}: {
  collapsedGroups: Set<string>
  onToggleGroup: (label: string) => void
  onNavigate?: () => void
}) {
  return (
    <CollapsibleNavGroups
      variant="mobile"
      collapsedGroups={collapsedGroups}
      onToggleGroup={onToggleGroup}
      onNavigate={onNavigate}
    />
  )
}

function SidebarContent({
  collapsedGroups,
  onToggleGroup,
  onNavigate,
}: {
  collapsedGroups: Set<string>
  onToggleGroup: (label: string) => void
  onNavigate?: () => void
}) {
  return (
    <CollapsibleNavGroups
      variant="sidebar"
      collapsedGroups={collapsedGroups}
      onToggleGroup={onToggleGroup}
      onNavigate={onNavigate}
    />
  )
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(loadCollapsedGroups)
  const isMarketingHome = location.pathname === '/home'

  useEffect(() => {
    const activeGroup = NAV_GROUPS.find((g) =>
      g.items.some((item) => isNavItemActive(location.pathname, item.to)),
    )
    if (!activeGroup) return
    setCollapsedGroups((prev) => {
      if (!prev.has(activeGroup.label)) return prev
      const next = new Set(prev)
      next.delete(activeGroup.label)
      saveCollapsedGroups(next)
      return next
    })
  }, [location.pathname])

  function toggleNavGroup(label: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      saveCollapsedGroups(next)
      return next
    })
  }

  function handleLogout() {
    logout()
    navigate('/')
  }

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      {/* Header */}
      <header className="bg-brand-700 text-white shadow-lg sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2 min-w-0">
            <img src="/logo.png" alt="" className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <p className="text-base font-bold leading-tight truncate">{siteInfo.name}</p>
              <p className="text-xs text-brand-200 leading-tight hidden sm:block">{siteInfo.tagline}</p>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6">
            {PUBLIC_NAV_LINKS.map((link) => (
              <PublicSiteNavLink key={link.to} {...link} />
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className="text-sm font-semibold bg-white text-brand-700 hover:bg-brand-50 px-4 py-2 rounded-lg transition-colors"
            >
              Log out
            </button>
          </nav>

          <button
            type="button"
            className="md:hidden p-2 rounded-lg hover:bg-brand-600 transition-colors"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle menu"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-brand-600 px-4 py-3 flex flex-col gap-3">
            {PUBLIC_NAV_LINKS.map((link) => (
              <PublicSiteNavLink key={link.to} {...link} onClick={() => setMobileOpen(false)} />
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false)
                handleLogout()
              }}
              className="text-sm font-semibold bg-white text-brand-700 text-center px-4 py-2 rounded-lg"
            >
              Log out
            </button>
            <MobileAppNav
              collapsedGroups={collapsedGroups}
              onToggleGroup={toggleNavGroup}
              onNavigate={() => setMobileOpen(false)}
            />
          </div>
        )}
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop sidebar */}
        <nav className="hidden md:block w-56 shrink-0 bg-white border-r border-gray-200 overflow-y-auto">
          <SidebarContent collapsedGroups={collapsedGroups} onToggleGroup={toggleNavGroup} />
        </nav>

        {/* Main content */}
        <main
          className={
            isMarketingHome
              ? 'flex-1 min-w-0 w-full overflow-x-hidden'
              : 'flex-1 min-w-0 max-w-5xl mx-auto w-full px-4 py-6 overflow-x-hidden'
          }
        >
          {children}
        </main>
      </div>
    </div>
  )
}
