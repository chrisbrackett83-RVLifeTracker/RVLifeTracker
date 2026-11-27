import { useEffect, useState } from 'react'
import { Link, Outlet, useSearchParams } from 'react-router-dom'
import LoginModal from './LoginModal'
import { PublicLoginProvider, OpenLoginButton } from '../context/PublicLoginContext'
import { siteInfo } from '../content/publicContent'
import { getPublicSiteNavLinks, PublicSiteNavLink } from './PublicSiteNav'

const NAV_LINKS = getPublicSiteNavLinks('/')

export default function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginMode, setLoginMode] = useState<'login' | 'register'>('login')
  const [searchParams, setSearchParams] = useSearchParams()

  useEffect(() => {
    if (searchParams.get('login') !== '1') return
    setLoginMode(searchParams.get('mode') === 'register' ? 'register' : 'login')
    setLoginOpen(true)
    setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  function openLogin(mode: 'login' | 'register' = 'login') {
    setLoginMode(mode)
    setLoginOpen(true)
  }

  function closeLogin() {
    setLoginOpen(false)
    setLoginMode('login')
  }

  return (
    <PublicLoginProvider openLogin={openLogin} closeLogin={closeLogin}>
      <div className="min-h-screen flex flex-col bg-gray-50">
        <header className="bg-brand-700 text-white shadow-lg sticky top-0 z-30">
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <Link to="/" className="flex items-center gap-2 min-w-0">
              <img src="/logo.png" alt="" className="w-9 h-9 shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }} />
              <div className="min-w-0">
                <p className="text-base font-bold leading-tight truncate">{siteInfo.name}</p>
                <p className="text-xs text-brand-200 leading-tight hidden sm:block">{siteInfo.tagline}</p>
              </div>
            </Link>

            <nav className="hidden md:flex items-center gap-6">
              {NAV_LINKS.map((link) => (
                <PublicSiteNavLink key={link.to} {...link} />
              ))}
              <OpenLoginButton
                className="text-sm font-semibold bg-white text-brand-700 hover:bg-brand-50 px-4 py-2 rounded-lg transition-colors"
              >
                Sign In
              </OpenLoginButton>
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
              {NAV_LINKS.map((link) => (
                <PublicSiteNavLink key={link.to} {...link} onClick={() => setMobileOpen(false)} />
              ))}
              <OpenLoginButton
                onOpen={() => setMobileOpen(false)}
                className="text-sm font-semibold bg-white text-brand-700 text-center px-4 py-2 rounded-lg"
              >
                Sign In
              </OpenLoginButton>
            </div>
          )}
        </header>

        <main className="flex-1">
          <Outlet />
        </main>

        <footer className="bg-brand-900 text-brand-200 py-8 mt-auto">
          <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-sm">© {new Date().getFullYear()} {siteInfo.name}</p>
            <div className="flex items-center gap-4">
              <Link to="/blog" className="text-sm hover:text-white transition-colors">Blog</Link>
              <OpenLoginButton className="text-sm hover:text-white transition-colors">
                Sign In
              </OpenLoginButton>
            </div>
          </div>
        </footer>

        <LoginModal open={loginOpen} initialMode={loginMode} onClose={closeLogin} />
      </div>
    </PublicLoginProvider>
  )
}
