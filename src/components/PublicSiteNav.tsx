import { NavLink, useLocation } from 'react-router-dom'

export type PublicSiteNavLink = {
  to: string
  label: string
  hash: string | null
  homePath: string
}

export function getPublicSiteNavLinks(homePath = '/'): PublicSiteNavLink[] {
  return [
    { to: `${homePath}#features`, label: 'Features', hash: '#features', homePath },
    { to: `${homePath}#videos`, label: 'Videos', hash: '#videos', homePath },
    { to: '/blog', label: 'Blog', hash: null, homePath },
    { to: `${homePath}#about`, label: 'About', hash: '#about', homePath },
  ]
}

export function PublicSiteNavLink({
  to,
  label,
  hash,
  homePath,
  onClick,
  className,
}: PublicSiteNavLink & { onClick?: () => void; className?: string }) {
  const location = useLocation()
  const isBlog = to === '/blog'
  const isActive = isBlog
    ? location.pathname.startsWith('/blog')
    : location.pathname === homePath && hash != null

  const baseClass =
    className ??
    `text-sm font-medium transition-colors ${
      isActive ? 'text-white' : 'text-brand-100 hover:text-white'
    }`

  if (hash && location.pathname === homePath) {
    return (
      <a href={hash} onClick={onClick} className={baseClass}>
        {label}
      </a>
    )
  }

  return (
    <NavLink to={to} onClick={onClick} className={() => baseClass}>
      {label}
    </NavLink>
  )
}
